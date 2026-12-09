import { ActionOptionId, AnalysisResult, AnalysisSection, ScanSummary } from '../types/devmate';
import { redactSecrets } from './sanitizer';

const MAX_PROMPT_CHARS = 18000;
const GEMINI_MODEL = 'gemini-2.5-flash';

/**
 * Reads the Gemini API key strictly from environment configuration (never hardcoded).
 */
export function getGeminiApiKey(): string | undefined {
  const key = import.meta.env?.VITE_GEMINI_API_KEY;
  if (typeof key !== 'string') return undefined;
  const trimmed = key.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Builds a bounded, secret-redacted context string from scanned files.
 */
export function buildFileContext(scan: ScanSummary, targetPath?: string): string {
  const normalized = targetPath?.trim().replace(/\\/g, '/').toLowerCase();
  const matching = normalized
    ? scan.files.filter((f) => f.path.replace(/\\/g, '/').toLowerCase().includes(normalized))
    : scan.files;
  const filesToUse = matching.length > 0 ? matching : scan.files;

  const chunks: string[] = [];
  let total = 0;

  for (const file of filesToUse) {
    const header = `--- FILE: ${file.path} (${file.language}, ${file.lineCount} lines) ---\n`;
    const remaining = MAX_PROMPT_CHARS - total - header.length;
    if (remaining <= 0) break;
    const body = redactSecrets(file.content).slice(0, remaining);
    chunks.push(header + body);
    total += header.length + body.length;
  }

  return chunks.join('\n\n');
}

const ACTION_PROMPTS: Record<ActionOptionId, string> = {
  'log-explainer':
    'You are DevMate. Explain both: (1) if logs/stack traces are present, pinpoint the likely file:line, plain-English root cause, and a safe first check; (2) explain how the uploaded code or target folder works in plain English (purpose, data flow, key functions, and how files interact).',
  'test-catcher':
    'You are DevMate. Inspect the uploaded code/diffs and generate realistic, runnable test cases (Vitest/Jest or pytest) covering empty lists, time zones, null/None/undefined values, and malformed/bad formats.',
  'branch-helper':
    'You are DevMate. Analyze the branch/commit/PR history or code comments to flag stale/merged branches with a safe git cleanup plan and explain why confusing code was written and who touched it.',
  'release-summarizer':
    'You are DevMate. Summarize the commits, PRs, tickets, or changelog entries into clear updates for: 1) Daily Standup, 2) Manager/Non-Technical Teammates, and 3) Draft Release Notes.',
};

/**
 * Calls the Google Gemini API (@google/genai) with structured JSON output and safe fallback metadata.
 */
export async function analyzeWithGemini(
  actionId: ActionOptionId,
  scan: ScanSummary,
  apiKeyOverride?: string,
  targetPath?: string
): Promise<
  | { ok: true; summary: string; sections: AnalysisSection[] }
  | { ok: false; notice: string }
> {
  const apiKey = apiKeyOverride ?? getGeminiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      notice: 'Running in Local Mode (set VITE_GEMINI_API_KEY in .env to enable Gemini AI).',
    };
  }

  if (!scan.files || scan.files.length === 0) {
    return {
      ok: false,
      notice: 'No readable text files were provided for analysis.',
    };
  }

  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const context = buildFileContext(scan, targetPath);
    const targetNote = targetPath?.trim()
      ? `\nFocus specifically on explaining how "${targetPath.trim()}" works in plain English.`
      : '';
    const prompt = `${ACTION_PROMPTS[actionId]}${targetNote}

Respond strictly with valid JSON matching this schema:
{
  "summary": "one concise sentence summarizing the finding",
  "sections": [
    {
      "heading": "Section Title",
      "body": "Plain-text explanation",
      "code": "optional runnable code or shell commands",
      "codeLang": "optional language name"
    }
  ]
}

Uploaded workspace context:
${context}`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text?.trim();
    if (!text) {
      return {
        ok: false,
        notice: 'Gemini returned an empty response; showing Local Mode analysis instead.',
      };
    }

    const parsed = JSON.parse(text) as {
      summary?: string;
      sections?: AnalysisSection[];
    };

    if (!parsed.summary || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
      return {
        ok: false,
        notice: 'Gemini response format was incomplete; showing Local Mode analysis instead.',
      };
    }

    return {
      ok: true,
      summary: parsed.summary,
      sections: parsed.sections,
    };
  } catch {
    return {
      ok: false,
      notice:
        'Gemini API request failed (check VITE_GEMINI_API_KEY or network); showing Local Mode analysis instead.',
    };
  }
}

/**
 * Answers a follow-up developer question using Gemini AI when configured.
 */
export async function askGeminiFollowUp(
  question: string,
  scan: ScanSummary,
  result: AnalysisResult,
  apiKeyOverride?: string
): Promise<string | null> {
  const apiKey = apiKeyOverride ?? getGeminiApiKey();
  if (!apiKey || !question.trim()) return null;

  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const context = buildFileContext(scan);
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `You are DevMate. Answer the user's follow-up engineering question concisely using this context.

Analysis Summary (${result.actionTitle}):
${result.summary}

Code/Log Context:
${context.slice(0, 6000)}

Question: ${redactSecrets(question.trim())}`,
    });
    return response.text?.trim() || null;
  } catch {
    return null;
  }
}
