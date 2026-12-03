import { httpsCallable } from 'firebase/functions';
import { getFns } from '@/lib/firebase';

const NETWORK_OR_MISSING_RE =
  /failed to fetch|networkerror|network request failed|err_failed|cors|load failed|access-control-allow-origin|response is not valid json/i;

let unavailableInSession = false;

function readEnvFlag(key: string): boolean {
  const env = import.meta.env as unknown as Record<string, string | undefined>;
  return env[key] === 'true';
}

/**
 * Apakah klien harus mencoba memanggil Cloud Functions v2 terlebih dahulu.
 *
 * Secara bawaan bernilai `false` agar aplikasi berjalan langsung lewat transaksi
 * Firestore lokal (aman untuk Firebase Spark tanpa memicu preflight CORS ke
 * Cloud Functions yang belum di-deploy). Aktifkan dengan `VITE_USE_CLOUD_FUNCTIONS=true`
 * (untuk Blaze) atau `VITE_USE_EMULATORS=true` (untuk emulator lokal).
 */
export function shouldAttemptCloudFunctions(): boolean {
  if (unavailableInSession) return false;
  return readEnvFlag('VITE_USE_CLOUD_FUNCTIONS') || readEnvFlag('VITE_USE_EMULATORS');
}

/** Menandai Cloud Functions tidak tersedia pada sesi ini agar panggilan berikutnya langsung memakai jalur lokal. */
export function markCloudFunctionsUnavailable(): void {
  unavailableInSession = true;
}

/** Mengatur ulang cache ketersediaan Cloud Functions (khusus unit test). */
export function resetCloudFunctionsState(): void {
  unavailableInSession = false;
}

/**
 * Apakah error dari `httpsCallable` menandakan endpoint Cloud Functions tidak
 * dapat dihubungi (belum di-deploy, CORS preflight ditolak, atau paket Spark).
 *
 * Catatan SDK `@firebase/functions`: saat `fetch()` gagal karena CORS atau
 * jaringan (`status: 0`), SDK melempar `FunctionsError` dengan
 * `code = 'functions/internal'` dan `message = 'internal'`.
 */
export function isFunctionsUnavailable(error: unknown): boolean {
  const code = (error as { code?: string } | null | undefined)?.code ?? '';
  const message = (error as Error | null | undefined)?.message ?? '';
  const trimmed = message.trim();

  if (NETWORK_OR_MISSING_RE.test(message)) {
    return true;
  }

  if (
    code === 'unavailable' ||
    code === 'functions/unavailable' ||
    code === 'unimplemented' ||
    code === 'functions/unimplemented' ||
    code === 'deadline-exceeded' ||
    code === 'functions/deadline-exceeded' ||
    code === 'functions/endpoint-not-found'
  ) {
    return true;
  }

  if ((code === 'not-found' || code === 'functions/not-found') && !/ruangan/i.test(message)) {
    return true;
  }

  if (
    (code === 'internal' || code === 'functions/internal') &&
    /^(firebase:\s*)?internal$/i.test(trimmed)
  ) {
    return true;
  }

  return false;
}

export interface CallWithFallbackOptions<TReq, TRes, TOut> {
  name: string;
  payload: TReq;
  onSuccess: (data: TRes) => TOut;
  fallback: () => Promise<TOut>;
  onError: (error: unknown) => TOut;
}

/**
 * Memanggil Cloud Function bila diaktifkan dan tersedia; jika tidak,
 * otomatis beralih ke jalur transaksi Firestore lokal.
 */
export async function callWithFallback<TReq, TRes, TOut>(
  options: CallWithFallbackOptions<TReq, TRes, TOut>,
): Promise<TOut> {
  if (!shouldAttemptCloudFunctions()) {
    return options.fallback();
  }

  try {
    const callable = httpsCallable<TReq, TRes>(getFns(), options.name);
    const result = await callable(options.payload);
    return options.onSuccess(result.data);
  } catch (error) {
    if (isFunctionsUnavailable(error)) {
      markCloudFunctionsUnavailable();
      return options.fallback();
    }
    return options.onError(error);
  }
}
