import { GoogleGenAI } from '@google/genai';
import { ActionOptionId, AnalysisSection, ScanSummary } from '../types/devmate';

const MAX_PROMPT_CHARS = 18000;
const GEMINI_MODEL = 'gemini-2.5-flash';

export function getGeminiApiKey(): string | undefined {
  const key = import.meta.env?.VITE_GEMINI_API_KEY;
  if (typeof key !== 'string') return undefined;
  const trimmed = key.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function buildFileContext(scan: ScanSummary): string {
  const chunks: string[] = [];
  let total = 0;

  for (const file of scan.files) {
    const header = `--- FILE: ${file.path} (${file.language}, ${file.lineCount} lines) ---\n`;
    const remaining = MAX_PROMPT_CHARS - total - header.length;
    if (remaining <= 0) break;
    const body = file.content.slice(0, remaining);
    chunks.push(header + body);
    total += header.length + body.length;
  }

  return chunks.join('\n\n');
}

const ACTION_PROMPTS: Record<ActionOptionId, string> = {
  'log-explainer':
    'You are DevMate. Parse the uploaded logs/stack traces, pinpoint the likely file and line number, explain the root cause in plain English, and provide a safe first check (such as checking an env var or input shape).',
  'test-catcher':
    'You are DevMate. Inspect the uploaded code/diffs and generate realistic, runnable test cases (Vitest/Jest or pytest) covering empty lists, time zones, null/None/undefined values, and malformed/bad formats.',
  'branch-helper':
    'You are DevMate. Analyze the branch/commit/PR history or code comments to flag stale/merged branches with a safe git cleanup plan and explain why confusing code was written.',
  'release-summarizer':
    'You are DevMate. Summarize the commits, PRs, tickets, or changelog entries into clear updates for: 1) Daily Standup, 2) Manager/Non-Technical Teammates, and 3) Draft Release Notes.',
};

export async function analyzeWithGemini(
  actionId: ActionOptionId,
  scan: ScanSummary,
  apiKeyOverride?: string
): Promise<{
  ok: true;
  summary: string;
  sections: AnalysisSection[];
} | {
  ok: false;
  notice: string;
}> {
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
    const ai = new GoogleGenAI({ apiKey });
    const context = buildFileContext(scan);
    const prompt = `${ACTION_PROMPTS[actionId]}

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
      notice: 'Gemini API request failed (check VITE_GEMINI_API_KEY or network); showing Local Mode analysis instead.',
    };
  }
}
