import { useState } from 'react';
import { AnalysisResult } from '../types/devmate';

interface AnalysisOutputProps {
  result: AnalysisResult;
}

/**
 * Displays the structured output for the chosen developer tool with accessible copyable code blocks.
 */
export function AnalysisOutput({ result }: AnalysisOutputProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function handleCopy(code: string, key: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  return (
    <section className="result-card chat-bubble assistant-bubble" aria-label="Analysis output">
      <div className="result-header">
        <h2 className="result-title">{result.actionTitle}</h2>
        <div className="scan-pills">
          <span className="pill">{result.mode === 'gemini' ? 'Gemini AI' : 'Local Mode'}</span>
          <span className="pill">{result.generatedAt}</span>
        </div>
      </div>
      {result.notice && (
        <p className="history-meta" role="note" style={{ margin: 0 }}>
          {result.notice}
        </p>
      )}
      <p className="result-summary">{result.summary}</p>
      {result.sections.map((sec) => (
        <div key={sec.heading} className="result-section">
          <div className="section-heading-row">
            <h3>{sec.heading}</h3>
            {sec.code && (
              <button
                type="button"
                className="copy-code-btn"
                onClick={() => void handleCopy(sec.code!, sec.heading)}
                aria-label={`Copy code from ${sec.heading}`}
              >
                {copiedKey === sec.heading ? 'Copied!' : 'Copy'}
              </button>
            )}
          </div>
          <p>{sec.body}</p>
          {sec.code && (
            <pre className="code-block" tabIndex={0} aria-label={`${sec.heading} code snippet`}>
              <code>{sec.code}</code>
            </pre>
          )}
        </div>
      ))}
    </section>
  );
}
