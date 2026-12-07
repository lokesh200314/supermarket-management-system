import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../config/firebase';
import { AuthUser, StoreSettings } from '../types/supermarket';

const LOCAL_TOKEN_STORAGE_KEY = 'fresh_mart_auth_token';

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  errors?: { field: string; message: string }[];
}

interface AuthSessionPayload {
  token: string;
  user: AuthUser;
  store: StoreSettings;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: AuthUser | null;
  store: StoreSettings | null;
  loading: boolean;
  submitting: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function parseApiResponse<T>(response: Response): Promise<T> {
  const json = (await response.json().catch(() => ({
    success: false,
    message: 'Unexpected server response.',
  }))) as ApiEnvelope<T>;

  if (!response.ok || !json.success) {
    const detail = json.errors?.[0]?.message
      ? ` (${json.errors[0].field}: ${json.errors[0].message})`
      : '';
    throw new Error((json.message || 'Request failed.') + detail);
  }

  return json.data;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const current = auth.currentUser;
      const localToken = localStorage.getItem(LOCAL_TOKEN_STORAGE_KEY);
      const token = current ? await current.getIdToken() : localToken;

      if (!token) {
        throw new Error('Please sign in to continue.');
      }

      const response = await fetch(`/api/v1${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(init?.headers || {}),
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401 && !current && localToken) {
        localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
      }

      return parseApiResponse<T>(response);
    },
    []
  );

  const loadProfile = useCallback(
    async (quietOnAuthFailure = false) => {
      try {
        const data = await apiFetch<{ user: AuthUser; store: StoreSettings }>(
          '/auth/me'
        );
        setUser(data.user);
        setStore(data.store);
        setAuthError(null);
      } catch (error) {
        if (!quietOnAuthFailure) {
          const msg =
            error instanceof Error
              ? error.message
              : 'Unable to load staff profile.';
          setAuthError(msg);
        }
        setUser(null);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
        setLoading(true);
        await loadProfile();
        setLoading(false);
      } else if (localStorage.getItem(LOCAL_TOKEN_STORAGE_KEY)) {
        setLoading(true);
        await loadProfile(true);
        setLoading(false);
      } else {
        setUser(null);
        setStore(null);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [loadProfile]);

  const authenticateLocal = useCallback(
    async (endpoint: '/auth/login', body: object) => {
      setAuthError(null);
      setSubmitting(true);
      try {
        const response = await fetch(`/api/v1${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await parseApiResponse<AuthSessionPayload>(response);

        if (auth.currentUser) {
          await firebaseSignOut(auth);
        }
        localStorage.setItem(LOCAL_TOKEN_STORAGE_KEY, data.token);
        setUser(data.user);
        setStore(data.store);
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'Authentication failed. Please try again.';
        setAuthError(msg);
      } finally {
        setSubmitting(false);
      }
    },
    []
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      await authenticateLocal('/auth/login', { email, password });
    },
    [authenticateLocal]
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message.replace('Firebase: ', '')
          : 'Google sign-in failed. Please try again.';
      setAuthError(msg);
    } finally {
      setSubmitting(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
    setUser(null);
    setStore(null);
    setAuthError(null);
  }, []);

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      return user.permissions.includes(permission);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        store,
        loading,
        submitting,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithEmail,
        signOut,
        refreshProfile: () => loadProfile(false),
        hasPermission,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
