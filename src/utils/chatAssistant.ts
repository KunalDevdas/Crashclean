import { AnalysisResult, ScanSummary } from '../types/devmate';
import { explainFolderOrFiles } from './analyzers';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  handoffUrl?: string;
  handoffLabel?: string;
}

export function answerFollowUpQuestion(
  question: string,
  scan: ScanSummary,
  result: AnalysisResult
): ChatMessage {
  const q = question.trim().toLowerCase();
  const id = `msg-${Date.now()}`;

  // Basic local answers grounded in the scanned files & analysis result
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

  // Folder or file explanation follow-up (e.g., "how does src/utils work?" or "explain api/")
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

  // Complex / high-level question -> direct AI handoff with pre-filled prompt (no copy-paste)
  const contextSnippet = scan.files
    .slice(0, 2)
    .map((f) => `File: ${f.path}\n${f.content.slice(0, 600)}`)
    .join('\n\n');

  const fullPrompt = [
    `Context from DevMate (${result.actionTitle}):`,
    `Summary: ${result.summary}`,
    contextSnippet,
    `Question: ${question.trim()}`,
  ].join('\n\n');

  const encoded = encodeURIComponent(fullPrompt);

  return {
    id,
    role: 'assistant',
    text: 'This is a deeper question. Click below to continue directly in Gemini with your full context & question pre-loaded (no copy-paste needed):',
    handoffUrl: `https://gemini.google.com/app?q=${encoded}`,
    handoffLabel: 'Continue in Gemini →',
  };
}
