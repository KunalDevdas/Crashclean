import React, { useEffect, useState } from 'react';
import { ActionOptionId, ScanSummary, SessionItem } from './types/devmate';
import { parsePastedInput, parseUploadedFiles } from './utils/fileParser';
import { ACTION_OPTIONS, runAnalysis } from './utils/analyzers';
import { answerFollowUpAsync, ChatMessage } from './utils/chatAssistant';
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
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { UploadArea } from './components/UploadArea';
import { AnalysisOutput } from './components/AnalysisOutput';
import { AuthModal } from './components/AuthModal';

/**
 * Root DevMate workspace implementing the Gemini-style sidebar + output stream flow.
 */
export function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [user, setUser] = useState<AuthUser>(() => getCurrentUser() ?? continueAsGuest());
  const [sessions, setSessions] = useState<SessionItem[]>(() =>
    loadUserSessions(user.id)
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [currentScan, setCurrentScan] = useState<ScanSummary | null>(null);
  const [selectedAction, setSelectedAction] = useState<ActionOptionId | null>(null);
  const [targetPath, setTargetPath] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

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
    setChatMessages([]);
  }

  function handlePasteAnalyze() {
    if (!pasteText.trim()) return;
    const scan = parsePastedInput(pasteText);
    setActiveSessionId(null);
    setCurrentScan(scan);
    setSelectedAction(null);
    setChatMessages([]);
  }

  async function handleSelectOption(optionId: ActionOptionId) {
    const scan = displayedScan;
    if (!scan || isAnalyzing) return;

    setIsAnalyzing(true);
    setSelectedAction(optionId);
    try {
      const result = await runAnalysis(optionId, scan, targetPath);
      const id = activeSession ? activeSession.id : `session-${Date.now()}`;
      const title = scan.files[0]?.name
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
        return exists ? prev.map((s) => (s.id === id ? newSession : s)) : [newSession, ...prev];
      });
      setActiveSessionId(id);
      setChatMessages([]);
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleAuthSubmit(
    mode: 'signin' | 'signup',
    email: string,
    password: string,
    name: string
  ): Promise<string | null> {
    const res =
      mode === 'signup'
        ? await signUpUser(email, password, name)
        : await signInUser(email, password);

    if (!res.ok) return res.error;

    setUser(res.user);
    setSessions(loadUserSessions(res.user.id));
    setActiveSessionId(null);
    setAuthModalOpen(false);
    return null;
  }

  function handleContinueGuest() {
    const guest = continueAsGuest();
    setUser(guest);
    setSessions(loadUserSessions(guest.id));
    setActiveSessionId(null);
    setAuthModalOpen(false);
  }

  function handleSignOut() {
    signOutUser();
    const guest = continueAsGuest();
    setUser(guest);
    setSessions(loadUserSessions(guest.id));
    setActiveSessionId(null);
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const question = chatInput.trim();
    if (!question || !displayedScan || !displayedResult || isReplying) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: question,
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setIsReplying(true);
    try {
      const reply = await answerFollowUpAsync(question, displayedScan, displayedResult);
      setChatMessages((prev) => [...prev, reply]);
    } finally {
      setIsReplying(false);
    }
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <Sidebar
        isOpen={sidebarOpen}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onNewSession={handleNewSession}
        onSelectSession={setActiveSessionId}
      />

      <div className="main-area">
        <TopBar
          sidebarOpen={sidebarOpen}
          theme={theme}
          user={user}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          onToggleTheme={() => setTheme((prev) => toggleThemeMode(prev))}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onSignOut={handleSignOut}
        />

        <main id="main-content" className="output-stream" aria-live="polite">
          <div className="stream-container">
            {!displayedScan && (
              <UploadArea
                pasteText={pasteText}
                onPasteChange={setPasteText}
                onFilesSelected={(files) => void handleFiles(files)}
                onPasteSubmit={handlePasteAnalyze}
              />
            )}

            {displayedScan && (
              <>
                <div className="chat-bubble user-bubble" aria-label="Uploaded input">
                  <strong>Uploaded:</strong> {displayedScan.totalFiles} file(s) (
                  {displayedScan.totalLines} lines)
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
                    <label htmlFor="target-folder-input" className="sr-only">
                      Optional folder or file path for Option 1
                    </label>
                    <input
                      id="target-folder-input"
                      type="text"
                      className="target-filter-input"
                      placeholder="Optional: folder or file path to explain (e.g. src/utils or api/)"
                      value={targetPath}
                      onChange={(e) => setTargetPath(e.target.value)}
                    />
                  </div>
                  <div className="options-grid">
                    {ACTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`option-card ${displayedAction === opt.id ? 'selected' : ''}`}
                        aria-pressed={displayedAction === opt.id}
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
                <AnalysisOutput result={displayedResult} />

                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`chat-bubble ${msg.role === 'user' ? 'user-bubble' : 'assistant-bubble'}`}
                  >
                    <p style={{ margin: 0, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{msg.text}</p>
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

                <form
                  className="followup-form"
                  onSubmit={(e) => void handleSendChat(e)}
                  aria-label="Follow-up chat"
                >
                  <label htmlFor="followup-question" className="sr-only">
                    Ask a follow-up question
                  </label>
                  <input
                    id="followup-question"
                    type="text"
                    className="followup-input"
                    placeholder="Ask a quick question (or ask a deep question to open directly in Gemini)..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    disabled={isReplying}
                  />
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={!chatInput.trim() || isReplying}
                  >
                    {isReplying ? 'Thinking...' : 'Ask'}
                  </button>
                </form>
              </>
            )}
          </div>
        </main>
      </div>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSubmitAuth={handleAuthSubmit}
        onContinueGuest={handleContinueGuest}
      />
    </div>
  );
}

export default App;
