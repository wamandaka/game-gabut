import { doc, onSnapshot, type DocumentData } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getDb, getFns } from '@/lib/firebase';
import type { ActionResult, BaseGameState, GameType } from '@/types/game';
import { redactForPlayer as redactUno } from '@/games/uno/engine';
import { redactForPlayer as redactImpostor } from '@/games/impostor/engine';
import type { UnoState } from '@/games/uno/engine';
import type { ImpostorState } from '@/games/impostor/engine';
import {
  shouldAcceptState,
  staleVersionWarning,
  type SyncWarning,
} from './stateSync';
import { submitGameActionLocally } from './localGameHost';

/** Path dokumen state permainan publik. */
export function gameStateRef(roomId: string) {
  return doc(getDb(), 'rooms', roomId, 'state', 'current');
}

/** Path dokumen state privat per pemain (mis. tangan kartu). */
export function playerPrivateRef(roomId: string, uid: string) {
  return doc(getDb(), 'rooms', roomId, 'private', uid);
}

function parseState(data: DocumentData | undefined): (BaseGameState & Record<string, unknown>) | null {
  if (!data) return null;
  if (typeof data.version !== 'number') return null;
  return data as BaseGameState & Record<string, unknown>;
}

export interface GameStateSubscription {
  unsubscribe: () => void;
  /** Warning terakhir yang dihasilkan penjaga versi. */
  warnings: SyncWarning[];
}

export interface SubscribeOptions {
  /** Versi lokal saat ini; dipakai penjaga versi. */
  localVersion?: number;
  /** Untuk menyembunyikan informasi privat pemain lain. */
  viewerUid?: string;
  onWarning?: (warning: SyncWarning) => void;
  onError?: (error: Error) => void;
}

/**
 * Berlangganan state permainan secara real-time.
 *
 * - State dengan versi lebih rendah dari versi lokal diabaikan
 *   dan dicatat sebagai warning (lihat `shouldAcceptState`).
 * - Reconnect aman: onSnapshot memancarkan snapshot terbaru sehingga
 *   tidak ada aksi yang dieksekusi dua kali.
 */
export function subscribeToGameState<T extends BaseGameState>(
  roomId: string,
  onState: (state: T) => void,
  options: SubscribeOptions = {},
): () => void {
  let localVersion = options.localVersion ?? -1;
  let lastState: (BaseGameState & Record<string, unknown>) | null = null;

  const unsubscribe = onSnapshot(
    gameStateRef(roomId),
    (snapshot) => {
      const incoming = parseState(snapshot.data());
      const decision = shouldAcceptState(lastState, incoming);
      if (!decision.accept) {
        if (decision.reason === 'stale-version' && lastState && incoming) {
          const warning = staleVersionWarning(lastState, incoming);
          options.onWarning?.(warning);
        }
        return;
      }

      lastState = incoming;
      localVersion = incoming!.version;
      void localVersion;

      onState(applyRedaction(incoming as T, options.viewerUid));
    },
    (error) => options.onError?.(error),
  );

  return unsubscribe;
}

/** Menerapkan redaksi informasi privat tergantung jenis permainan. */
function applyRedaction<T extends BaseGameState>(state: T, viewerUid?: string): T {
  if (!viewerUid) return state;
  switch (state.gameType) {
    case 'uno':
      return redactUno(state as unknown as UnoState, viewerUid) as unknown as T;
    case 'impostor':
      return redactImpostor(state as unknown as ImpostorState, viewerUid) as unknown as T;
    default:
      return state;
  }
}

export interface SubmitActionInput {
  roomId: string;
  gameType: GameType;
  uid: string;
  action: Record<string, unknown>;
  /** Id klien untuk idempotensi; mencegah aksi terduplikasi saat reconnect. */
  clientId: string;
  seq: number;
}

export interface SubmitActionResult {
  ok: boolean;
  code?: string;
  message?: string;
  state?: BaseGameState;
}

/**
 * Apakah Cloud Functions tidak dapat dihubungi (belum ter-deploy / belum paket Blaze).
 */
function isFunctionsUnavailable(error: unknown): boolean {
  const code = (error as { code?: string }).code ?? '';
  const message = (error as Error)?.message ?? '';
  return (
    code === 'not-found' ||
    code === 'unavailable' ||
    code === 'functions/endpoint-not-found' ||
    /failed to fetch|networkerror|network request failed|err_failed|cors|load failed/i.test(message)
  );
}

/**
 * Mengirim aksi pemain ke Cloud Function `submitGameAction`.
 *
 * Cloud Function menjalankan reducer permainan di dalam transaksi Firestore
 * sehingga dua aksi simultan pada giliran yang sama tidak merusak state.
 * Bila Cloud Functions tidak tersedia (proyek belum di paket Blaze), klien
 * menjalankan reducer yang sama dalam transaksi lokal — lihat `localGameHost`.
 */
export async function submitGameAction(input: SubmitActionInput): Promise<SubmitActionResult> {
  try {
    const callable = httpsCallable<SubmitActionInput, { state: BaseGameState }>(
      getFns(),
      'submitGameAction',
    );
    const result = await callable(input);
    return { ok: true, state: result.data.state };
  } catch (error) {
    if (isFunctionsUnavailable(error)) {
      const local = await submitGameActionLocally({
        roomId: input.roomId,
        uid: input.uid,
        action: input.action,
        clientId: input.clientId,
        seq: input.seq,
      });
      if (local.ok && local.state) {
        return { ok: true, state: local.state as BaseGameState };
      }
      return {
        ok: false,
        code: 'action-failed',
        message: local.message ?? 'Aksi gagal diproses.',
      };
    }

    const err = error as { code?: string; message?: string };
    return {
      ok: false,
      code: err.code ?? 'action-failed',
      message: err.message ?? 'Aksi gagal diproses.',
    };
  }
}

/** Menerapkan hasil reducer lokal (optimistic) lalu mengembalikannya. */
export function applyOptimistic<T extends BaseGameState>(
  current: T,
  reducer: (state: T) => ActionResult<T>,
): { state: T; error?: { code: string; message: string } } {
  const result = reducer(current);
  if (result.ok) {
    return { state: result.state };
  }
  return { state: current, error: { code: result.code, message: result.message } };
}
