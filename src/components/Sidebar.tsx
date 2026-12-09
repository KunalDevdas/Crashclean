import { SessionItem } from '../types/devmate';

interface SidebarProps {
  isOpen: boolean;
  sessions: SessionItem[];
  activeSessionId: string | null;
  onNewSession: () => void;
  onSelectSession: (id: string) => void;
}

/**
 * Collapsible left sidebar showing only saved session history and the + New Session action.
 */
export function Sidebar({
  isOpen,
  sessions,
  activeSessionId,
  onNewSession,
  onSelectSession,
}: SidebarProps) {
  return (
    <aside
      className={`sidebar ${isOpen ? '' : 'collapsed'}`}
      aria-label="Session history"
      aria-hidden={!isOpen}
    >
      <div className="sidebar-header">
        <button
          type="button"
          className="new-session-btn"
          onClick={onNewSession}
          aria-label="Start a new session"
          tabIndex={isOpen ? 0 : -1}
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
              onClick={() => onSelectSession(session.id)}
              aria-current={session.id === activeSessionId ? 'page' : undefined}
              tabIndex={isOpen ? 0 : -1}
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
  );
}
