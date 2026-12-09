import {
  ActionOption,
  ActionOptionId,
  AnalysisResult,
  AnalysisSection,
  ParsedFile,
  ScanSummary,
} from '../types/devmate';
import { requestServerAnalysis } from '../services/analyzeService';

export const ACTION_OPTIONS: readonly ActionOption[] = [
  {
    id: 'log-explainer',
    number: 1,
    title: 'Plain-English Code, Folder & Crash Explainer',
    subtitle:
      'Explain how code or any specific folder works, plus pinpoint log/crash file:line & root cause.',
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

function getActionOption(actionId: ActionOptionId): ActionOption {
  return ACTION_OPTIONS.find((o) => o.id === actionId) ?? ACTION_OPTIONS[0];
}

function formatTimestamp(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Runs the selected developer workflow, preferring Gemini AI when configured and falling back to Local Mode.
 */
export async function runAnalysis(
  actionId: ActionOptionId,
  scan: ScanSummary,
  targetPath?: string
): Promise<AnalysisResult> {
  const option = getActionOption(actionId);
  const generatedAt = formatTimestamp();

  const serverResult = await requestServerAnalysis(actionId, scan, targetPath);
  if (serverResult.ok) {
    return {
      actionId,
      actionTitle: option.title,
      summary: serverResult.summary,
      sections: serverResult.sections,
      generatedAt,
      mode: 'gemini',
    };
  }

  const localResult = runLocalAnalysis(actionId, scan, targetPath);
  return {
    ...localResult,
    notice: serverResult.notice,
  };
}

/**
 * Executes deterministic local static analysis for any of the 4 DevMate workflows.
 */
export function runLocalAnalysis(
  actionId: ActionOptionId,
  scan: ScanSummary,
  targetPath?: string
): AnalysisResult {
  const option = getActionOption(actionId);
  const generatedAt = formatTimestamp();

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
      /(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z0-9_]+)|(?:export\s+)?(?:const|class)\s+([a-zA-Z0-9_]+)\s*=|def\s+([a-zA-Z0-9_]+)\s*\(|func\s+(?:\([^)]+\)\s+)?([a-zA-Z0-9_]+)\s*\(|fn\s+([a-zA-Z0-9_]+)\s*\(/g
    )
  );
  return Array.from(
    new Set(
      matches
        .map((m) => m[1] || m[2] || m[3] || m[4] || m[5])
        .filter((s) => Boolean(s) && !s.startsWith('_'))
    )
  );
}

function extractImports(content: string): string[] {
  const matches = Array.from(
    content.matchAll(/(?:import\s+.*?\s+from\s+['"]([^'"]+)['"]|from\s+([a-zA-Z0-9_.]+)\s+import)/g)
  );
  return Array.from(new Set(matches.map((m) => m[1] || m[2]).filter(Boolean)));
}

/**
 * Generates a plain-English walkthrough of the uploaded files or a specific target folder.
 */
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

function findCrashLocation(combined: string): string {
  const jsFrame = combined.match(/at\s+(?:[\w.<>]+\s+)?\(?([^\s():]+):(\d+):(\d+)\)?/);
  if (jsFrame) return `${jsFrame[1]} (line ${jsFrame[2]}, column ${jsFrame[3]})`;

  const pyFrame = combined.match(/File\s+"([^"]+)",\s+line\s+(\d+)/);
  if (pyFrame) return `${pyFrame[1]} (line ${pyFrame[2]})`;

  const genericFrame = combined.match(/([\w./-]+\.(?:ts|tsx|js|jsx|py|go|java|rb)):(\d+)/);
  if (genericFrame) return `${genericFrame[1]} (line ${genericFrame[2]})`;

  return 'Not explicitly found in the uploaded snippet';
}

function diagnoseCrashCause(combined: string): { explanation: string; safeCheck: string } {
  if (/Cannot read propert|undefined|null|NoneType/i.test(combined)) {
    return {
      explanation:
        'A variable or object property was accessed before it had a valid value (it was null, undefined, or None). This usually happens when an API response, database query, or optional config field is missing.',
      safeCheck:
        'Add a guard or debug check right before the failing line to confirm the object exists, and verify any required env vars or API keys are populated.',
    };
  }
  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND|network|fetch failed/i.test(combined)) {
    return {
      explanation:
        'The service tried to reach another server, database, or API, but the connection was refused or timed out.',
      safeCheck:
        'Check that the target service URL/port env var (e.g., DATABASE_URL or API_BASE_URL) is correct and that the downstream service is running and reachable.',
    };
  }
  if (/ENOENT|no such file|FileNotFoundError/i.test(combined)) {
    return {
      explanation:
        'The program tried to read or write a file path that does not exist in the current working directory or container.',
      safeCheck:
        'Verify the relative/absolute file path and check whether the file was included in the build or mounted volume.',
    };
  }
  if (/401|403|Unauthorized|Forbidden|API_KEY|token/i.test(combined)) {
    return {
      explanation:
        'Authentication or authorization failed when calling an external service or protected endpoint.',
      safeCheck:
        'Inspect your environment variables (without printing secrets) to ensure the API token is present, non-empty, and has the required permissions.',
    };
  }
  return {
    explanation:
      'The application encountered an unexpected runtime error while processing an input or external dependency.',
    safeCheck:
      'Verify that all required environment variables are set and log the shape of the incoming payload right before the failing line.',
  };
}

function analyzeCodeAndLogs(
  files: ParsedFile[],
  targetPath?: string
): { summary: string; sections: AnalysisSection[] } {
  const combined = files.map((f) => `--- ${f.path} ---\n${f.content}`).join('\n');
  const lines = combined.split(/\r?\n/);

  const errorLine =
    lines.find((l) =>
      /(TypeError|ReferenceError|SyntaxError|KeyError|ValueError|AttributeError|NullPointerException|Unhandled|FATAL|ERROR)/i.test(
        l
      )
    ) || lines.find((l) => /error|exception|failed/i.test(l));

  const location = findCrashLocation(combined);
  const hasCrashSignals = Boolean(
    errorLine || location !== 'Not explicitly found in the uploaded snippet'
  );
  const walkthrough = explainFolderOrFiles(files, targetPath);

  if (!hasCrashSignals) {
    return {
      summary: targetPath?.trim()
        ? `Explained how "${targetPath.trim()}" works in plain English across ${files.length} uploaded file(s).`
        : `Explained how ${files.length} uploaded file(s) work in plain English.`,
      sections: [walkthrough],
    };
  }

  const { explanation, safeCheck } = diagnoseCrashCause(combined);
  return {
    summary: errorLine
      ? `Detected error: ${errorLine.trim().slice(0, 140)}`
      : `Scanned ${files.length} file(s) for code structure and error signals.`,
    sections: [
      { heading: 'Likely File & Line Number', body: location },
      { heading: 'Plain-English Root Cause', body: explanation },
      { heading: 'Safe First Check', body: safeCheck },
      walkthrough,
    ],
  };
}

function analyzeTests(files: ParsedFile[]): { summary: string; sections: AnalysisSection[] } {
  const codeFiles = files.filter((f) => f.kind === 'code' || f.kind === 'diff');
  const targetFiles = codeFiles.length > 0 ? codeFiles : files;
  const combined = targetFiles.map((f) => f.content).join('\n');

  const isPython = targetFiles.some((f) => f.name.endsWith('.py'));
  const isAsync = /\basync\s+(?:function|def)\b/.test(combined);
  const symbols = extractSymbols(combined).slice(0, 4);
  const targetName = symbols[0] || 'processInput';

  const edgeCases = [
    'Empty list / empty string input (`[]` or `""`)',
    'Null / undefined / None values for optional or required fields',
    'Time zone boundaries (UTC vs. local offset, midnight/DST transitions)',
    'Malformed or unexpected formats (non-JSON string, negative numbers, extra whitespace)',
  ];

  const awaitKw = isAsync ? 'await ' : '';
  const asyncFnKw = isAsync ? 'async ' : '';

  const testCode = isPython
    ? `import pytest
from datetime import datetime, timezone

${asyncFnKw}def test_${targetName}_empty_input():
    assert ${awaitKw}${targetName}([]) == []

${asyncFnKw}def test_${targetName}_none_values():
    with pytest.raises((ValueError, TypeError)):
        ${awaitKw}${targetName}(None)

${asyncFnKw}def test_${targetName}_timezone_utc_boundary():
    ts = datetime(2026, 3, 8, 2, 30, tzinfo=timezone.utc)
    result = ${awaitKw}${targetName}([{"timestamp": ts.isoformat()}])
    assert result is not None

${asyncFnKw}def test_${targetName}_malformed_format():
    with pytest.raises(ValueError):
        ${awaitKw}${targetName}("not-valid-structured-data")`
    : `import { describe, it, expect } from 'vitest';

describe('${targetName} edge cases', () => {
  it('handles empty list or empty string safely', ${asyncFnKw}() => {
    const result = ${awaitKw}${targetName}([]);
    expect(result).toBeDefined();
  });

  it('handles null or undefined inputs without crashing', ${asyncFnKw}() => {
    ${
      isAsync
        ? `await expect(${targetName}(null as unknown as never)).rejects.toThrow();`
        : `expect(() => ${targetName}(null as unknown as never)).toThrow();`
    }
  });

  it('normalizes UTC and local time zone timestamps consistently', ${asyncFnKw}() => {
    const utcDate = '2026-03-08T02:30:00.000Z';
    const result = ${awaitKw}${targetName}({ timestamp: utcDate });
    expect(result).toBeDefined();
  });

  it('rejects malformed or unexpected input formats', ${asyncFnKw}() => {
    ${
      isAsync
        ? `await expect(${targetName}('malformed-payload' as unknown as never)).rejects.toThrow();`
        : `expect(() => ${targetName}('malformed-payload' as unknown as never)).toThrow();`
    }
  });
});`;

  return {
    summary: `Generated ${edgeCases.length} edge-case test scenarios for ${
      symbols.length > 0 ? symbols.join(', ') : targetFiles.map((f) => f.name).join(', ')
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
  const authorLines = lines.filter((l) => /^(Author:|Date:)/i.test(l.trim())).slice(0, 6);

  const cleanupCommands =
    branchLines.length > 0
      ? branchLines
          .slice(0, 5)
          .map((b) => b.replace(/^\s*\*\s*/, '').replace('remotes/origin/', '').trim())
          .map((b) => `git branch -d ${b} && git push origin --delete ${b}`)
          .join('\n')
      : `git fetch --prune\ngit branch --merged main | grep -v "main" | xargs -n 1 git branch -d`;

  const historyDetails: string[] = [];
  if (authorLines.length > 0) {
    historyDetails.push('Commit Authors & Dates:', ...authorLines.map((a) => `• ${a.trim()}`));
  }
  if (todoLines.length > 0) {
    historyDetails.push(
      `Found ${todoLines.length} inline comment(s) explaining intent:`,
      ...todoLines.slice(0, 5).map((t) => `• ${t.trim()}`)
    );
  }
  if (historyDetails.length === 0) {
    historyDetails.push(
      'No git commit metadata or TODO/FIXME/HACK comments were found. Run `git log -S "<symbol>" -p` on the confusing function to see the exact commit author and PR context.'
    );
  }

  return {
    summary: `Analyzed ${files.length} file(s): found ${branchLines.length} branch reference(s), ${authorLines.length} commit attribution line(s), and ${todoLines.length} inline context note(s).`,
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
        body: historyDetails.join('\n'),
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

  const features = lines.filter((l) => /^feat(\(.+\))?:/i.test(l)).slice(0, 4);
  const fixes = lines.filter((l) => /^fix(\(.+\))?:/i.test(l)).slice(0, 4);
  const other = lines
    .filter(
      (l) =>
        !/^(feat|fix)(\(.+\))?:/i.test(l) &&
        (/^(chore|docs|refactor|perf|test|ci)(\(.+\))?:/i.test(l) || /^[-*]\s+/.test(l))
    )
    .slice(0, 4);

  const allCategorized = [...features, ...fixes, ...other];
  const highlights = (allCategorized.length > 0 ? allCategorized : lines).slice(0, 6);
  const bulletText = highlights.map((h) => `• ${h.replace(/^[-*]\s+/, '')}`).join('\n');

  const releaseLines: string[] = [];
  if (features.length > 0) {
    releaseLines.push('Features:', ...features.map((f) => `• ${f}`));
  }
  if (fixes.length > 0) {
    releaseLines.push('Bug Fixes:', ...fixes.map((f) => `• ${f}`));
  }
  if (other.length > 0 || releaseLines.length === 0) {
    const rest = other.length > 0 ? other : highlights;
    releaseLines.push('Updates:', ...rest.map((r) => `• ${r.replace(/^[-*]\s+/, '')}`));
  }

  return {
    summary: `Summarized ${highlights.length} key update(s) from ${files.length} uploaded file(s).`,
    sections: [
      {
        heading: 'Daily Standup Update',
        body: `Done:\n${bulletText}\n\nNext:\n• Verify tests and open/merge pending PRs.\n\nBlockers:\n• None reported.`,
      },
      {
        heading: 'Manager & Non-Technical Summary',
        body: `The team completed ${highlights.length} targeted update(s) (${features.length} feature(s), ${fixes.length} fix(es)) focused on reliability and engineering workflow velocity.`,
      },
      {
        heading: 'Draft Release Notes',
        body: releaseLines.join('\n'),
      },
    ],
  };
}
