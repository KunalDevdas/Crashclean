import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../App';

describe('DevMate UI Integration Workflows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          fallback: true,
          notice: 'Running in Local Mode.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('scans pasted logs, runs Option 1, saves to sidebar, and supports Clear History', async () => {
    const user = userEvent.setup();
    render(<App />);

    const textarea = screen.getByLabelText(/paste stack trace/i);
    await user.type(
      textarea,
      'TypeError: Cannot read properties of undefined\n    at handler (src/server.ts:24:9)'
    );

    await user.click(screen.getByRole('button', { name: /scan pasted input/i }));

    expect(screen.getByText(/1 file\(s\)/i)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /plain-english code, folder & crash explainer/i })
    );

    await waitFor(() => {
      expect(screen.getByText(/src\/server\.ts \(line 24, column 9\)/i)).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /re-run this analysis/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /export session report as markdown/i })
    ).toBeInTheDocument();

    const clearBtn = screen.getByRole('button', { name: /clear all saved session history/i });
    await user.click(clearBtn);

    expect(screen.getByText(/no saved sessions yet/i)).toBeInTheDocument();
  });

  it('toggles Dark/Light mode and opens/closes AuthModal with Escape key', async () => {
    const user = userEvent.setup();
    render(<App />);

    const themeBtn = screen.getByRole('button', { name: /switch to dark mode/i });
    await user.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('devmate-theme')).toBe('dark');

    await user.click(screen.getByRole('button', { name: /sign in \/ sign up/i }));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
