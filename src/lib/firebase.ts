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

function applyEmulator<T>(instance: T, connect: (target: T) => void): T {
  if (env.VITE_USE_EMULATORS === 'true') {
    connect(instance);
  }
  return instance;
}

export function getFirebaseApp(): FirebaseApp {
  return resolveApp();
}

export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  const auth = getAuth(resolveApp());
  cachedAuth = applyEmulator(auth, (a) => connectAuthEmulator(a, 'http://127.0.0.1:9099', {
    disableWarnings: true,
  }));
  return cachedAuth;
}

export function getDb(): Firestore {
  if (cachedDb) return cachedDb;
  const db = getFirestore(resolveApp());
  cachedDb = applyEmulator(db, (d) => connectFirestoreEmulator(d, '127.0.0.1', 8080));
  return cachedDb;
}

export function getFns(): Functions {
  if (cachedFunctions) return cachedFunctions;
  const functions = getFunctions(resolveApp(), 'us-central1');
  cachedFunctions = applyEmulator(functions, (f) => connectFunctionsEmulator(f, '127.0.0.1', 5001));
  return cachedFunctions;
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

// Ekspor siap pakai (lazy, tetap singleton).
function lazyProxy<T extends object>(resolve: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      const instance = resolve();
      const value = Reflect.get(instance, prop);
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(instance)
        : value;
    },
  });
}

export const auth = lazyProxy(getFirebaseAuth);
export const db = lazyProxy(getDb);
export const functions = lazyProxy(getFns);
