import { beforeEach, describe, expect, it, vi } from 'vitest';

const ENV = {
  VITE_FIREBASE_API_KEY: 'test-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'test.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'test-project',
  VITE_FIREBASE_STORAGE_BUCKET: 'test.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789',
  VITE_FIREBASE_APP_ID: '1:123456789:web:abc',
};

function stubEnv() {
  for (const [key, value] of Object.entries(ENV)) {
    vi.stubEnv(key, value);
  }
}

beforeEach(() => {
  // Modul memiliki cache instance internal; muat ulang registry agar tiap tes
  // mendapatkan instance `firebase/*` yang sama dengan yang dipakai `./firebase`.
  vi.resetModules();
  vi.unstubAllEnvs();
});

/**
 * Regresi untuk bug: "Expected type 'Firestore', but it was: a custom bound
 * Firestore object."
 *
 * SDK Firebase memvalidasi argumennya dengan `instanceof` (fungsi `cast()` pada
 * @firebase/firestore). Nilai yang dikembalikan modul ini HARUS berupa instance
 * asli; membungkusnya dengan Proxy akan gagal pada pemanggilan Firestore pertama.
 */
describe('src/lib/firebase — instance asli untuk SDK', () => {
  it('mengekspor getter fungsi, bukan objek yang dibungkus Proxy', async () => {
    stubEnv();
    const mod = await import('./firebase');

    expect(typeof mod.getDb).toBe('function');
    expect(typeof mod.getFirebaseAuth).toBe('function');
    expect(typeof mod.getFns).toBe('function');

    // Ekspor objek (`db`, `auth`, `functions`) sengaja tidak ada lagi.
    expect('db' in mod).toBe(false);
    expect('auth' in mod).toBe(false);
    expect('functions' in mod).toBe(false);
  });

  it('getDb() diterima oleh fungsi SDK Firestore (doc/collection)', async () => {
    stubEnv();
    const { getDb } = await import('./firebase');
    const { collection, doc } = await import('firebase/firestore');

    // doc() dan collection() memanggil cast(); Proxy akan melempar
    // "Expected type 'Firestore', but it was: ...".
    expect(() => doc(getDb(), 'users', 'probe')).not.toThrow();
    expect(() => collection(getDb(), 'rooms')).not.toThrow();
  });

  it('getDb() mengembalikan instance Firestore asli, bukan pembungkus', async () => {
    stubEnv();
    const { getDb, getFirebaseApp } = await import('./firebase');
    const { getFirestore } = await import('firebase/firestore');

    const instance = getDb();
    const reference = getFirestore(getFirebaseApp());

    // Identitas objek yang sama = tidak ada lapisan Proxy di antaranya.
    expect(instance).toBe(reference);
    expect(Object.getPrototypeOf(instance)).toBe(Object.getPrototypeOf(reference));
  });

  it('getFirebaseAuth() dan getFns() juga instance asli', async () => {
    stubEnv();
    const { getFirebaseAuth, getFns, getFirebaseApp } = await import('./firebase');
    const { getAuth } = await import('firebase/auth');
    const { getFunctions } = await import('firebase/functions');

    expect(getFirebaseAuth()).toBe(getAuth(getFirebaseApp()));
    expect(getFns()).toBe(getFunctions(getFirebaseApp(), 'us-central1'));
  });

  it('singleton: pemanggilan berulang mengembalikan objek yang sama', async () => {
    stubEnv();
    const { getDb, getFns, getFirebaseAuth } = await import('./firebase');

    expect(getDb()).toBe(getDb());
    expect(getFns()).toBe(getFns());
    expect(getFirebaseAuth()).toBe(getFirebaseAuth());
  });

  it('validateFirebaseConfig memberi tahu bila env belum lengkap', async () => {
    stubEnv();
    for (const key of Object.keys(ENV)) {
      vi.stubEnv(key, '');
    }
    const { validateFirebaseConfig } = await import('./firebase');
    const result = validateFirebaseConfig();

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missing.length).toBeGreaterThan(0);
      expect(result.message).toContain('VITE_FIREBASE_API_KEY');
    }
  });

  it('validateFirebaseConfig lolos bila env lengkap', async () => {
    stubEnv();
    const { validateFirebaseConfig } = await import('./firebase');
    expect(validateFirebaseConfig().ok).toBe(true);
  });
});
