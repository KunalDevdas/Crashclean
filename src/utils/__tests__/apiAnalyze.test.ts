import { describe, it, expect, vi } from 'vitest';
import type { IncomingMessage, ServerResponse } from 'node:http';
import handler, { GeminiGeneratorLike, processAnalyzePayload } from '../../../api/analyze';

describe('Serverless /api/analyze handler', () => {
  it('rejects non-POST HTTP methods with 405', async () => {
    const req = { method: 'GET' } as IncomingMessage;
    let statusCode = 0;
    let rawBody = '';
    const res = {
      setHeader: vi.fn(),
      set statusCode(code: number) {
        statusCode = code;
      },
      get statusCode() {
        return statusCode;
      },
      end: (chunk?: string) => {
        rawBody = chunk ?? '';
      },
    } as unknown as ServerResponse;

    await handler(req, res);
    expect(statusCode).toBe(405);
    expect(JSON.parse(rawBody).ok).toBe(false);
  });

  it('validates missing payload and invalid actionId with 400', async () => {
    const badMode = await processAnalyzePayload({ mode: 'unknown', context: 'abc' });
    expect(badMode.status).toBe(400);

    const emptyContext = await processAnalyzePayload({
      mode: 'analyze',
      actionId: 'log-explainer',
      context: '   ',
    });
    expect(emptyContext.status).toBe(400);

    const badAction = await processAnalyzePayload({
      mode: 'analyze',
      actionId: 'invalid-action',
      context: 'console.log(1)',
    });
    expect(badAction.status).toBe(400);
  });

  it('returns graceful fallback notice when GEMINI_API_KEY is not configured', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const result = await processAnalyzePayload({
      mode: 'analyze',
      actionId: 'log-explainer',
      context: 'TypeError: Cannot read properties of null',
    });

    process.env.GEMINI_API_KEY = prevKey;

    expect(result.status).toBe(200);
    expect(result.body.ok).toBe(false);
    expect(result.body.fallback).toBe(true);
    expect(result.body.notice).toContain('GEMINI_API_KEY');
  });

  it('calls mocked Gemini generator for analyze mode and redacts secret strings', async () => {
    const mockGenerator: GeminiGeneratorLike = {
      generateContent: vi.fn(async (params) => {
        expect(params.contents).not.toContain('AIzaSyFakeSecret12345678901234567');
        return {
          text: JSON.stringify({
            summary: 'Pinpointed crash in api.ts line 12.',
            sections: [{ heading: 'Root Cause', body: 'Null user payload.' }],
          }),
        };
      }),
    };

    const result = await processAnalyzePayload(
      {
        mode: 'analyze',
        actionId: 'log-explainer',
        context: 'AIzaSyFakeSecret12345678901234567 TypeError at api.ts:12:4',
        targetPath: 'src/api',
      },
      { apiKey: 'server-test-key', generator: mockGenerator }
    );

    expect(result.status).toBe(200);
    expect(result.body.ok).toBe(true);
    expect(result.body.summary).toContain('api.ts');
    expect(result.body.sections).toHaveLength(1);
  });

  it('calls mocked Gemini generator for followup mode and handles generator errors safely', async () => {
    const okGenerator: GeminiGeneratorLike = {
      generateContent: vi.fn(async () => ({ text: 'Check DATABASE_URL first.' })),
    };

    const okRes = await processAnalyzePayload(
      {
        mode: 'followup',
        question: 'What env var should I verify?',
        summary: 'Connection failed.',
        context: 'ECONNREFUSED 127.0.0.1:5432',
      },
      { apiKey: 'server-test-key', generator: okGenerator }
    );
    expect(okRes.status).toBe(200);
    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.answer).toContain('DATABASE_URL');

    const failingGenerator: GeminiGeneratorLike = {
      generateContent: vi.fn(async () => {
        throw new Error('upstream timeout');
      }),
    };

    const errRes = await processAnalyzePayload(
      {
        mode: 'analyze',
        actionId: 'test-catcher',
        context: 'export function add(a: number, b: number) { return a + b; }',
      },
      { apiKey: 'server-test-key', generator: failingGenerator }
    );
    expect(errRes.status).toBe(200);
    expect(errRes.body.ok).toBe(false);
    expect(errRes.body.fallback).toBe(true);
  });
});
