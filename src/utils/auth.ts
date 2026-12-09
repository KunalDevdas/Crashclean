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

const ACCOUNTS_KEY = 'devmate-accounts';
const CURRENT_USER_KEY = 'devmate-current-user';
const SESSIONS_PREFIX = 'devmate-sessions-';

function getStore(storage?: Storage): Storage | undefined {
  return storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
}

export async function hashPassword(password: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`devmate-salt:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic non-plaintext fallback for restricted test environments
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
    return JSON.parse(raw) as StoredAccount[];
  } catch {
    return [];
  }
}

export function getCurrentUser(storage?: Storage): AuthUser | null {
  const store = getStore(storage);
  const raw = store?.getItem(CURRENT_USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export async function signUpUser(
  email: string,
  password: string,
  name?: string,
  storage?: Storage
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail.includes('@') || password.length < 6) {
    return {
      ok: false,
      error: 'Enter a valid email and a password of at least 6 characters.',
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
    name: (name?.trim() || cleanEmail.split('@')[0]),
    isGuest: false,
  };

  accounts.push({ ...user, passwordHash });
  store?.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  store?.setItem(CURRENT_USER_KEY, JSON.stringify(user));
  return { ok: true, user };
}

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
  store?.setItem(CURRENT_USER_KEY, JSON.stringify(user));
  return { ok: true, user };
}

export function continueAsGuest(storage?: Storage): AuthUser {
  const store = getStore(storage);
  const guest: AuthUser = {
    id: 'guest',
    email: 'guest@local',
    name: 'Guest',
    isGuest: true,
  };
  store?.setItem(CURRENT_USER_KEY, JSON.stringify(guest));
  return guest;
}

export function signOutUser(storage?: Storage): void {
  const store = getStore(storage);
  store?.removeItem(CURRENT_USER_KEY);
}

export function loadUserSessions(userId: string, storage?: Storage): SessionItem[] {
  const store = getStore(storage);
  const raw = store?.getItem(`${SESSIONS_PREFIX}${userId}`);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as SessionItem[];
  } catch {
    return [];
  }
}

export function saveUserSessions(
  userId: string,
  sessions: SessionItem[],
  storage?: Storage
): void {
  const store = getStore(storage);
  store?.setItem(`${SESSIONS_PREFIX}${userId}`, JSON.stringify(sessions));
}
