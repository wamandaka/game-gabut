import { createContext, useContext } from 'react';
import type { User } from 'firebase/auth';
import type { UserProfile } from '@/types/user';

export interface UseAuthResult {
  /** null = masih memuat, User = sudah masuk. */
  user: User | null;
  profile: UserProfile | null;
  /**
   * Nama tampilan yang siap pakai. Selalu terisi bila `user` ada,
   * walau dokumen profil di Firestore gagal dimuat.
   */
  displayName: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  /** Peringatan non-fatal (mis. profil Firestore tidak tersedia). */
  profileWarning: string | null;
  signInAnonymously: (displayName: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  upgradeToGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<void>;
  clearError: () => void;
}

/**
 * Konteks autentikasi tunggal untuk seluruh aplikasi.
 *
 * Penting: `useAuth` dipakai di banyak komponen. Tanpa konteks, tiap pemanggilan
 * membuat listener `onAuthStateChanged` + pembacaan Firestore profilnya sendiri,
 * sehingga halaman bisa melihat `user = null` sementara halaman lain sudah login.
 */
export const AuthContext = createContext<UseAuthResult | null>(null);

/** Membaca state autentikasi tunggal dari konteks. */
export function useAuth(): UseAuthResult {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth harus dipakai di dalam <AuthProvider>.');
  }
  return context;
}
