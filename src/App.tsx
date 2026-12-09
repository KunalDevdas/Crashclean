import React, { useEffect, useRef, useState } from 'react';
import { ActionOptionId, ScanSummary, SessionItem } from './types/devmate';
import { parsePastedInput, parseUploadedFiles } from './utils/fileParser';
import { ACTION_OPTIONS, runAnalysis } from './utils/analyzers';
import { answerFollowUpQuestion, ChatMessage } from './utils/chatAssistant';
import { applyTheme, getInitialTheme, ThemeMode, toggleThemeMode } from './utils/theme';
import {
  AuthUser,
  continueAsGuest,
  getCurrentUser,
  loadUserSessions,
  saveUserSessions,
  signInUser,
  signOutUser,
  signUpUser,
} from './utils/auth';

export function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [user, setUser] = useState<AuthUser>(() => getCurrentUser() ?? continueAsGuest());
  const [sessions, setSessions] = useState<SessionItem[]>(() =>
    loadUserSessions((getCurrentUser() ?? continueAsGuest()).id)
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [currentScan, setCurrentScan] = useState<ScanSummary | null>(null);
  const [selectedAction, setSelectedAction] = useState<ActionOptionId | null>(null);
  const [targetPath, setTargetPath] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveUserSessions(user.id, sessions);
  }, [user.id, sessions]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const displayedScan = activeSession ? activeSession.scan : currentScan;
  const displayedAction = activeSession ? activeSession.selectedAction : selectedAction;
  const displayedResult = activeSession ? activeSession.result : null;

  function handleNewSession() {
    setActiveSessionId(null);
    setCurrentScan(null);
    setSelectedAction(null);
    setTargetPath('');
    setPasteText('');
    setChatMessages([]);
    setChatInput('');
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const scan = await parseUploadedFiles(fileList);
    setActiveSessionId(null);
    setCurrentScan(scan);
    setSelectedAction(null);
  }

  function handlePasteAnalyze() {
    if (!pasteText.trim()) return;
    const scan = parsePastedInput(pasteText);
    setActiveSessionId(null);
    setCurrentScan(scan);
    setSelectedAction(null);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFiles(e.dataTransfer.files);
    }
  }

  async function handleSelectOption(optionId: ActionOptionId) {
    const scan = displayedScan;
    if (!scan || isAnalyzing) return;

    setIsAnalyzing(true);
    setSelectedAction(optionId);
    try {
      const result = await runAnalysis(optionId, scan, targetPath);
      const id = activeSession ? activeSession.id : `session-${Date.now()}`;
      const title =
        scan.files[0]?.name
          ? `${scan.files[0].name}${scan.totalFiles > 1 ? ` +${scan.totalFiles - 1}` : ''}`
          : 'Pasted Snippet';

      const newSession: SessionItem = {
        id,
        title,
        createdAt: result.generatedAt,
        scan,
        selectedAction: optionId,
        result,
      };

      setSessions((prev) => {
        const exists = prev.some((s) => s.id === id);
        if (exists) {
          return prev.map((s) => (s.id === id ? newSession : s));
        }
        return [newSession, ...prev];
      });
      setActiveSessionId(id);
      setChatMessages([]);
    } finally {
      setIsAnalyzing(false);
    }
  }

  function handleToggleTheme() {
    setTheme((prev) => toggleThemeMode(prev));
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res =
      authMode === 'signup'
        ? await signUpUser(authEmail, authPassword, authName)
        : await signInUser(authEmail, authPassword);

    if (!res.ok) {
      setAuthError(res.error);
      return;
    }

    setUser(res.user);
    setSessions(loadUserSessions(res.user.id));
    setActiveSessionId(null);
    setAuthModalOpen(false);
    setAuthEmail('');
    setAuthPassword('');
    setAuthName('');
  }

  function handleContinueGuest() {
    const guest = continueAsGuest();
    setUser(guest);
    setSessions(loadUserSessions(guest.id));
    setActiveSessionId(null);
    setAuthModalOpen(false);
    setAuthError(null);
  }

  function handleSignOut() {
    signOutUser();
    const guest = continueAsGuest();
    setUser(guest);
    setSessions(loadUserSessions(guest.id));
    setActiveSessionId(null);
  }

  function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !displayedScan || !displayedResult) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: chatInput.trim(),
    };
    const reply = answerFollowUpQuestion(chatInput, displayedScan, displayedResult);
    setChatMessages((prev) => [...prev, userMsg, reply]);
    setChatInput('');
  }

  return (
    <div className="app-shell">
      <aside
        className={`sidebar ${sidebarOpen ? '' : 'collapsed'}`}
        aria-label="Session history"
      >
        <div className="sidebar-header">
          <button
            type="button"
            className="new-session-btn"
            onClick={handleNewSession}
            aria-label="Start a new session"
          >
            + New Session
          </button>
        </div>
        <nav className="history-list" aria-label="Saved sessions">
          {sessions.length === 0 ? (
            <p className="history-empty">No saved sessions yet.</p>
          ) : (
            sessions.map((session) => (
              <button
                key={session.id}
                type="button"
                className={`history-item ${session.id === activeSessionId ? 'active' : ''}`}
                onClick={() => setActiveSessionId(session.id)}
              >
                <span className="history-title">{session.title}</span>
                <span className="history-meta">
                  {session.result?.actionTitle ?? 'Scanned'} · {session.createdAt}
                </span>
              </button>
            ))
          )}
        </nav>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="sidebar-toggle"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-expanded={sidebarOpen}
              aria-label="Toggle session history sidebar"
            >
              {sidebarOpen ? 'Hide History' : 'Show History'}
            </button>
            <div className="brand">
              <span>DevMate</span>
            </div>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="sidebar-toggle"
              onClick={handleToggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
            </button>
            {user.isGuest ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
              >
                Sign In / Sign Up
              </button>
            ) : (
              <>
                <span className="pill" aria-label="Signed in user">
                  {user.name}
                </span>
                <button type="button" className="sidebar-toggle" onClick={handleSignOut}>
                  Sign Out
                </button>
              </>
            )}
          </div>
        </header>

        <main className="output-stream" aria-live="polite">
          <div className="stream-container">
            {!displayedScan && (
              <section
                className={`upload-card ${isDragging ? 'dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                aria-label="Upload project folder, files, or paste snippet"
              >
                <h1 className="upload-title">Upload code, logs, diffs, or a project folder</h1>
                <p className="upload-subtitle">
                  DevMate inspects your files first, then lets you choose one of 4 focused developer tools.
                </p>

                <div className="upload-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Select Files
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => folderInputRef.current?.click()}
                  >
                    Select Folder
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => void handleFiles(e.target.files)}
                  aria-label="Select files"
                />
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  hidden
                  {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                  onChange={(e) => void handleFiles(e.target.files)}
                  aria-label="Select project folder"
                />

                <textarea
                  className="paste-box"
                  placeholder="Or paste a raw stack trace, diff, git branch list, or commit log here..."
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  aria-label="Paste logs, code, or git history"
                />
                <div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handlePasteAnalyze}
                    disabled={!pasteText.trim()}
                  >
                    Scan Pasted Input
                  </button>
                </div>
              </section>
            )}

            {displayedScan && (
              <>
                <div className="chat-bubble user-bubble" aria-label="Uploaded input">
                  <strong>Uploaded:</strong> {displayedScan.totalFiles} file(s) ({displayedScan.totalLines} lines)
                  {displayedScan.skippedFiles > 0 ? ` · ${displayedScan.skippedFiles} skipped` : ''}
                  <div className="scan-pills" style={{ marginTop: '8px' }}>
                    {displayedScan.detectedKinds.map((kind) => (
                      <span key={kind} className="pill">
                        {kind}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="chat-bubble assistant-bubble" aria-label="Choose an analysis option">
                  <p className="chat-prompt">Choose what you want me to do with these files:</p>
                  <div className="target-filter-row">
                    <input
                      type="text"
                      className="target-filter-input"
                      placeholder="Optional: folder or file path to explain (e.g. src/utils or api/)"
                      value={targetPath}
                      onChange={(e) => setTargetPath(e.target.value)}
                      aria-label="Target folder or file path for Option 1"
                    />
                  </div>
                  <div className="options-grid">
                    {ACTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`option-card ${displayedAction === opt.id ? 'selected' : ''}`}
                        onClick={() => void handleSelectOption(opt.id)}
                        disabled={isAnalyzing}
                      >
                        <span className="option-number">{opt.number}</span>
                        <span className="option-title">{opt.title}</span>
                        <span className="option-subtitle">{opt.subtitle}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {isAnalyzing && (
              <div className="chat-bubble assistant-bubble" role="status">
                Analyzing uploaded context...
              </div>
            )}

            {displayedResult && !isAnalyzing && (
              <>
                <section className="result-card chat-bubble assistant-bubble" aria-label="Analysis output">
                  <div className="result-header">
                    <h2 className="result-title">{displayedResult.actionTitle}</h2>
                    <div className="scan-pills">
                      <span className="pill">
                        {displayedResult.mode === 'gemini' ? 'Gemini AI' : 'Local Mode'}
                      </span>
                      <span className="pill">{displayedResult.generatedAt}</span>
                    </div>
                  </div>
                  {displayedResult.notice && (
                    <p className="history-meta" role="note" style={{ margin: 0 }}>
                      {displayedResult.notice}
                    </p>
                  )}
                  <p className="result-summary">{displayedResult.summary}</p>
                  {displayedResult.sections.map((sec) => (
                    <div key={sec.heading} className="result-section">
                      <h3>{sec.heading}</h3>
                      <p>{sec.body}</p>
                      {sec.code && (
                        <pre className="code-block">
                          <code>{sec.code}</code>
                        </pre>
                      )}
                    </div>
                  ))}
                </section>

                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`chat-bubble ${msg.role === 'user' ? 'user-bubble' : 'assistant-bubble'}`}
                  >
                    <p style={{ margin: 0, lineHeight: 1.5 }}>{msg.text}</p>
                    {msg.handoffUrl && (
                      <a
                        href={msg.handoffUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary handoff-link"
                      >
                        {msg.handoffLabel || 'Continue in AI →'}
                      </a>
                    )}
                  </div>
                ))}

                <form className="followup-form" onSubmit={handleSendChat} aria-label="Follow-up chat">
                  <input
                    type="text"
                    className="followup-input"
                    placeholder="Ask a quick question (or ask a deep question to open directly in Gemini)..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    aria-label="Follow-up question"
                  />
                  <button type="submit" className="btn-primary" disabled={!chatInput.trim()}>
                    Ask
                  </button>
                </form>
              </>
            )}
          </div>
        </main>
      </div>

      {authModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Account authentication">
          <div className="modal-card">
            <div className="modal-header">
              <h2>{authMode === 'signin' ? 'Sign In to DevMate' : 'Create DevMate Account'}</h2>
              <button
                type="button"
                className="sidebar-toggle"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close authentication modal"
              >
                Close
              </button>
            </div>

            <div className="modal-tabs">
              <button
                type="button"
                className={authMode === 'signin' ? 'btn-primary' : 'sidebar-toggle'}
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError(null);
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                className={authMode === 'signup' ? 'btn-primary' : 'sidebar-toggle'}
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError(null);
                }}
              >
                Sign Up
              </button>
            </div>

            <form onSubmit={(e) => void handleAuthSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {authMode === 'signup' && (
                <input
                  type="text"
                  className="modal-input"
                  placeholder="Display name"
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  aria-label="Display name"
                />
              )}
              <input
                type="email"
                className="modal-input"
                placeholder="Email address"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                required
                aria-label="Email address"
              />
              <input
                type="password"
                className="modal-input"
                placeholder="Password (min 6 characters)"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                required
                minLength={6}
                aria-label="Password"
              />
              {authError && <p className="auth-error" role="alert">{authError}</p>}
              <button type="submit" className="btn-primary">
                {authMode === 'signin' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <button type="button" className="sidebar-toggle" onClick={handleContinueGuest}>
              Continue as Guest
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
