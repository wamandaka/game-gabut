/**
 * Logika murni untuk sinkronisasi state permainan.
 * Terpisah dari Firestore agar bisa diuji unit test tanpa emulator.
 */

export interface SyncableState {
  version: number;
  updatedAt: string;
  updatedBy: string;
}

export type AcceptDecision =
  | { accept: true; reason: 'first' | 'newer' | 'same-origin-echo' }
  | { accept: false; reason: 'stale-version' | 'duplicate' | 'invalid' };

/**
 * Memutuskan apakah state masuk harus diterima.
 *
 * Aturan:
 * - State pertama selalu diterima.
 * - State dengan `version` lebih rendah dari versi lokal **ditolak**
 *   dan harus dicatat sebagai warning (stale / out-of-order).
 * - State dengan `version` sama dianggap duplikat (mis. echo optimistic update).
 * - State tanpa `version` valid ditolak.
 */
export function shouldAcceptState(
  local: SyncableState | null,
  incoming: SyncableState | null | undefined,
): AcceptDecision {
  if (!incoming || !Number.isFinite(incoming.version)) {
    return { accept: false, reason: 'invalid' };
  }
  if (!local) {
    return { accept: true, reason: 'first' };
  }
  if (incoming.version < local.version) {
    return { accept: false, reason: 'stale-version' };
  }
  if (incoming.version === local.version) {
    // Echo dari tulisan kita sendiri — tidak perlu diterapkan ulang.
    return incoming.updatedBy === local.updatedBy
      ? { accept: false, reason: 'duplicate' }
      : { accept: true, reason: 'same-origin-echo' };
  }
  return { accept: true, reason: 'newer' };
}

export interface PendingAction {
  /** Id klien untuk idempotensi. */
  clientId: string;
  /** Nomor aksi dari klien; untuk deteksi duplikasi. */
  seq: number;
  submittedAt: number;
}

/**
 * Apakah sebuah aksi sudah pernah dikirim (mencegah duplikasi saat reconnect).
 */
export function isDuplicateAction(
  log: readonly PendingAction[],
  candidate: PendingAction,
): boolean {
  return log.some((entry) => entry.clientId === candidate.clientId && entry.seq === candidate.seq);
}

/**
 * Mencatat aksi tertunda. Daftar dibatasi agar tidak tumbuh tanpa batas.
 */
export function recordAction(
  log: readonly PendingAction[],
  candidate: PendingAction,
  maxEntries = 200,
): PendingAction[] {
  if (isDuplicateAction(log, candidate)) return [...log];
  const next = [...log, candidate];
  return next.length > maxEntries ? next.slice(next.length - maxEntries) : next;
}

/**
 * Membersihkan entri lama setelah reconnect.
 * Entri lebih tua dari `maxAgeMs` dianggap sudah tidak relevan.
 */
export function pruneActionLog(
  log: readonly PendingAction[],
  now: number,
  maxAgeMs = 5 * 60_000,
): PendingAction[] {
  return log.filter((entry) => now - entry.submittedAt <= maxAgeMs);
}

export interface SyncWarning {
  level: 'warn' | 'error';
  code: string;
  message: string;
  at: string;
}

export function staleVersionWarning(local: SyncableState, incoming: SyncableState): SyncWarning {
  return {
    level: 'warn',
    code: 'stale-version',
    message: `State versi ${incoming.version} diabaikan (versi lokal ${local.version}).`,
    at: new Date().toISOString(),
  };
}

/**
 * Apakah `updatedAt` sudah dianggap basi dibandingkan `now`.
 * Dipakai untuk menampilkan indikator "menunggu pembaruan".
 */
export function isStateStale(updatedAt: string, now: number, thresholdMs = 30_000): boolean {
  const timestamp = Date.parse(updatedAt);
  if (!Number.isFinite(timestamp)) return true;
  return now - timestamp > thresholdMs;
}
