import {
  GoogleAuthProvider,
  getRedirectResult,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDb, getFirebaseAuth } from '@/lib/firebase';
import { shouldFallbackToRedirect } from '@/services/firebaseErrors';
import { createInitialProfile, type UserProfile } from '@/types/user';

const googleProvider = new GoogleAuthProvider();

export function watchAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(getFirebaseAuth(), callback);
}

/** Masuk anonim; menjadi default untuk pengguna baru. */
const MAX_NAME_LENGTH = 24;

/**
 * Memvalidasi nama tampilan dan mengembalikan versi yang sudah dirapikan.
 * Dipakai bersama oleh login tamu dan pengubahan nama.
 */
export function validateDisplayName(displayName: string): string {
  const trimmed = displayName.trim();
  if (trimmed.length === 0) throw new Error('Nama tampilan tidak boleh kosong.');
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new Error(`Nama tampilan maksimal ${MAX_NAME_LENGTH} karakter.`);
  }
  return trimmed;
}

/**
 * Masuk sebagai tamu dengan nama tampilan pilihan.
 *
 * Nama langsung dipasang di Firebase Auth dan dokumen `users/{uid}`, sehingga
 * langsung terlihat di lobi dan meja permainan tanpa perlu mengubahnya lagi.
 */
export async function signInAnonymous(displayName: string): Promise<User> {
  const name = validateDisplayName(displayName);
  const credential = await signInAnonymously(getFirebaseAuth());
  await updateProfile(credential.user, { displayName: name });
  await ensureUserProfile(credential.user, name);
  return credential.user;
}

/**
 * Masuk dengan akun Google.
 *
 * Mencoba pop-up lebih dulu. Bila pop-up diblokir/ditutup browser, otomatis
 * beralih ke alur redirect agar pengguna tetap bisa masuk. Pada alur redirect
 * fungsi ini mengembalikan `null` karena halaman akan dimuat ulang — hasilnya
 * dipulihkan oleh `completeRedirectSignIn()`.
 */
export async function signInWithGoogle(): Promise<User | null> {
  const firebaseAuth = getFirebaseAuth();

  try {
    const credential = await signInWithPopup(firebaseAuth, googleProvider);
    const fallbackName = credential.user.displayName ?? 'Pemain Google';
    await ensureUserProfile(credential.user, fallbackName);
    return credential.user;
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';

    if (shouldFallbackToRedirect(code)) {
      // Pop-up tidak bisa dipakai di kondisi ini — alihkan ke redirect.
      await signInWithRedirect(firebaseAuth, googleProvider);
      return null;
    }

    throw error;
  }
}

/**
 * Menyelesaikan alur `signInWithRedirect` setelah halaman dimuat ulang.
 * Mengembalikan `null` bila tidak ada alur redirect yang tertunda.
 */
export async function completeRedirectSignIn(): Promise<User | null> {
  const credential = await getRedirectResult(getFirebaseAuth());
  if (!credential) return null;

  const fallbackName = credential.user.displayName ?? 'Pemain Google';
  await ensureUserProfile(credential.user, fallbackName);
  return credential.user;
}

/**
 * Upgrade sesi anonim ke akun Google tanpa kehilangan progres.
 * Jika sesi sudah Google, kembalikan user apa adanya.
 */
export async function upgradeAnonymousToGoogle(): Promise<User | null> {
  const current = getFirebaseAuth().currentUser;
  if (!current) {
    return signInWithGoogle();
  }
  if (!current.isAnonymous) {
    return current;
  }
  try {
    const credential = await linkWithPopup(current, googleProvider);
    await ensureUserProfile(credential.user, credential.user.displayName ?? 'Pemain Google');
    return credential.user;
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    if (shouldFallbackToRedirect(code)) {
      // Tautan pop-up gagal — pakai alur redirect penuh.
      await signInWithRedirect(getFirebaseAuth(), googleProvider);
      return null;
    }
    throw error;
  }
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(getFirebaseAuth());
}

/** Mengubah displayName di Auth + dokumen users/{uid}. */
export async function changeDisplayName(user: User, displayName: string): Promise<void> {
  const trimmed = validateDisplayName(displayName);

  await updateProfile(user, { displayName: trimmed });
  await setDoc(
    doc(getDb(), 'users', user.uid),
    {
      displayName: trimmed,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export function toUserProfile(user: User, existing?: Partial<UserProfile>): UserProfile {
  const now = new Date().toISOString();
  const base = createInitialProfile(
    user.uid,
    user.displayName ?? existing?.displayName ?? 'Tamu',
    now,
  );
  return {
    ...base,
    photoURL: user.photoURL ?? existing?.photoURL ?? null,
    isAnonymous: user.isAnonymous,
    gamesPlayed: existing?.gamesPlayed ?? 0,
    wins: existing?.wins ?? 0,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    version: existing?.version ?? 1,
  };
}

/**
 * Memastikan dokumen users/{uid} ada.
 * Idempoten — aman dipanggil berulang saat observer auth memicu.
 */
export async function ensureUserProfile(user: User, fallbackName: string): Promise<UserProfile> {
  const ref = doc(getDb(), 'users', user.uid);
  const snapshot = await getDoc(ref);

  if (snapshot.exists()) {
    const data = snapshot.data() as Partial<UserProfile>;
    return toUserProfile(user, data);
  }

  const now = new Date().toISOString();
  const profile = createInitialProfile(
    user.uid,
    user.displayName ?? fallbackName,
    now,
  );
  const full: UserProfile = {
    ...profile,
    photoURL: user.photoURL,
    isAnonymous: user.isAnonymous,
    createdAt: now,
    updatedAt: now,
    version: 1,
  };

  await setDoc(ref, {
    ...full,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return full;
}

export async function loadUserProfile(uid: string): Promise<UserProfile | null> {
  const snapshot = await getDoc(doc(getDb(), 'users', uid));
  if (!snapshot.exists()) return null;
  return snapshot.data() as UserProfile;
}
