import { describe, it, expect } from 'vitest';
import { detectFileKind, parsePastedInput } from '../fileParser';
import { runAnalysis, runLocalAnalysis } from '../analyzers';
import { analyzeWithGemini } from '../geminiClient';
import { answerFollowUpQuestion } from '../chatAssistant';

describe('DevMate fileParser', () => {
  it('detects log stack traces accurately', () => {
    const kind = detectFileKind(
      'server.log',
      'TypeError: Cannot read properties of undefined (reading "id")\n    at handler (src/api.ts:42:10)'
    );
    expect(kind).toBe('log');
  });

  it('parses pasted diff input into a valid ScanSummary', () => {
    const scan = parsePastedInput('diff --git a/app.ts b/app.ts\n@@ -1,2 +1,3 @@\n+export function sum(a: number) {}');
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
    const scan = parsePastedInput('export function calculateTotal(items: number[]) { return 0; }', 'cart.ts');
    const result = runLocalAnalysis('test-catcher', scan);
    expect(result.sections[1].code).toContain('calculateTotal');
  });

  it('flags stale branches and provides cleanup plan', () => {
    const scan = parsePastedInput('  feature/old-login-merged\n  fix/typo-2024\n// TODO: temporary workaround');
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

describe('DevMate Gemini integration & follow-up chat', () => {
  it('handles missing API key gracefully in analyzeWithGemini', async () => {
    const scan = parsePastedInput('Error: missing env var');
    const res = await analyzeWithGemini('log-explainer', scan, '');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.notice).toContain('Local Mode');
    }
  });

  it('falls back cleanly to local analysis in runAnalysis when no key is set', async () => {
    const scan = parsePastedInput('TypeError: Cannot read properties of null\n    at fn (src/app.ts:10:2)');
    const res = await runAnalysis('log-explainer', scan);
    expect(res.mode).toBe('local');
    expect(res.notice).toBeDefined();
    expect(res.sections[0].body).toContain('src/app.ts');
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
