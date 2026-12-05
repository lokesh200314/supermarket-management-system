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
import { AuthUser, StoreSettings } from '../../shared/types/supermarket';

interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  errors?: { field: string; message: string }[];
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: AuthUser | null;
  store: StoreSettings | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const current = auth.currentUser;
      if (!current) {
        throw new Error('Please sign in to continue.');
      }
      // Keep ID token strictly in memory via Firebase SDK
      const idToken = await current.getIdToken();
      const response = await fetch(`/api/v1${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(init?.headers || {}),
          Authorization: `Bearer ${idToken}`,
        },
      });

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
    },
    []
  );

  const loadProfile = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: AuthUser; store: StoreSettings }>(
        '/auth/me'
      );
      setUser(data.user);
      setStore(data.store);
      setAuthError(null);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to load staff profile.';
      setAuthError(msg);
      setUser(null);
    }
  }, [apiFetch]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        setLoading(true);
        await loadProfile();
        setLoading(false);
      } else {
        setUser(null);
        setStore(null);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [loadProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message.replace('Firebase: ', '')
          : 'Google sign-in failed. Please try again.';
      setAuthError(msg);
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setStore(null);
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
        authError,
        signInWithGoogle,
        signOut,
        refreshProfile: loadProfile,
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
