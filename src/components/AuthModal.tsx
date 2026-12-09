import React, { useEffect, useRef, useState } from 'react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitAuth: (
    mode: 'signin' | 'signup',
    email: string,
    password: string,
    name: string
  ) => Promise<string | null>;
  onContinueGuest: () => void;
}

/**
 * Accessible Sign In / Sign Up dialog supporting Escape key close and Guest access.
 */
export function AuthModal({
  isOpen,
  onClose,
  onSubmitAuth,
  onContinueGuest,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    emailRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const err = await onSubmitAuth(mode, email, password, name);
    if (err) {
      setError(err);
    } else {
      setEmail('');
      setPassword('');
      setName('');
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="auth-modal-title">
            {mode === 'signin' ? 'Sign In to DevMate' : 'Create DevMate Account'}
          </h2>
          <button
            type="button"
            className="sidebar-toggle"
            onClick={onClose}
            aria-label="Close authentication modal"
          >
            Close
          </button>
        </div>

        <div className="modal-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={mode === 'signin' ? 'btn-primary' : 'sidebar-toggle'}
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={mode === 'signup' ? 'btn-primary' : 'sidebar-toggle'}
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="modal-form">
          {mode === 'signup' && (
            <input
              type="text"
              className="modal-input"
              placeholder="Display name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Display name"
            />
          )}
          <input
            ref={emailRef}
            type="email"
            className="modal-input"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            aria-label="Email address"
          />
          <input
            type="password"
            className="modal-input"
            placeholder="Password (min 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            aria-label="Password"
          />
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary">
            {mode === 'signin' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <button type="button" className="sidebar-toggle" onClick={onContinueGuest}>
          Continue as Guest
        </button>
      </div>
    </div>
  );
}
