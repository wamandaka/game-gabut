export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string | null;
  isAnonymous: boolean;
  /** Total permainan yang selesai dimainkan. */
  gamesPlayed: number;
  wins: number;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface UpdateProfileInput {
  displayName?: string;
  photoURL?: string | null;
}

/** State murni untuk reducer profil (diuji unit test). */
export interface ProfileState {
  profile: UserProfile | null;
  saving: boolean;
  error: string | null;
}

export type ProfileAction =
  | { type: 'loaded'; profile: UserProfile }
  | { type: 'update'; patch: Partial<Pick<UserProfile, 'displayName' | 'photoURL'>> }
  | { type: 'saved'; patch: Partial<Pick<UserProfile, 'displayName' | 'photoURL'>>; at: string }
  | { type: 'error'; message: string }
  | { type: 'reset' };

export function createInitialProfile(uid: string, displayName: string, now: string): UserProfile {
  return {
    uid,
    displayName,
    photoURL: null,
    isAnonymous: true,
    gamesPlayed: 0,
    wins: 0,
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
}

/**
 * Meresolusi nama tampilan yang siap dipakai.
 *
 * Rantai fallback: profil Firestore -> nama dari Firebase Auth -> nama bawaan.
 * Tujuannya agar aksi (buat/gabung ruangan) tidak pernah terblokir hanya karena
 * dokumen profil di Firestore gagal dimuat.
 */
export function resolveDisplayName(
  profile: UserProfile | null,
  authDisplayName: string | null | undefined,
  fallback = 'Tamu',
): string {
  const fromProfile = profile?.displayName?.trim();
  if (fromProfile) return fromProfile;

  const fromAuth = authDisplayName?.trim();
  if (fromAuth) return fromAuth;

  return fallback;
}

export function profileReducer(state: ProfileState, action: ProfileAction): ProfileState {
  switch (action.type) {
    case 'loaded':
      return { profile: action.profile, saving: false, error: null };
    case 'update':
      if (!state.profile) return state;
      return {
        profile: { ...state.profile, ...action.patch },
        saving: true,
        error: null,
      };
    case 'saved':
      if (!state.profile) return state;
      return {
        profile: {
          ...state.profile,
          ...action.patch,
          updatedAt: action.at,
          version: state.profile.version + 1,
        },
        saving: false,
        error: null,
      };
    case 'error':
      return { ...state, saving: false, error: action.message };
    case 'reset':
      return { profile: null, saving: false, error: null };
  }
}
