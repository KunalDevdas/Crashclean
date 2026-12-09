import React, { lazy, Suspense, useCallback, useState } from 'react';
import { ActionOptionId, ScanSummary, SessionItem } from './types/devmate';
import { parsePastedInput, parseUploadedFiles } from './utils/fileParser';
import { ACTION_OPTIONS, runAnalysis } from './utils/analyzers';
import { answerFollowUpAsync, ChatMessage } from './utils/chatAssistant';
import { useTheme } from './hooks/useTheme';
import { useAuth } from './hooks/useAuth';
import { useSessions } from './hooks/useSessions';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { UploadArea } from './components/UploadArea';
import { AnalysisOutput } from './components/AnalysisOutput';

const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);

/**
 * Root DevMate workspace implementing the Gemini-style sidebar + output stream flow.
 */
export function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { theme, toggleTheme } = useTheme();
  const { user, submitAuth, switchToGuest, signOut } = useAuth();
  const {
    sessions,
    activeSession,
    activeSessionId,
    setActiveSessionId,
    upsertSession,
    deleteSession,
    clearAllSessions,
    exportSession,
  } = useSessions(user.id);

  const [currentScan, setCurrentScan] = useState<ScanSummary | null>(null);
  const [selectedAction, setSelectedAction] = useState<ActionOptionId | null>(null);
  const [targetPath, setTargetPath] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const displayedScan = activeSession ? activeSession.scan : currentScan;
  const displayedAction = activeSession ? activeSession.selectedAction : selectedAction;
  const displayedResult = activeSession ? activeSession.result : null;

  const handleNewSession = useCallback(() => {
    setActiveSessionId(null);
    setCurrentScan(null);
    setSelectedAction(null);
    setTargetPath('');
    setPasteText('');
    setChatMessages([]);
    setChatInput('');
  }, [setActiveSessionId]);

  const handleFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      const scan = await parseUploadedFiles(fileList);
      setActiveSessionId(null);
      setCurrentScan(scan);
      setSelectedAction(null);
      setChatMessages([]);
    },
    [setActiveSessionId]
  );

  const handlePasteAnalyze = useCallback(() => {
    if (!pasteText.trim()) return;
    const scan = parsePastedInput(pasteText);
    setActiveSessionId(null);
    setCurrentScan(scan);
    setSelectedAction(null);
    setChatMessages([]);
  }, [pasteText, setActiveSessionId]);

  const handleSelectOption = useCallback(
    async (optionId: ActionOptionId) => {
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

        upsertSession(newSession);
        setChatMessages([]);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [activeSession, displayedScan, isAnalyzing, targetPath, upsertSession]
  );

  const handleAuthSubmit = useCallback(
    async (
      mode: 'signin' | 'signup',
      email: string,
      password: string,
      name: string
    ): Promise<string | null> => {
      const res = await submitAuth(mode, email, password, name);
      if (!res.ok) return res.error;
      setAuthModalOpen(false);
      return null;
    },
    [submitAuth]
  );

  const handleContinueGuest = useCallback(() => {
    switchToGuest();
    setAuthModalOpen(false);
  }, [switchToGuest]);

  const handleSignOut = useCallback(() => {
    signOut();
  }, [signOut]);

  const handleSendChat = useCallback(
    async (e: React.FormEvent) => {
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
    },
    [chatInput, displayedResult, displayedScan, isReplying]
  );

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
        onDeleteSession={deleteSession}
        onClearHistory={clearAllSessions}
      />

      <div className="main-area">
        <TopBar
          sidebarOpen={sidebarOpen}
          theme={theme}
          user={user}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
          onToggleTheme={toggleTheme}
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
                <AnalysisOutput
                  result={displayedResult}
                  isBusy={isAnalyzing}
                  onRerun={
                    displayedAction
                      ? () => void handleSelectOption(displayedAction)
                      : undefined
                  }
                  onExport={
                    activeSession ? () => exportSession(activeSession) : undefined
                  }
                />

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

      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            onSubmitAuth={handleAuthSubmit}
            onContinueGuest={handleContinueGuest}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
