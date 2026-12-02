import { describe, expect, it } from 'vitest';
import {
  createInitialProfile,
  profileReducer,
  resolveDisplayName,
  type ProfileAction,
  type ProfileState,
  type UserProfile,
} from './user';

const NOW = '2026-01-01T00:00:00.000Z';
const LATER = '2026-01-01T00:00:05.000Z';

function baseProfile(): UserProfile {
  return createInitialProfile('u1', 'Budi', NOW);
}

function loadedState(): ProfileState {
  return { profile: baseProfile(), saving: false, error: null };
}

function reduce(state: ProfileState, action: ProfileAction): ProfileState {
  return profileReducer(state, action);
}

describe('createInitialProfile', () => {
  it('membuat profil default dengan versi 1 dan timestamp yang sama', () => {
    const profile = baseProfile();
    expect(profile.uid).toBe('u1');
    expect(profile.displayName).toBe('Budi');
    expect(profile.isAnonymous).toBe(true);
    expect(profile.gamesPlayed).toBe(0);
    expect(profile.wins).toBe(0);
    expect(profile.version).toBe(1);
    expect(profile.createdAt).toBe(NOW);
    expect(profile.updatedAt).toBe(NOW);
    expect(profile.photoURL).toBeNull();
  });
});

describe('resolveDisplayName', () => {
  it('memakai nama dari profil bila tersedia', () => {
    expect(resolveDisplayName(baseProfile(), 'Nama Auth')).toBe('Budi');
  });

  it('jatuh ke nama Auth saat profil null (mis. Firestore gagal dimuat)', () => {
    expect(resolveDisplayName(null, 'Waman')).toBe('Waman');
  });

  it('jatuh ke nama Auth saat nama profil kosong/whitespace', () => {
    const blank = { ...baseProfile(), displayName: '   ' } as UserProfile;
    expect(resolveDisplayName(blank, 'Waman')).toBe('Waman');
  });

  it('jatuh ke nama bawaan bila keduanya kosong', () => {
    expect(resolveDisplayName(null, null)).toBe('Tamu');
    expect(resolveDisplayName(null, '')).toBe('Tamu');
    expect(resolveDisplayName(null, '   ')).toBe('Tamu');
  });

  it('menerima nama bawaan kustom', () => {
    expect(resolveDisplayName(null, undefined, 'Pemain Google')).toBe('Pemain Google');
  });

  it('menolak nama berisi whitespace saja pada profil', () => {
    const blank = { ...baseProfile(), displayName: '' } as UserProfile;
    expect(resolveDisplayName(blank, undefined, 'Anon')).toBe('Anon');
  });
});

describe('profileReducer — memuat profil', () => {
  it('loaded mengganti profil dan membersihkan error', () => {
    const dirty: ProfileState = { profile: null, saving: true, error: 'lama' };
    const next = reduce(dirty, { type: 'loaded', profile: baseProfile() });
    expect(next.profile?.uid).toBe('u1');
    expect(next.saving).toBe(false);
    expect(next.error).toBeNull();
  });

  it('loaded tidak memutasi state sebelumnya', () => {
    const before = { profile: null, saving: false, error: null } as ProfileState;
    const snapshot = structuredClone(before);
    reduce(before, { type: 'loaded', profile: baseProfile() });
    expect(before).toEqual(snapshot);
  });
});

describe('profileReducer — optimistik update nama', () => {
  it('update langsung mengubah displayName dan menandai sedang menyimpan', () => {
    const next = reduce(loadedState(), { type: 'update', patch: { displayName: 'Sari' } });
    expect(next.profile?.displayName).toBe('Sari');
    expect(next.saving).toBe(true);
    expect(next.error).toBeNull();
  });

  it('update dengan photoURL memperbarui foto', () => {
    const next = reduce(loadedState(), {
      type: 'update',
      patch: { photoURL: 'https://example.com/a.png' },
    });
    expect(next.profile?.photoURL).toBe('https://example.com/a.png');
    expect(next.saving).toBe(true);
  });

  it('update tanpa profil tidak mengubah apa pun', () => {
    const empty: ProfileState = { profile: null, saving: false, error: null };
    const next = reduce(empty, { type: 'update', patch: { displayName: 'X' } });
    expect(next).toEqual(empty);
  });
});

describe('profileReducer — konfirmasi penyimpanan', () => {
  it('saved menaikkan versi dan memperbarui updatedAt', () => {
    const optimistic = reduce(loadedState(), { type: 'update', patch: { displayName: 'Sari' } });
    const next = reduce(optimistic, {
      type: 'saved',
      patch: { displayName: 'Sari' },
      at: LATER,
    });

    expect(next.profile?.displayName).toBe('Sari');
    expect(next.profile?.version).toBe(2);
    expect(next.profile?.updatedAt).toBe(LATER);
    expect(next.saving).toBe(false);
    expect(next.error).toBeNull();
  });

  it('saved dapat dipanggil berulang untuk banyak perubahan', () => {
    let state = loadedState();
    state = reduce(state, { type: 'saved', patch: { displayName: 'A' }, at: LATER });
    state = reduce(state, { type: 'saved', patch: { displayName: 'B' }, at: LATER });
    expect(state.profile?.version).toBe(3);
    expect(state.profile?.displayName).toBe('B');
    // createdAt tidak ikut berubah.
    expect(state.profile?.createdAt).toBe(NOW);
  });

  it('saved tanpa profil tidak mengubah apa pun', () => {
    const empty: ProfileState = { profile: null, saving: false, error: null };
    const next = reduce(empty, { type: 'saved', patch: {}, at: LATER });
    expect(next).toEqual(empty);
  });
});

describe('profileReducer — error dan reset', () => {
  it('error menghentikan status saving dan menyimpan pesan', () => {
    const optimistic = reduce(loadedState(), { type: 'update', patch: { displayName: 'Sari' } });
    const next = reduce(optimistic, { type: 'error', message: 'Nama tidak valid' });
    expect(next.saving).toBe(false);
    expect(next.error).toBe('Nama tidak valid');
  });

  it('reset mengembalikan state awal', () => {
    const next = reduce(loadedState(), { type: 'reset' });
    expect(next).toEqual({ profile: null, saving: false, error: null });
  });

  it('setelah error, update berikutnya membersihkan error', () => {
    let state = reduce(loadedState(), { type: 'error', message: 'gagal' });
    state = reduce(state, { type: 'update', patch: { displayName: 'Baru' } });
    expect(state.error).toBeNull();
    expect(state.saving).toBe(true);
  });
});

describe('profileReducer — alur penuh', () => {
  it('menjalankan alur ubah nama dari muat sampai tersimpan', () => {
    let state: ProfileState = { profile: null, saving: false, error: null };
    state = reduce(state, { type: 'loaded', profile: baseProfile() });
    state = reduce(state, { type: 'update', patch: { displayName: 'Sari Dewi' } });
    expect(state.profile?.displayName).toBe('Sari Dewi');
    expect(state.saving).toBe(true);

    state = reduce(state, { type: 'saved', patch: { displayName: 'Sari Dewi' }, at: LATER });
    expect(state.saving).toBe(false);
    expect(state.profile?.version).toBe(2);
    expect(state.profile?.updatedAt).toBe(LATER);
    expect(state.profile?.createdAt).toBe(NOW);
  });

  it('reducer selalu mengembalikan objek baru untuk aksi yang berdampak', () => {
    const before = loadedState();
    expect(profileReducer(before, { type: 'update', patch: { displayName: 'X' } })).not.toBe(before);
    expect(
      profileReducer(before, { type: 'saved', patch: {}, at: LATER }),
    ).not.toBe(before);
    expect(profileReducer(before, { type: 'reset' })).not.toBe(before);
  });
});
