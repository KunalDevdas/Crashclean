import { SessionItem } from '../types/devmate';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isGuest: boolean;
}

interface StoredAccount {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
}

interface VersionedSessionEnvelope {
  version: number;
  updatedAt: string;
  sessions: SessionItem[];
}

export const STORAGE_SCHEMA_VERSION = 1;
const ACCOUNTS_KEY = 'devmate-accounts';
const CURRENT_USER_KEY = 'devmate-current-user';
const SESSIONS_PREFIX = 'devmate-sessions-';
const MAX_STORED_SESSIONS = 20;
const MAX_STORED_FILE_PREVIEW_CHARS = 4000;

function getStore(storage?: Storage): Storage | undefined {
  try {
    return storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  } catch {
    return undefined;
  }
}

function safeSetItem(store: Storage | undefined, key: string, value: string): void {
  if (!store) return;
  try {
    store.setItem(key, value);
  } catch {
    // Ignore storage quota or private-browsing errors gracefully
  }
}

/**
 * Hashes a password with SHA-256 so plaintext credentials are never persisted.
 */
export async function hashPassword(password: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`devmate-salt:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    hash = (hash * 31 + password.charCodeAt(i)) >>> 0;
  }
  return `fb-${hash.toString(16)}`;
}

function readAccounts(store?: Storage): StoredAccount[] {
  const raw = store?.getItem(ACCOUNTS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAccount[]) : [];
  } catch {
    return [];
  }
}

/**
 * Returns the currently signed-in user (or Guest) from storage, or null if none.
 */
export function getCurrentUser(storage?: Storage): AuthUser | null {
  const store = getStore(storage);
  const raw = store?.getItem(CURRENT_USER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (!parsed.id || !parsed.email || !parsed.name) return null;
    return parsed as AuthUser;
  } catch {
    return null;
  }
}

/**
 * Registers a new local user account with email format and minimum password validation.
 */
export async function signUpUser(
  email: string,
  password: string,
  name?: string,
  storage?: Storage
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || password.length < 6) {
    return {
      ok: false,
      error: 'Enter a valid email address and a password of at least 6 characters.',
    };
  }

  const store = getStore(storage);
  const accounts = readAccounts(store);
  if (accounts.some((a) => a.email === cleanEmail)) {
    return { ok: false, error: 'An account with this email already exists.' };
  }

  const passwordHash = await hashPassword(password);
  const user: AuthUser = {
    id: `user-${cleanEmail.replace(/[^a-z0-9]/g, '_')}`,
    email: cleanEmail,
    name: name?.trim() || cleanEmail.split('@')[0],
    isGuest: false,
  };

  accounts.push({ ...user, passwordHash });
  safeSetItem(store, ACCOUNTS_KEY, JSON.stringify(accounts));
  safeSetItem(store, CURRENT_USER_KEY, JSON.stringify(user));
  return { ok: true, user };
}

/**
 * Signs in an existing user after verifying the salted password hash.
 */
export async function signInUser(
  email: string,
  password: string,
  storage?: Storage
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const store = getStore(storage);
  const accounts = readAccounts(store);
  const account = accounts.find((a) => a.email === cleanEmail);

  if (!account) {
    return { ok: false, error: 'No account found for that email.' };
  }

  const passwordHash = await hashPassword(password);
  if (account.passwordHash !== passwordHash) {
    return { ok: false, error: 'Incorrect password.' };
  }

  const user: AuthUser = {
    id: account.id,
    email: account.email,
    name: account.name,
    isGuest: false,
  };
  safeSetItem(store, CURRENT_USER_KEY, JSON.stringify(user));
  return { ok: true, user };
}

/**
 * Activates a guest session so users can test immediately without friction.
 */
export function continueAsGuest(storage?: Storage): AuthUser {
  const store = getStore(storage);
  const guest: AuthUser = {
    id: 'guest',
    email: 'guest@local',
    name: 'Guest',
    isGuest: true,
  };
  safeSetItem(store, CURRENT_USER_KEY, JSON.stringify(guest));
  return guest;
}

/**
 * Clears the current active user from storage.
 */
export function signOutUser(storage?: Storage): void {
  const store = getStore(storage);
  try {
    store?.removeItem(CURRENT_USER_KEY);
  } catch {
    // Ignore storage removal errors gracefully
  }
}

/**
 * Compacts session payloads before persisting so storage remains fast and bounded.
 */
export function compactSessionsForStorage(sessions: SessionItem[]): SessionItem[] {
  return sessions.slice(0, MAX_STORED_SESSIONS).map((s) => ({
    ...s,
    scan: {
      ...s.scan,
      files: s.scan.files.slice(0, 15).map((f) => ({
        ...f,
        content: f.content.slice(0, MAX_STORED_FILE_PREVIEW_CHARS),
      })),
    },
  }));
}

function isValidSessionItem(value: unknown): value is SessionItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<SessionItem>;
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    Boolean(item.scan) &&
    Array.isArray(item.scan?.files)
  );
}

/**
 * Loads schema-versioned session history scoped to a specific user ID, migrating legacy formats safely.
 */
export function loadUserSessions(userId: string, storage?: Storage): SessionItem[] {
  const store = getStore(storage);
  const raw = store?.getItem(`${SESSIONS_PREFIX}${userId}`);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(isValidSessionItem);
    }
    if (parsed && typeof parsed === 'object') {
      const envelope = parsed as Partial<VersionedSessionEnvelope>;
      if (envelope.version === STORAGE_SCHEMA_VERSION && Array.isArray(envelope.sessions)) {
        return envelope.sessions.filter(isValidSessionItem);
      }
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Saves schema-versioned, bounded session history scoped to a specific user ID.
 */
export function saveUserSessions(
  userId: string,
  sessions: SessionItem[],
  storage?: Storage
): void {
  const store = getStore(storage);
  const envelope: VersionedSessionEnvelope = {
    version: STORAGE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    sessions: compactSessionsForStorage(sessions),
  };
  safeSetItem(store, `${SESSIONS_PREFIX}${userId}`, JSON.stringify(envelope));
}

/**
 * Removes all saved session history for a given user ID.
 */
export function clearUserSessions(userId: string, storage?: Storage): void {
  const store = getStore(storage);
  try {
    store?.removeItem(`${SESSIONS_PREFIX}${userId}`);
  } catch {
    // Ignore storage removal errors gracefully
  }
}

/**
 * Formats a session and its analysis result as a clean Markdown report for download/export.
 */
export function formatSessionAsMarkdown(session: SessionItem): string {
  const lines: string[] = [
    `# DevMate Report: ${session.title}`,
    `- **Created:** ${session.createdAt}`,
    `- **Files Scanned:** ${session.scan.totalFiles} (${session.scan.totalLines} lines)`,
  ];

  if (session.result) {
    lines.push(
      `- **Tool:** ${session.result.actionTitle}`,
      `- **Mode:** ${session.result.mode === 'gemini' ? 'Gemini AI' : 'Local Mode'}`,
      '',
      `## Summary`,
      session.result.summary
    );
    for (const sec of session.result.sections) {
      lines.push('', `### ${sec.heading}`, sec.body);
      if (sec.code) {
        lines.push('', '```' + (sec.codeLang || ''), sec.code, '```');
      }
    }
  }

  return lines.join('\n');
}
