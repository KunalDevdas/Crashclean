import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

type ActionId = 'log-explainer' | 'test-catcher' | 'branch-helper' | 'release-summarizer';

export interface AnalyzeSection {
  heading: string;
  body: string;
  code?: string;
  codeLang?: string;
}

export interface AnalyzeRequestPayload {
  mode: 'analyze' | 'followup';
  actionId?: ActionId;
  context?: string;
  targetPath?: string;
  question?: string;
  summary?: string;
}

export interface AnalyzeApiResponse {
  ok: boolean;
  fallback?: boolean;
  summary?: string;
  sections?: AnalyzeSection[];
  answer?: string;
  notice?: string;
  error?: string;
}

export interface GeminiGeneratorLike {
  generateContent(params: {
    model: string;
    contents: string;
    config?: { responseMimeType?: string };
  }): Promise<{ text?: string }>;
}

const MAX_CONTEXT_CHARS = 18000;
const GEMINI_MODEL = 'gemini-2.5-flash';

const VALID_ACTIONS = new Set<ActionId>([
  'log-explainer',
  'test-catcher',
  'branch-helper',
  'release-summarizer',
]);

const ACTION_PROMPTS: Record<ActionId, string> = {
  'log-explainer':
    'You are DevMate. Explain both: (1) if logs/stack traces are present, pinpoint the likely file:line, plain-English root cause, and a safe first check; (2) explain how the uploaded code or target folder works in plain English (purpose, data flow, key functions, and how files interact).',
  'test-catcher':
    'You are DevMate. Inspect the uploaded code/diffs and generate realistic, runnable test cases (Vitest/Jest or pytest) covering empty lists, time zones, null/None/undefined values, and malformed/bad formats.',
  'branch-helper':
    'You are DevMate. Analyze the branch/commit/PR history or code comments to flag stale/merged branches with a safe git cleanup plan and explain why confusing code was written and who touched it.',
  'release-summarizer':
    'You are DevMate. Summarize the commits, PRs, tickets, or changelog entries into clear updates for: 1) Daily Standup, 2) Manager/Non-Technical Teammates, and 3) Draft Release Notes.',
};

const SECRET_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/\bAIza[0-9A-Za-z\-_]{20,}\b/g, '[REDACTED_GOOGLE_API_KEY]'],
  [/\bsk-[A-Za-z0-9\-_]{20,}\b/g, '[REDACTED_API_KEY]'],
  [/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_GITHUB_TOKEN]'],
  [/\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED_TOKEN]'],
];

function sanitizeText(input: string, maxLen = MAX_CONTEXT_CHARS): string {
  const redacted = SECRET_PATTERNS.reduce(
    (acc, [pattern, replacement]) => acc.replace(pattern, replacement),
    input
  );
  return redacted.trim().slice(0, maxLen);
}

/**
 * Pure request processor for /api/analyze so it can be cleanly unit-tested with mocked Gemini clients.
 */
export async function processAnalyzePayload(
  payload: unknown,
  options?: {
    apiKey?: string;
    generator?: GeminiGeneratorLike;
  }
): Promise<{ status: number; body: AnalyzeApiResponse }> {
  if (!payload || typeof payload !== 'object') {
    return {
      status: 400,
      body: { ok: false, error: 'Invalid JSON request payload.' },
    };
  }

  const reqData = payload as Partial<AnalyzeRequestPayload>;
  const mode = reqData.mode;
  if (mode !== 'analyze' && mode !== 'followup') {
    return {
      status: 400,
      body: { ok: false, error: 'Unsupported mode. Expected "analyze" or "followup".' },
    };
  }

  const rawContext = typeof reqData.context === 'string' ? reqData.context : '';
  const safeContext = sanitizeText(rawContext, MAX_CONTEXT_CHARS);
  if (!safeContext) {
    return {
      status: 400,
      body: { ok: false, error: 'Context must be a non-empty string.' },
    };
  }

  if (mode === 'analyze' && (!reqData.actionId || !VALID_ACTIONS.has(reqData.actionId))) {
    return {
      status: 400,
      body: { ok: false, error: 'Invalid or missing actionId.' },
    };
  }

  if (mode === 'followup' && (typeof reqData.question !== 'string' || !reqData.question.trim())) {
    return {
      status: 400,
      body: { ok: false, error: 'Question must be a non-empty string for followup mode.' },
    };
  }

  const apiKey = options?.apiKey ?? process.env.GEMINI_API_KEY?.trim();
  if (!apiKey && !options?.generator) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        notice: 'Server GEMINI_API_KEY is not configured; using Local Mode.',
      },
    };
  }

  try {
    const generator: GeminiGeneratorLike =
      options?.generator ?? new GoogleGenAI({ apiKey }).models;

    if (mode === 'followup') {
      const safeQuestion = sanitizeText(reqData.question ?? '', 1200);
      const safeSummary = sanitizeText(
        typeof reqData.summary === 'string' ? reqData.summary : '',
        600
      );
      const response = await generator.generateContent({
        model: GEMINI_MODEL,
        contents: `You are DevMate. Answer the user's follow-up engineering question concisely using this context.

Analysis Summary:
${safeSummary}

Workspace Context:
${safeContext.slice(0, 6000)}

Question: ${safeQuestion}`,
      });

      const answer = response.text?.trim();
      if (!answer) {
        return {
          status: 200,
          body: {
            ok: false,
            fallback: true,
            notice: 'Gemini returned an empty reply; using local fallback.',
          },
        };
      }

      return { status: 200, body: { ok: true, answer } };
    }

    const actionId = reqData.actionId as ActionId;
    const safeTarget =
      typeof reqData.targetPath === 'string' ? sanitizeText(reqData.targetPath, 200) : '';
    const targetNote = safeTarget
      ? `\nFocus specifically on explaining how "${safeTarget}" works in plain English.`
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
${safeContext}`;

    const response = await generator.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });

    const text = response.text?.trim();
    if (!text) {
      return {
        status: 200,
        body: {
          ok: false,
          fallback: true,
          notice: 'Gemini returned an empty response; using Local Mode.',
        },
      };
    }

    const parsed = JSON.parse(text) as {
      summary?: string;
      sections?: AnalyzeSection[];
    };

    if (!parsed.summary || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
      return {
        status: 200,
        body: {
          ok: false,
          fallback: true,
          notice: 'Gemini response format was incomplete; using Local Mode.',
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        summary: parsed.summary,
        sections: parsed.sections,
      },
    };
  } catch {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        notice: 'Gemini API request failed; using Local Mode.',
      },
    };
  }
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return null;
      }
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 64 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      return null;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Vercel Serverless Function entrypoint for /api/analyze.
 */
export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed. Use POST.' }));
    return;
  }

  const body = await readJsonBody(req);
  const result = await processAnalyzePayload(body);
  res.statusCode = result.status;
  res.end(JSON.stringify(result.body));
}
