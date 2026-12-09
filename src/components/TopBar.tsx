import { AuthUser } from '../utils/auth';
import { ThemeMode } from '../utils/theme';

interface TopBarProps {
  sidebarOpen: boolean;
  theme: ThemeMode;
  user: AuthUser;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
}

/**
 * Top navigation header with sidebar toggle, theme switch, and authentication controls.
 */
export function TopBar({
  sidebarOpen,
  theme,
  user,
  onToggleSidebar,
  onToggleTheme,
  onOpenAuthModal,
  onSignOut,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="sidebar-toggle"
          onClick={onToggleSidebar}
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
          onClick={onToggleTheme}
          aria-pressed={theme === 'dark'}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        >
          {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
        </button>
        {user.isGuest ? (
          <button type="button" className="btn-primary" onClick={onOpenAuthModal}>
            Sign In / Sign Up
          </button>
        ) : (
          <>
            <span className="pill" aria-label={`Signed in as ${user.name}`}>
              {user.name}
            </span>
            <button type="button" className="sidebar-toggle" onClick={onSignOut}>
              Sign Out
            </button>
          </>
        )}
      </div>
    </header>
  );
}
