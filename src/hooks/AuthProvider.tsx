import { useCallback, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import {
  changeDisplayName,
  completeRedirectSignIn,
  ensureUserProfile,
  loadUserProfile,
  signInAnonymous,
  signInWithGoogle,
  signOut as signOutService,
  toUserProfile,
  upgradeAnonymousToGoogle,
  watchAuth,
} from '@/services/authService';
import {
  profileReducer,
  resolveDisplayName,
  type ProfileState,
} from '@/types/user';
import { describeFirebaseError } from '@/services/firebaseErrors';
import { AuthContext, type UseAuthResult } from '@/hooks/useAuth';

const initialProfileState: ProfileState = {
  profile: null,
  saving: false,
  error: null,
};

/**
 * Penyedia state autentikasi tunggal untuk seluruh aplikasi.
 *
 * Menangani sesi anonim default, upgrade ke Google, dan pemuatan profil
 * `users/{uid}`. Kegagalan memuat profil Firestore **tidak** memblokir
 * aplikasi: nama jatuh ke data Firebase Auth agar pemain tetap bisa bermain.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileWarning, setProfileWarning] = useState<string | null>(null);
  const [state, dispatch] = useReducer(profileReducer, initialProfileState);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    const handleUser = async (nextUser: User | null) => {
      if (cancelled) return;
      setUser(nextUser);

      if (!nextUser) {
        dispatch({ type: 'reset' });
        setProfileWarning(null);
        setLoading(false);
        return;
      }

      try {
        const profile = await ensureUserProfile(nextUser, nextUser.displayName ?? 'Tamu');
        if (cancelled) return;
        dispatch({ type: 'loaded', profile });
        setProfileWarning(null);
      } catch (error) {
        if (cancelled) return;
        dispatch({ type: 'loaded', profile: toUserProfile(nextUser, undefined) });
        setProfileWarning(profileErrorMessage(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    try {
      unsubscribe = watchAuth((nextUser) => {
        void handleUser(nextUser);
      });

      // Menyelesaikan alur signInWithRedirect bila ada (pop-up diblokir
      // sebelumnya, lalu aplikasi beralih ke redirect).
      void completeRedirectSignIn().catch((error: unknown) => {
        if (cancelled) return;
        dispatch({
          type: 'error',
          message: describeFirebaseError(error, 'Login Google').message,
        });
      });
    } catch (error) {
      dispatch({
        type: 'error',
        message: error instanceof Error ? error.message : 'Autentikasi tidak tersedia.',
      });
      setLoading(false);
    }

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const runAuthAction = useCallback(
    async (action: () => Promise<User | null>, fallbackName: string) => {
      dispatch({ type: 'reset' });
      try {
        const nextUser = await action();

        // `null` berarti aplikasi sedang dialihkan ke alur redirect (pop-up
        // diblokir). Halaman akan dimuat ulang, jadi tidak perlu melakukan apa pun.
        if (!nextUser) return;

        setUser(nextUser);
        try {
          const profile = await ensureUserProfile(nextUser, fallbackName);
          dispatch({ type: 'loaded', profile });
          setProfileWarning(null);
        } catch (error) {
          dispatch({ type: 'loaded', profile: toUserProfile(nextUser, undefined) });
          setProfileWarning(profileErrorMessage(error));
        }
      } catch (error) {
        dispatch({
          type: 'error',
          message: describeFirebaseError(error, 'Login').message,
        });
        throw error;
      }
    },
    [],
  );

  const signInAnonymously = useCallback(
    async (displayName: string) => {
      await runAuthAction(() => signInAnonymous(displayName), displayName.trim() || 'Tamu');
    },
    [runAuthAction],
  );

  const signInWithGoogleAction = useCallback(async () => {
    await runAuthAction(() => signInWithGoogle(), 'Pemain Google');
  }, [runAuthAction]);

  const upgradeToGoogle = useCallback(async () => {
    await runAuthAction(() => upgradeAnonymousToGoogle(), 'Pemain Google');
  }, [runAuthAction]);

  const signOut = useCallback(async () => {
    await signOutService();
    setUser(null);
    dispatch({ type: 'reset' });
    setProfileWarning(null);
  }, []);

  const updateDisplayName = useCallback(
    async (nextName: string) => {
      if (!user) throw new Error('Anda belum masuk.');
      const trimmed = nextName.trim();
      dispatch({ type: 'update', patch: { displayName: trimmed } });
      try {
        await changeDisplayName(user, trimmed);
        dispatch({ type: 'saved', patch: { displayName: trimmed }, at: new Date().toISOString() });
        const fresh = await loadUserProfile(user.uid);
        if (fresh) dispatch({ type: 'loaded', profile: fresh });
      } catch (error) {
        dispatch({
          type: 'error',
          message: error instanceof Error ? error.message : 'Gagal menyimpan nama.',
        });
        throw error;
      }
    },
    [user],
  );

  const clearError = useCallback(() => {
    dispatch({ type: 'error', message: '' });
  }, []);

  const displayName = useMemo(
    () =>
      user ? resolveDisplayName(state.profile, user.displayName ?? state.profile?.displayName ?? null) : null,
    [user, state.profile],
  );

  const value = useMemo<UseAuthResult>(
    () => ({
      user,
      profile: state.profile,
      displayName,
      loading,
      saving: state.saving,
      error: state.error,
      profileWarning,
      signInAnonymously,
      signInWithGoogle: signInWithGoogleAction,
      upgradeToGoogle,
      signOut,
      updateDisplayName,
      clearError,
    }),
    [
      user,
      state.profile,
      state.saving,
      state.error,
      displayName,
      loading,
      profileWarning,
      signInAnonymously,
      signInWithGoogleAction,
      upgradeToGoogle,
      signOut,
      updateDisplayName,
      clearError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function profileErrorMessage(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return `Profil tidak dapat dimuat dari Firestore (${detail}).`;
}
