import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  clearToken,
  refreshSession,
  setSession,
  setSignedOutHandler,
  type Session,
  type User,
} from './client';

interface AuthState {
  /** False until the start-up refresh has finished. */
  ready: boolean;
  user: User | null;
  signIn: (session: Session) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** Holds the signed-in user. On start it calls /v1/auth/refresh once to restore the session from the cookie. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let active = true;
    setSignedOutHandler(() => setUser(null));
    void refreshSession().then((session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setReady(true);
    });
    return () => {
      active = false;
      setSignedOutHandler(null);
    };
  }, []);

  const signIn = useCallback((session: Session) => {
    setSession(session);
    setUser(session.user);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api('/v1/auth/logout', { method: 'POST', auth: true });
    } catch {
      // Sign out locally even if the server could not be reached.
    }
    clearToken();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ ready, user, signIn, signOut }),
    [ready, user, signIn, signOut],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
