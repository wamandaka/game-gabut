import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, type Functions } from 'firebase/functions';

const REQUIRED_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

type RequiredEnvKey = (typeof REQUIRED_ENV_KEYS)[number];

const env = import.meta.env as unknown as Record<string, string | undefined>;

export class MissingFirebaseConfigError extends Error {
  readonly missing: RequiredEnvKey[];

  constructor(missing: RequiredEnvKey[]) {
    super(
      `Konfigurasi Firebase belum lengkap. Salin .env.example menjadi .env lalu isi: ${missing.join(
        ', ',
      )}.`,
    );
    this.name = 'MissingFirebaseConfigError';
    this.missing = missing;
  }
}

function readConfig() {
  const missing = REQUIRED_ENV_KEYS.filter((key) => {
    const value = env[key];
    return typeof value !== 'string' || value.trim() === '';
  });

  if (missing.length > 0) {
    throw new MissingFirebaseConfigError(missing);
  }

  return {
    apiKey: env.VITE_FIREBASE_API_KEY as string,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string,
    projectId: env.VITE_FIREBASE_PROJECT_ID as string,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string,
    appId: env.VITE_FIREBASE_APP_ID as string,
  };
}

/**
 * Instance Firebase diperoleh lewat fungsi getter, bukan konstanta modul.
 *
 * Alasannya dua:
 *  1. Import modul ini tidak boleh melempar saat `VITE_FIREBASE_*` belum diisi,
 *     agar aplikasi bisa menampilkan layar penyiapan yang jelas.
 *  2. SDK Firebase memvalidasi argumennya dengan `instanceof` (lihat `cast()`
 *     pada @firebase/firestore). Karena itu nilai yang dikembalikan HARUS
 *     berupa instance asli — membungkusnya dengan Proxy akan menghasilkan
 *     error "Expected type 'Firestore', but it was: a custom bound ...".
 */
let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedFunctions: Functions | null = null;

function resolveApp(): FirebaseApp {
  if (cachedApp) return cachedApp;

  const config = readConfig();
  // Singleton: hanya inisialisasi sekali walau modul di-import berkali-kali.
  cachedApp = getApps().length > 0 ? getApp() : initializeApp(config);
  return cachedApp;
}

/** Instance Firebase App asli (singleton). */
export function getFirebaseApp(): FirebaseApp {
  return resolveApp();
}

/** Instance Auth asli (singleton). */
export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;

  const instance = getAuth(resolveApp());
  if (env.VITE_USE_EMULATORS === 'true') {
    connectAuthEmulator(instance, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  cachedAuth = instance;
  return instance;
}

/** Instance Firestore asli (singleton). */
export function getDb(): Firestore {
  if (cachedDb) return cachedDb;

  const instance = getFirestore(resolveApp());
  if (env.VITE_USE_EMULATORS === 'true') {
    connectFirestoreEmulator(instance, '127.0.0.1', 8080);
  }
  cachedDb = instance;
  return instance;
}

/** Instance Cloud Functions asli (singleton). */
export function getFns(): Functions {
  if (cachedFunctions) return cachedFunctions;

  const instance = getFunctions(resolveApp(), 'us-central1');
  if (env.VITE_USE_EMULATORS === 'true') {
    connectFunctionsEmulator(instance, '127.0.0.1', 5001);
  }
  cachedFunctions = instance;
  return instance;
}

/**
 * Dipakai untuk memverifikasi konfigurasi lebih awal (mis. saat boot UI),
 * sehingga aplikasi bisa menampilkan pesan error yang jelas.
 */
export function validateFirebaseConfig():
  | { ok: true }
  | { ok: false; message: string; missing: RequiredEnvKey[] } {
  try {
    resolveApp();
    return { ok: true };
  } catch (error) {
    if (error instanceof MissingFirebaseConfigError) {
      return { ok: false, message: error.message, missing: error.missing };
    }
    const message = error instanceof Error ? error.message : 'Konfigurasi Firebase tidak valid.';
    return { ok: false, message, missing: [] };
  }
}

/** Daftar kunci env `VITE_FIREBASE_*` yang belum terisi. */
export function getMissingFirebaseEnvKeys(): RequiredEnvKey[] {
  return REQUIRED_ENV_KEYS.filter((key) => {
    const value = env[key];
    return typeof value !== 'string' || value.trim() === '';
  });
}
