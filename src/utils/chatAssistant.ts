import { AnalysisResult, ScanSummary } from '../types/devmate';
import { explainFolderOrFiles } from './analyzers';
import { requestServerFollowUp } from '../services/analyzeService';
import { redactSecrets } from './sanitizer';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  handoffUrl?: string;
  handoffLabel?: string;
}

const MAX_HANDOFF_URL_CHARS = 1800;

/**
 * Answers basic developer questions locally or builds a redacted Gemini handoff link for deeper queries.
 */
export function answerFollowUpQuestion(
  question: string,
  scan: ScanSummary,
  result: AnalysisResult
): ChatMessage {
  const q = question.trim().toLowerCase();
  const id = `msg-${Date.now()}`;

  if (/(which|what)\s+file|file\s*name|files\s+scanned/.test(q)) {
    const names = scan.files.map((f) => f.path).slice(0, 8).join(', ');
    return {
      id,
      role: 'assistant',
      text: `Scanned ${scan.totalFiles} file(s): ${names}${scan.totalFiles > 8 ? '...' : ''}.`,
    };
  }

  if (/how many\s+lines|line\s*count|size/.test(q)) {
    return {
      id,
      role: 'assistant',
      text: `Total lines scanned: ${scan.totalLines} across ${scan.totalFiles} file(s).`,
    };
  }

  if (/summary|summarize|tldr|short/.test(q)) {
    return {
      id,
      role: 'assistant',
      text: result.summary,
    };
  }

  if (/first check|what should i do|next step|fix/.test(q)) {
    const checkSection =
      result.sections.find((s) => /check|cleanup|standup|edge/i.test(s.heading)) ||
      result.sections[0];
    return {
      id,
      role: 'assistant',
      text: checkSection ? `${checkSection.heading}: ${checkSection.body}` : result.summary,
    };
  }

  const folderMatch = question.match(
    /(?:how\s+does|explain|what\s+does|walkthrough)\s+([a-zA-Z0-9_./-]+)/i
  );
  if (folderMatch && folderMatch[1]) {
    const walkthrough = explainFolderOrFiles(scan.files, folderMatch[1]);
    return {
      id,
      role: 'assistant',
      text: `${walkthrough.heading}\n${walkthrough.body}`,
    };
  }

  // Build secret-redacted, URL-length-bounded handoff prompt
  const contextSnippet = scan.files
    .slice(0, 2)
    .map((f) => `File: ${f.path}\n${redactSecrets(f.content).slice(0, 400)}`)
    .join('\n\n');

  const fullPrompt = [
    `Context from DevMate (${result.actionTitle}):`,
    `Summary: ${result.summary}`,
    contextSnippet,
    `Question: ${redactSecrets(question.trim())}`,
  ].join('\n\n');

  const encoded = encodeURIComponent(fullPrompt).slice(0, MAX_HANDOFF_URL_CHARS);

  return {
    id,
    role: 'assistant',
    text: 'This is a deeper question. Click below to continue directly in Gemini with your context & question pre-loaded:',
    handoffUrl: `https://gemini.google.com/app?q=${encoded}`,
    handoffLabel: 'Continue in Gemini →',
  };
}

/**
 * Tries Gemini API first for deep follow-up questions if configured, falling back to answerFollowUpQuestion.
 */
export async function answerFollowUpAsync(
  question: string,
  scan: ScanSummary,
  result: AnalysisResult
): Promise<ChatMessage> {
  const local = answerFollowUpQuestion(question, scan, result);
  if (!local.handoffUrl) return local;

  const aiReply = await requestServerFollowUp(question, scan, result);
  if (aiReply) {
    return {
      id: `msg-${Date.now()}`,
      role: 'assistant',
      text: aiReply,
    };
  }
  return local;
}
