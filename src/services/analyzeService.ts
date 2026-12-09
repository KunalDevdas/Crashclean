import { ActionOptionId, AnalysisResult, AnalysisSection, ScanSummary } from '../types/devmate';
import { redactSecrets } from '../utils/sanitizer';

const MAX_CONTEXT_CHARS = 18000;
const REQUEST_TIMEOUT_MS = 15000;

export interface ServerAnalyzeResponse {
  ok: boolean;
  fallback?: boolean;
  summary?: string;
  sections?: AnalysisSection[];
  answer?: string;
  notice?: string;
  error?: string;
}

/**
 * Builds a bounded, secret-redacted context string from scanned files before transmission.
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
    const remaining = MAX_CONTEXT_CHARS - total - header.length;
    if (remaining <= 0) break;
    const body = redactSecrets(file.content).slice(0, remaining);
    chunks.push(header + body);
    total += header.length + body.length;
  }

  return chunks.join('\n\n');
}

async function postToAnalyzeApi(payload: Record<string, unknown>): Promise<ServerAnalyzeResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = (await response.json()) as ServerAnalyzeResponse;
    if (!response.ok && !data.notice) {
      return {
        ok: false,
        fallback: true,
        notice: data.error || 'Server analysis unavailable; using Local Mode.',
      };
    }
    return data;
  } catch {
    return {
      ok: false,
      fallback: true,
      notice: 'Running in Local Mode (serverless /api/analyze reachable on Vercel deployment).',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls the server-side /api/analyze proxy to run Gemini analysis without exposing keys to the browser.
 */
export async function requestServerAnalysis(
  actionId: ActionOptionId,
  scan: ScanSummary,
  targetPath?: string
): Promise<
  | { ok: true; summary: string; sections: AnalysisSection[] }
  | { ok: false; notice: string }
> {
  if (!scan.files || scan.files.length === 0) {
    return { ok: false, notice: 'No readable text files were provided for analysis.' };
  }

  const context = buildFileContext(scan, targetPath);
  const data = await postToAnalyzeApi({
    mode: 'analyze',
    actionId,
    context,
    targetPath: targetPath?.trim() || '',
  });

  if (data.ok && data.summary && Array.isArray(data.sections) && data.sections.length > 0) {
    return {
      ok: true,
      summary: data.summary,
      sections: data.sections,
    };
  }

  return {
    ok: false,
    notice: data.notice || 'Running in Local Mode.',
  };
}

/**
 * Calls the server-side /api/analyze proxy to answer a follow-up question via Gemini.
 */
export async function requestServerFollowUp(
  question: string,
  scan: ScanSummary,
  result: AnalysisResult
): Promise<string | null> {
  if (!question.trim() || scan.files.length === 0) return null;

  const context = buildFileContext(scan);
  const data = await postToAnalyzeApi({
    mode: 'followup',
    question: redactSecrets(question.trim()),
    summary: result.summary,
    context: context.slice(0, 6000),
  });

  return data.ok && data.answer ? data.answer : null;
}
