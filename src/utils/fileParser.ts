import { ParsedFile, ScanSummary } from '../types/devmate';
import { isSensitiveFilename, redactSecrets, sanitizeRelativePath } from './sanitizer';

const MAX_FILE_SIZE_BYTES = 512 * 1024; // 512 KB per text file
const MAX_FILES = 60;

const IGNORED_DIRS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  '.next/',
  'coverage/',
  '__pycache__/',
  '.venv/',
];

const TEXT_EXTENSIONS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs',
  'py', 'go', 'rs', 'java', 'kt', 'rb', 'php', 'cs', 'cpp', 'c', 'h',
  'log', 'txt', 'md', 'json', 'yaml', 'yml', 'toml', 'ini',
  'diff', 'patch', 'sh', 'bash', 'ps1', 'sql', 'html', 'css', 'scss',
]);

function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function shouldIgnorePath(path: string): boolean {
  const normalized = path.replace(/\\/g, '/').toLowerCase();
  return IGNORED_DIRS.some((dir) => normalized.includes(dir)) || isSensitiveFilename(normalized);
}

function isLikelyTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (file.type === 'application/json' || file.type === 'application/javascript') return true;
  const ext = getExtension(file.name);
  if (TEXT_EXTENSIONS.has(ext)) return true;
  const lower = file.name.toLowerCase();
  return (
    lower === 'dockerfile' ||
    lower === 'makefile' ||
    lower === 'changelog' ||
    lower.endsWith('.log')
  );
}

/**
 * Classifies a file into a developer artifact category based on filename and content patterns.
 */
export function detectFileKind(
  name: string,
  content: string
): ParsedFile['kind'] {
  const lower = name.toLowerCase();
  if (
    lower.endsWith('.diff') ||
    lower.endsWith('.patch') ||
    /^(diff --git|@@ -\d+,\d+ \+\d+,\d+ @@)/m.test(content)
  ) {
    return 'diff';
  }
  if (
    lower.endsWith('.log') ||
    /(Traceback \(most recent call last\)|Exception:|Error:|FATAL|WARN\s|ERROR\s|at\s+\S+\s+\(.*:\d+:\d+\))/.test(
      content
    )
  ) {
    return 'log';
  }
  if (
    lower.includes('branch') ||
    lower.includes('commit') ||
    lower.includes('git') ||
    /^(commit [0-9a-f]{7,40}|Author:|Date:\s|  remotes\/|\* \S+)/m.test(content)
  ) {
    return 'git';
  }
  if (
    lower.endsWith('.json') ||
    lower.endsWith('.yaml') ||
    lower.endsWith('.yml') ||
    lower.endsWith('.toml')
  ) {
    return 'config';
  }
  if (lower.endsWith('.md') || lower.endsWith('.txt') || lower.includes('changelog')) {
    return 'doc';
  }
  return 'code';
}

/**
 * Maps a filename extension to a human-readable language label.
 */
export function detectLanguage(name: string): string {
  const ext = getExtension(name);
  const map: Record<string, string> = {
    ts: 'TypeScript',
    tsx: 'TypeScript (React)',
    js: 'JavaScript',
    jsx: 'JavaScript (React)',
    py: 'Python',
    go: 'Go',
    rs: 'Rust',
    java: 'Java',
    log: 'Log',
    diff: 'Diff',
    patch: 'Diff',
    md: 'Markdown',
    json: 'JSON',
    yaml: 'YAML',
    yml: 'YAML',
    sql: 'SQL',
    sh: 'Shell',
  };
  return map[ext] || (ext ? ext.toUpperCase() : 'Text');
}

/**
 * Parses uploaded files or folder selections concurrently, skipping binaries, ignored folders, and secret files.
 */
export async function parseUploadedFiles(fileList: FileList | File[]): Promise<ScanSummary> {
  const files = Array.from(fileList);
  const eligible: Array<{ file: File; safePath: string }> = [];
  let skippedFiles = 0;

  for (const file of files) {
    const rawRelPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const safePath = sanitizeRelativePath(rawRelPath) || file.name;

    if (
      shouldIgnorePath(safePath) ||
      eligible.length >= MAX_FILES ||
      file.size > MAX_FILE_SIZE_BYTES ||
      !isLikelyTextFile(file)
    ) {
      skippedFiles++;
      continue;
    }

    eligible.push({ file, safePath });
  }

  const parsed: ParsedFile[] = await Promise.all(
    eligible.map(async ({ file, safePath }) => {
      const rawContent = await file.text();
      const content = redactSecrets(rawContent);
      const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length;

      return {
        name: file.name,
        path: safePath,
        size: file.size,
        content,
        language: detectLanguage(file.name),
        lineCount,
        kind: detectFileKind(file.name, content),
      };
    })
  );

  return buildScanSummary(parsed, skippedFiles);
}

/**
 * Parses pasted text/logs/diffs into a sanitized single-file ScanSummary.
 */
export function parsePastedInput(rawText: string, label = 'pasted-snippet.txt'): ScanSummary {
  const sanitized = redactSecrets(rawText.trim());
  const safeLabel = sanitizeRelativePath(label) || 'pasted-snippet.txt';
  const kind = detectFileKind(safeLabel, sanitized);
  const inferredName =
    kind === 'log'
      ? 'pasted-error.log'
      : kind === 'diff'
        ? 'pasted-changes.diff'
        : kind === 'git'
          ? 'pasted-git-history.txt'
          : safeLabel;

  const lineCount = sanitized.length === 0 ? 0 : sanitized.split(/\r?\n/).length;
  const parsed: ParsedFile = {
    name: inferredName,
    path: inferredName,
    size: new Blob([sanitized]).size,
    content: sanitized,
    language: detectLanguage(inferredName),
    lineCount,
    kind,
  };

  return buildScanSummary([parsed], 0);
}

function buildScanSummary(files: ParsedFile[], skippedFiles: number): ScanSummary {
  const totalLines = files.reduce((sum, f) => sum + f.lineCount, 0);
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  const detectedKinds = Array.from(new Set(files.map((f) => f.kind)));

  return {
    totalFiles: files.length,
    skippedFiles,
    totalLines,
    totalBytes,
    detectedKinds,
    files,
  };
}
