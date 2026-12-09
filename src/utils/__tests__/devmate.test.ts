import { describe, it, expect, vi, afterEach } from 'vitest';
import { detectFileKind, parsePastedInput } from '../fileParser';
import { runAnalysis, runLocalAnalysis } from '../analyzers';
import { requestServerAnalysis } from '../../services/analyzeService';
import { answerFollowUpQuestion } from '../chatAssistant';
import { applyTheme, getInitialTheme, toggleThemeMode } from '../theme';
import {
  clearUserSessions,
  compactSessionsForStorage,
  continueAsGuest,
  formatSessionAsMarkdown,
  loadUserSessions,
  saveUserSessions,
  signInUser,
  signOutUser,
  signUpUser,
  STORAGE_SCHEMA_VERSION,
} from '../auth';
import { isSensitiveFilename, redactSecrets, sanitizeRelativePath } from '../sanitizer';
import { ScanSummary, SessionItem } from '../../types/devmate';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DevMate fileParser', () => {
  it('detects log stack traces accurately', () => {
    const kind = detectFileKind(
      'server.log',
      'TypeError: Cannot read properties of undefined (reading "id")\n    at handler (src/api.ts:42:10)'
    );
    expect(kind).toBe('log');
  });

  it('parses pasted diff input into a valid ScanSummary', () => {
    const scan = parsePastedInput(
      'diff --git a/app.ts b/app.ts\n@@ -1,2 +1,3 @@\n+export function sum(a: number) {}'
    );
    expect(scan.totalFiles).toBe(1);
    expect(scan.detectedKinds).toContain('diff');
  });
});

describe('DevMate 4 analyzers', () => {
  it('explains stack traces with file and line number', () => {
    const scan = parsePastedInput(
      'TypeError: Cannot read properties of undefined\n    at parseUser (src/auth.ts:18:5)'
    );
    const result = runLocalAnalysis('log-explainer', scan);
    expect(result.sections[0].body).toContain('src/auth.ts (line 18, column 5)');
  });

  it('generates edge-case tests for uploaded code', () => {
    const scan = parsePastedInput(
      'export function calculateTotal(items: number[]) { return 0; }',
      'cart.ts'
    );
    const result = runLocalAnalysis('test-catcher', scan);
    expect(result.sections[1].code).toContain('calculateTotal');
  });

  it('flags stale branches and provides cleanup plan', () => {
    const scan = parsePastedInput(
      '  feature/old-login-merged\n  fix/typo-2024\n// TODO: temporary workaround'
    );
    const result = runLocalAnalysis('branch-helper', scan);
    expect(result.sections[1].code).toContain('git branch -d');
  });

  it('summarizes commits into standup and release notes', () => {
    const scan = parsePastedInput('feat: add dark mode\nfix: resolve null crash on empty list');
    const result = runLocalAnalysis('release-summarizer', scan);
    expect(result.sections[0].heading).toBe('Daily Standup Update');
    expect(result.sections[2].body).toContain('add dark mode');
  });
});

describe('DevMate server proxy client & follow-up chat', () => {
  it('handles server fallback gracefully when /api/analyze returns fallback notice', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          fallback: true,
          notice: 'Server GEMINI_API_KEY is not configured; using Local Mode.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const scan = parsePastedInput('Error: missing env var');
    const res = await requestServerAnalysis('log-explainer', scan);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.notice).toContain('Local Mode');
    }
  });

  it('uses server Gemini result in runAnalysis when /api/analyze succeeds', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          summary: 'Gemini explained the TypeError in src/app.ts.',
          sections: [{ heading: 'Root Cause', body: 'Missing null guard on payload.' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const scan = parsePastedInput('TypeError: Cannot read properties of null\n    at fn (src/app.ts:10:2)');
    const res = await runAnalysis('log-explainer', scan);
    expect(res.mode).toBe('gemini');
    expect(res.summary).toContain('Gemini explained');
  });

  it('answers basic questions locally and provides Gemini handoff for deep questions', () => {
    const scan = parsePastedInput('feat: initial release', 'CHANGELOG.md');
    const analysis = runLocalAnalysis('release-summarizer', scan);

    const basic = answerFollowUpQuestion('which file was scanned?', scan, analysis);
    expect(basic.text).toContain('CHANGELOG.md');
    expect(basic.handoffUrl).toBeUndefined();

    const deep = answerFollowUpQuestion('How should we refactor our microservices?', scan, analysis);
    expect(deep.handoffUrl).toContain('https://gemini.google.com/app?q=');
  });
});

describe('DevMate Option 1 folder explanation, Theme, and Versioned Auth Persistence', () => {
  it('explains how a specific folder works in plain English in Option 1', () => {
    const scan: ScanSummary = {
      totalFiles: 2,
      skippedFiles: 0,
      totalLines: 12,
      totalBytes: 256,
      detectedKinds: ['code'],
      files: [
        {
          name: 'parser.ts',
          path: 'src/utils/parser.ts',
          size: 128,
          content: "import { helper } from './helper';\nexport function parseData() { return helper(); }",
          language: 'TypeScript',
          lineCount: 2,
          kind: 'code',
        },
        {
          name: 'index.ts',
          path: 'src/index.ts',
          size: 128,
          content: 'export const appReady = true;',
          language: 'TypeScript',
          lineCount: 1,
          kind: 'code',
        },
      ],
    };

    const res = runLocalAnalysis('log-explainer', scan, 'src/utils');
    expect(res.summary).toContain('src/utils');
    expect(res.sections[0].body).toContain('src/utils/parser.ts');
    expect(res.sections[0].body).toContain('parseData');
    expect(res.sections[0].body).not.toContain('src/index.ts');
  });

  it('persists Dark and Light theme mode in storage', () => {
    const storage = createMemoryStorage();
    expect(getInitialTheme(storage)).toBe('light');

    const dark = applyTheme('dark', storage);
    expect(dark).toBe('dark');
    expect(getInitialTheme(storage)).toBe('dark');

    const backToLight = toggleThemeMode('dark', storage);
    expect(backToLight).toBe('light');
    expect(getInitialTheme(storage)).toBe('light');
  });

  it('supports schema-versioned persistence, Sign Up/Sign In scoping, clear, and Markdown export', async () => {
    const storage = createMemoryStorage();
    const guest = continueAsGuest(storage);
    expect(guest.isGuest).toBe(true);

    const signup = await signUpUser('dev@example.com', 'secret123', 'Dev User', storage);
    expect(signup.ok).toBe(true);
    if (!signup.ok) return;

    const sampleSession: SessionItem = {
      id: 's1',
      title: 'auth.log',
      createdAt: '12:00',
      scan: parsePastedInput('Error: token expired'),
      selectedAction: 'log-explainer',
      result: runLocalAnalysis('log-explainer', parsePastedInput('Error: token expired')),
    };

    saveUserSessions(signup.user.id, [sampleSession], storage);
    const rawSaved = JSON.parse(storage.getItem(`devmate-sessions-${signup.user.id}`) ?? '{}');
    expect(rawSaved.version).toBe(STORAGE_SCHEMA_VERSION);

    expect(formatSessionAsMarkdown(sampleSession)).toContain('# DevMate Report: auth.log');

    signOutUser(storage);
    expect(loadUserSessions('guest', storage)).toHaveLength(0);

    const signin = await signInUser('dev@example.com', 'secret123', storage);
    expect(signin.ok).toBe(true);
    if (signin.ok) {
      const restored = loadUserSessions(signin.user.id, storage);
      expect(restored).toHaveLength(1);
      expect(restored[0].title).toBe('auth.log');

      clearUserSessions(signin.user.id, storage);
      expect(loadUserSessions(signin.user.id, storage)).toHaveLength(0);
    }
  });
});

describe('DevMate Security, Efficiency & Analyzer Depth', () => {
  it('redacts API keys, tokens, and prevents path traversal', () => {
    const raw =
      'GEMINI_API_KEY=AIzaSyDummyKey1234567890123456\nAuthorization: Bearer secret-jwt-token-value';
    const clean = redactSecrets(raw);
    expect(clean).not.toContain('AIzaSyDummyKey1234567890123456');
    expect(clean).not.toContain('secret-jwt-token-value');
    expect(sanitizeRelativePath('../../etc/passwd')).toBe('etc/passwd');
    expect(isSensitiveFilename('.env.local')).toBe(true);
    expect(isSensitiveFilename('certs/server.pem')).toBe(true);
    expect(isSensitiveFilename('src/App.tsx')).toBe(false);
  });

  it('compacts sessions and handles storage quota errors gracefully', () => {
    const bigText = 'x'.repeat(10000);
    const sessions: SessionItem[] = Array.from({ length: 25 }, (_, i) => ({
      id: `s-${i}`,
      title: `file-${i}.ts`,
      createdAt: '10:00',
      scan: parsePastedInput(bigText, `file-${i}.ts`),
      selectedAction: 'log-explainer',
      result: null,
    }));

    const compacted = compactSessionsForStorage(sessions);
    expect(compacted).toHaveLength(20);
    expect(compacted[0].scan.files[0].content.length).toBeLessThanOrEqual(4000);

    const throwingStorage: Storage = {
      ...createMemoryStorage(),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(() => saveUserSessions('user-1', sessions, throwingStorage)).not.toThrow();
  });

  it('generates async tests, extracts git authors, and categorizes releases', () => {
    const asyncScan = parsePastedInput(
      'export async function fetchUser(id: string) { return null; }',
      'user.ts'
    );
    const testRes = runLocalAnalysis('test-catcher', asyncScan);
    expect(testRes.sections[1].code).toContain('async () =>');

    const gitScan = parsePastedInput(
      'Author: Alice <alice@example.com>\nDate: 2026-12-09\n// HACK: retry timeout'
    );
    const branchRes = runLocalAnalysis('branch-helper', gitScan);
    expect(branchRes.sections[2].body).toContain('Author: Alice');

    const releaseScan = parsePastedInput('feat: add theme toggle\nfix: guard null payload');
    const releaseRes = runLocalAnalysis('release-summarizer', releaseScan);
    expect(releaseRes.sections[2].body).toContain('Features:');
    expect(releaseRes.sections[2].body).toContain('Bug Fixes:');
  });
});
