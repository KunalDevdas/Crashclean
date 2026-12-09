import {
  ActionOption,
  ActionOptionId,
  AnalysisResult,
  AnalysisSection,
  ParsedFile,
  ScanSummary,
} from '../types/devmate';
import { analyzeWithGemini } from './geminiClient';

export const ACTION_OPTIONS: ActionOption[] = [
  {
    id: 'log-explainer',
    number: 1,
    title: 'Plain-English Code, Folder & Crash Explainer',
    subtitle: 'Explain how code or any specific folder works, plus pinpoint log/crash file:line & root cause.',
  },
  {
    id: 'test-catcher',
    number: 2,
    title: 'One-Click Test & Edge-Case Catcher',
    subtitle: 'Generate runnable tests for empty lists, time zones, nulls, and bad formats.',
  },
  {
    id: 'branch-helper',
    number: 3,
    title: 'Stale-Branch & "Who Touched This?" Helper',
    subtitle: 'Flag stale/merged branches with a cleanup plan and explain confusing code.',
  },
  {
    id: 'release-summarizer',
    number: 4,
    title: 'Automatic Release & Standup Summarizer',
    subtitle: 'Turn commits, PRs, or changelogs into standup, manager, and release updates.',
  },
];

export async function runAnalysis(
  actionId: ActionOptionId,
  scan: ScanSummary,
  targetPath?: string
): Promise<AnalysisResult> {
  const option = ACTION_OPTIONS.find((o) => o.id === actionId)!;
  const generatedAt = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const geminiResult = await analyzeWithGemini(actionId, scan, undefined, targetPath);
  if (geminiResult.ok) {
    return {
      actionId,
      actionTitle: option.title,
      summary: geminiResult.summary,
      sections: geminiResult.sections,
      generatedAt,
      mode: 'gemini',
    };
  }

  const localResult = runLocalAnalysis(actionId, scan, targetPath);
  return {
    ...localResult,
    notice: geminiResult.notice,
  };
}

export function runLocalAnalysis(
  actionId: ActionOptionId,
  scan: ScanSummary,
  targetPath?: string
): AnalysisResult {
  const option = ACTION_OPTIONS.find((o) => o.id === actionId)!;
  const generatedAt = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  switch (actionId) {
    case 'log-explainer':
      return {
        actionId,
        actionTitle: option.title,
        ...analyzeCodeAndLogs(scan.files, targetPath),
        generatedAt,
        mode: 'local',
      };
    case 'test-catcher':
      return {
        actionId,
        actionTitle: option.title,
        ...analyzeTests(scan.files),
        generatedAt,
        mode: 'local',
      };
    case 'branch-helper':
      return {
        actionId,
        actionTitle: option.title,
        ...analyzeBranchesAndHistory(scan.files),
        generatedAt,
        mode: 'local',
      };
    case 'release-summarizer':
      return {
        actionId,
        actionTitle: option.title,
        ...analyzeReleaseAndStandup(scan.files),
        generatedAt,
        mode: 'local',
      };
  }
}

function extractSymbols(content: string): string[] {
  const matches = Array.from(
    content.matchAll(
      /(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z0-9_]+)|(?:export\s+)?(?:const|class)\s+([a-zA-Z0-9_]+)\s*=|def\s+([a-zA-Z0-9_]+)\s*\(/g
    )
  );
  return Array.from(
    new Set(matches.map((m) => m[1] || m[2] || m[3]).filter((s) => s && !s.startsWith('_')))
  );
}

function extractImports(content: string): string[] {
  const matches = Array.from(
    content.matchAll(/(?:import\s+.*?\s+from\s+['"]([^'"]+)['"]|from\s+([a-zA-Z0-9_.]+)\s+import)/g)
  );
  return Array.from(new Set(matches.map((m) => m[1] || m[2]).filter(Boolean)));
}

export function explainFolderOrFiles(files: ParsedFile[], targetPath?: string): AnalysisSection {
  const normalizedTarget = targetPath?.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  const scoped = normalizedTarget
    ? files.filter((f) =>
        f.path.replace(/\\/g, '/').toLowerCase().includes(normalizedTarget.toLowerCase())
      )
    : files;

  if (normalizedTarget && scoped.length === 0) {
    return {
      heading: `Folder Walkthrough: ${normalizedTarget}`,
      body: `No uploaded files matched "${normalizedTarget}". Available paths: ${files
        .slice(0, 6)
        .map((f) => f.path)
        .join(', ')}.`,
    };
  }

  const targetFiles = scoped.length > 0 ? scoped : files;
  const languages = Array.from(new Set(targetFiles.map((f) => f.language)));
  const fileSummaries = targetFiles.slice(0, 8).map((f) => {
    const symbols = extractSymbols(f.content).slice(0, 5);
    const imports = extractImports(f.content).slice(0, 4);
    const roleHint =
      symbols.length > 0
        ? `exports/defines ${symbols.join(', ')}`
        : f.kind === 'log'
          ? 'contains runtime logs or stack traces'
          : f.kind === 'config'
            ? 'holds project configuration'
            : `contains ${f.lineCount} lines of ${f.language}`;
    const linkHint = imports.length > 0 ? ` (connects to: ${imports.join(', ')})` : '';
    return `• ${f.path} — ${roleHint}${linkHint}.`;
  });

  const scopeLabel = normalizedTarget ? `Folder "${normalizedTarget}"` : 'Uploaded Codebase';
  return {
    heading: `Plain-English Code & Folder Walkthrough (${scopeLabel})`,
    body: [
      `Inspected ${targetFiles.length} file(s) written in ${languages.join(', ')}.`,
      `Purpose & Data Flow:`,
      ...fileSummaries,
    ].join('\n'),
  };
}

function analyzeCodeAndLogs(
  files: ParsedFile[],
  targetPath?: string
): {
  summary: string;
  sections: AnalysisSection[];
} {
  const combined = files.map((f) => `--- ${f.path} ---\n${f.content}`).join('\n');
  const lines = combined.split(/\r?\n/);

  const errorLine =
    lines.find((l) =>
      /(TypeError|ReferenceError|SyntaxError|KeyError|ValueError|AttributeError|NullPointerException|Unhandled|FATAL|ERROR)/i.test(
        l
      )
    ) || lines.find((l) => /error|exception|failed/i.test(l));

  const jsFrame = combined.match(/at\s+(?:[\w.<>]+\s+)?\(?([^\s():]+):(\d+):(\d+)\)?/);
  const pyFrame = combined.match(/File\s+"([^"]+)",\s+line\s+(\d+)/);
  const genericFrame = combined.match(/([\w./-]+\.(?:ts|tsx|js|jsx|py|go|java|rb)):(\d+)/);

  const hasCrashSignals = Boolean(errorLine || jsFrame || pyFrame);
  const walkthrough = explainFolderOrFiles(files, targetPath);

  if (!hasCrashSignals) {
    return {
      summary: targetPath?.trim()
        ? `Explained how "${targetPath.trim()}" works in plain English across ${files.length} uploaded file(s).`
        : `Explained how ${files.length} uploaded file(s) work in plain English.`,
      sections: [walkthrough],
    };
  }

  let location = 'Not explicitly found in the uploaded snippet';
  if (jsFrame) {
    location = `${jsFrame[1]} (line ${jsFrame[2]}, column ${jsFrame[3]})`;
  } else if (pyFrame) {
    location = `${pyFrame[1]} (line ${pyFrame[2]})`;
  } else if (genericFrame) {
    location = `${genericFrame[1]} (line ${genericFrame[2]})`;
  }

  let plainExplanation =
    'The application encountered an unexpected runtime error while processing an input or external dependency.';
  let safeCheck =
    'Verify that all required environment variables are set and log the shape of the incoming payload right before the failing line.';

  if (/Cannot read propert|undefined|null|NoneType/i.test(combined)) {
    plainExplanation =
      'A variable or object property was accessed before it had a valid value (it was null, undefined, or None). This usually happens when an API response, database query, or optional config field is missing.';
    safeCheck =
      'Add a guard or console/debug check right before the failing line to confirm the object exists, and verify any required env vars or API keys are populated.';
  } else if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND|network|fetch failed/i.test(combined)) {
    plainExplanation =
      'The service tried to reach another server, database, or API, but the connection was refused or timed out.';
    safeCheck =
      'Check that the target service URL/port env var (e.g., DATABASE_URL or API_BASE_URL) is correct and that the downstream service is running and reachable.';
  } else if (/ENOENT|no such file|FileNotFoundError/i.test(combined)) {
    plainExplanation =
      'The program tried to read or write a file path that does not exist in the current working directory or container.';
    safeCheck =
      'Verify the relative/absolute file path and check whether the file was included in the build or mounted volume.';
  } else if (/401|403|Unauthorized|Forbidden|API_KEY|token/i.test(combined)) {
    plainExplanation =
      'Authentication or authorization failed when calling an external service or protected endpoint.';
    safeCheck =
      'Inspect your environment variables (without printing secrets) to ensure the API token is present, non-empty, and has the required permissions.';
  }

  return {
    summary: errorLine
      ? `Detected error: ${errorLine.trim().slice(0, 140)}`
      : `Scanned ${files.length} file(s) for code structure and error signals.`,
    sections: [
      {
        heading: 'Likely File & Line Number',
        body: location,
      },
      {
        heading: 'Plain-English Root Cause',
        body: plainExplanation,
      },
      {
        heading: 'Safe First Check',
        body: safeCheck,
      },
      walkthrough,
    ],
  };
}

function analyzeTests(files: ParsedFile[]): {
  summary: string;
  sections: AnalysisSection[];
} {
  const codeFiles = files.filter((f) => f.kind === 'code' || f.kind === 'diff');
  const targetFiles = codeFiles.length > 0 ? codeFiles : files;
  const combined = targetFiles.map((f) => f.content).join('\n');

  const isPython = targetFiles.some((f) => f.name.endsWith('.py'));
  const fnMatches = Array.from(
    combined.matchAll(/(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z0-9_]+)|def\s+([a-zA-Z0-9_]+)\s*\(/g)
  )
    .map((m) => m[1] || m[2])
    .filter((name) => name && !name.startsWith('_'));

  const uniqueFns = Array.from(new Set(fnMatches)).slice(0, 4);
  const targetName = uniqueFns[0] || 'processInput';

  const edgeCases = [
    'Empty list / empty string input (`[]` or `""`)',
    'Null / undefined / None values for optional or required fields',
    'Time zone boundaries (UTC vs. local offset, midnight/DST transitions)',
    'Malformed or unexpected formats (non-JSON string, negative numbers, extra whitespace)',
  ];

  const testCode = isPython
    ? `import pytest
from datetime import datetime, timezone

def test_${targetName}_empty_input():
    assert ${targetName}([]) == []

def test_${targetName}_none_values():
    with pytest.raises((ValueError, TypeError)):
        ${targetName}(None)

def test_${targetName}_timezone_utc_boundary():
    ts = datetime(2026, 3, 8, 2, 30, tzinfo=timezone.utc)
    result = ${targetName}([{"timestamp": ts.isoformat()}])
    assert result is not None

def test_${targetName}_malformed_format():
    with pytest.raises(ValueError):
        ${targetName}("not-valid-structured-data")`
    : `import { describe, it, expect } from 'vitest';

describe('${targetName} edge cases', () => {
  it('handles empty list or empty string safely', () => {
    expect(() => ${targetName}([])).not.toThrow();
  });

  it('handles null or undefined inputs without crashing', () => {
    expect(() => ${targetName}(null as unknown as never)).toThrow();
  });

  it('normalizes UTC and local time zone timestamps consistently', () => {
    const utcDate = '2026-03-08T02:30:00.000Z';
    const result = ${targetName}({ timestamp: utcDate });
    expect(result).toBeDefined();
  });

  it('rejects malformed or unexpected input formats', () => {
    expect(() => ${targetName}('malformed-payload' as unknown as never)).toThrow();
  });
});`;

  return {
    summary: `Generated ${edgeCases.length} edge-case test scenarios for ${
      uniqueFns.length > 0 ? uniqueFns.join(', ') : targetFiles.map((f) => f.name).join(', ')
    }.`,
    sections: [
      {
        heading: 'Edge Cases Covered Before PR',
        body: edgeCases.map((e, i) => `${i + 1}. ${e}`).join('\n'),
      },
      {
        heading: isPython ? 'Runnable pytest Suite' : 'Runnable Vitest / Jest Suite',
        body: 'Copy this into your test file and adjust the import path to match your module.',
        code: testCode,
        codeLang: isPython ? 'python' : 'typescript',
      },
    ],
  };
}

function analyzeBranchesAndHistory(files: ParsedFile[]): {
  summary: string;
  sections: AnalysisSection[];
} {
  const combined = files.map((f) => f.content).join('\n');
  const lines = combined.split(/\r?\n/);

  const branchLines = lines.filter((l) =>
    /^\s*(\*\s+)?(feature|fix|hotfix|chore|remotes\/origin)\/\S+/.test(l)
  );
  const mergedHints = branchLines.filter((l) => /merged|old|stale|2024|2025/i.test(l));
  const todoLines = lines.filter((l) => /(TODO|FIXME|HACK|WORKAROUND|NOTE):?/i.test(l));

  const cleanupCommands =
    branchLines.length > 0
      ? branchLines
          .slice(0, 5)
          .map((b) => b.replace(/^\s*\*\s*/, '').replace('remotes/origin/', '').trim())
          .map((b) => `git branch -d ${b} && git push origin --delete ${b}`)
          .join('\n')
      : `git fetch --prune\ngit branch --merged main | grep -v "main" | xargs -n 1 git branch -d`;

  return {
    summary: `Analyzed ${files.length} file(s): found ${branchLines.length} branch reference(s) and ${todoLines.length} inline context note(s).`,
    sections: [
      {
        heading: 'Stale & Merged Branch Findings',
        body:
          branchLines.length > 0
            ? `Detected ${branchLines.length} branch(es)${
                mergedHints.length > 0 ? ` (${mergedHints.length} appear stale or already merged)` : ''
              }. Review before deleting to ensure no unmerged work remains.`
            : 'No raw `git branch` output was detected in the upload. Use the safe cleanup commands below locally to prune merged branches.',
      },
      {
        heading: 'Safe Branch Cleanup Plan',
        body: 'Run these commands after verifying with `git log main..<branch>` that no unique commits remain:',
        code: cleanupCommands,
        codeLang: 'bash',
      },
      {
        heading: '"Who Touched This?" & Why It Was Written',
        body:
          todoLines.length > 0
            ? `Found ${todoLines.length} inline comment(s) explaining intent:\n` +
              todoLines.slice(0, 5).map((t) => `• ${t.trim()}`).join('\n')
            : 'No TODO/FIXME/HACK comments were found. Run `git log -S "<symbol>" -p` on the confusing function to see the exact commit message and PR context.',
      },
    ],
  };
}

function analyzeReleaseAndStandup(files: ParsedFile[]): {
  summary: string;
  sections: AnalysisSection[];
} {
  const combined = files.map((f) => f.content).join('\n');
  const lines = combined
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const commitLike = lines.filter((l) =>
    /^(feat|fix|chore|docs|refactor|perf|test|ci)(\(.+\))?:/i.test(l) ||
    /^[-*]\s+/.test(l)
  );

  const highlights = (commitLike.length > 0 ? commitLike : lines).slice(0, 5);
  const bulletText = highlights.map((h) => `• ${h.replace(/^[-*]\s+/, '')}`).join('\n');

  return {
    summary: `Summarized ${highlights.length} key update(s) from ${files.length} uploaded file(s).`,
    sections: [
      {
        heading: 'Daily Standup Update',
        body: `Done:\n${bulletText}\n\nNext:\n• Verify tests and open/merge pending PRs.\n\nBlockers:\n• None reported.`,
      },
      {
        heading: 'Manager & Non-Technical Summary',
        body: `The team completed ${highlights.length} targeted improvements focused on reliability, bug fixes, and developer workflow stability. Everything is on track for the upcoming release.`,
      },
      {
        heading: 'Draft Release Notes',
        body: `What's New:\n${bulletText}`,
      },
    ],
  };
}
