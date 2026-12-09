import { useCallback, useState } from 'react';
import {
  AuthUser,
  continueAsGuest,
  getCurrentUser,
  signInUser,
  signOutUser,
  signUpUser,
} from '../utils/auth';

/**
 * Custom hook managing active user authentication state (Sign Up, Sign In, Guest, Sign Out).
 */
export function useAuth() {
  const [user, setUser] = useState<AuthUser>(() => getCurrentUser() ?? continueAsGuest());

  const submitAuth = useCallback(
    async (
      mode: 'signin' | 'signup',
      email: string,
      password: string,
      name: string
    ): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> => {
      const res =
        mode === 'signup'
          ? await signUpUser(email, password, name)
          : await signInUser(email, password);

      if (!res.ok) return res;
      setUser(res.user);
      return res;
    },
    []
  );

  const switchToGuest = useCallback((): AuthUser => {
    const guest = continueAsGuest();
    setUser(guest);
    return guest;
  }, []);

  const signOut = useCallback((): AuthUser => {
    signOutUser();
    const guest = continueAsGuest();
    setUser(guest);
    return guest;
  }, []);

  return { user, submitAuth, switchToGuest, signOut };
}
