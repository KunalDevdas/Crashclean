export type ActionOptionId =
  | 'log-explainer'
  | 'test-catcher'
  | 'branch-helper'
  | 'release-summarizer';

export interface ParsedFile {
  name: string;
  path: string;
  size: number;
  content: string;
  language: string;
  lineCount: number;
  kind: 'log' | 'code' | 'diff' | 'git' | 'doc' | 'config';
}

export interface ScanSummary {
  totalFiles: number;
  skippedFiles: number;
  totalLines: number;
  totalBytes: number;
  detectedKinds: string[];
  files: ParsedFile[];
}

export interface ActionOption {
  id: ActionOptionId;
  number: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
}

export interface AnalysisSection {
  heading: string;
  body: string;
  code?: string;
  codeLang?: string;
}

export interface AnalysisResult {
  actionId: ActionOptionId;
  actionTitle: string;
  summary: string;
  sections: AnalysisSection[];
  generatedAt: string;
  mode: 'local' | 'gemini';
  notice?: string;
}

export interface SessionItem {
  id: string;
  title: string;
  createdAt: string;
  scan: ScanSummary;
  selectedAction: ActionOptionId | null;
  result: AnalysisResult | null;
}
