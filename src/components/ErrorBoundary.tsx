import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level error boundary that catches unexpected render failures gracefully.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <main className="output-stream" role="alert">
          <div className="stream-container">
            <section className="result-card">
              <h1>Something went wrong</h1>
              <p>DevMate hit an unexpected display error. Reload the page to start a fresh session.</p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => window.location.reload()}
              >
                Reload DevMate
              </button>
            </section>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
