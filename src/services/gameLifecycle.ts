import { createChessState, chessReducer } from '../games/chess/engine';
import type { ChessState, ChessAction, ChessPlayerConfig } from '../games/chess/types';
import { createSnakesState, snakesReducer } from '../games/snakes/engine';
import type { SnakesState, SnakesAction, SnakesPlayerConfig } from '../games/snakes/engine';
import { createUnoState, unoReducer, redactForPlayer as redactUno } from '../games/uno/engine';
import type { UnoState, UnoAction, UnoPlayerConfig } from '../games/uno/engine';
import {
  createImpostorState,
  impostorReducer,
  redactForPlayer as redactImpostor,
} from '../games/impostor/engine';
import type {
  ImpostorState,
  ImpostorAction,
  ImpostorPlayerConfig,
} from '../games/impostor/engine';
import type { ActionResult, GameType } from '../types/game';

/**
 * Registry reducer permainan — SATU sumber kebenaran untuk transisi state.
 *
 * Dipakai dua jalur:
 *  1. Cloud Functions (`submitGameAction`) — otoritatif, membutuhkan plan Blaze.
 *  2. Klien (`gameLifecycle` fallback) — dipakai bila Cloud Functions tidak
 *     tersedia, dengan validasi berupa transaksi Firestore + `version` monoton.
 *
 * Karena keduanya memanggil reducer yang sama, perilaku permainan tidak pernah
 * berbeda antar jalur.
 */

export type AnyGameState = ChessState | SnakesState | UnoState | ImpostorState;

export interface StartGameInput {
  gameType: GameType;
  players: { uid: string; displayName: string; seat: number }[];
  now: string;
  actorUid: string;
  /** RNG untuk permainan yang butuh pengacakan (UNO, impostor). */
  rng?: () => number;
}

export function createInitialState(input: StartGameInput): AnyGameState {
  const seats = input.players.slice().sort((a, b) => a.seat - b.seat);

  switch (input.gameType) {
    case 'chess': {
      if (seats.length !== 2) throw new Error('Catur membutuhkan tepat 2 pemain.');
      const players: ChessPlayerConfig[] = seats.map((p, index) => ({
        uid: p.uid,
        displayName: p.displayName,
        seat: p.seat,
        color: index === 0 ? 'w' : 'b',
      }));
      return createChessState({ players, now: input.now, actorUid: input.actorUid });
    }
    case 'snakes': {
      const players: SnakesPlayerConfig[] = seats.map((p) => ({
        uid: p.uid,
        displayName: p.displayName,
        seat: p.seat,
      }));
      return createSnakesState({ players, now: input.now, actorUid: input.actorUid });
    }
    case 'uno': {
      const players: UnoPlayerConfig[] = seats.map((p) => ({
        uid: p.uid,
        displayName: p.displayName,
        seat: p.seat,
      }));
      return createUnoState({
        players,
        now: input.now,
        actorUid: input.actorUid,
        ...(input.rng ? { rng: input.rng } : {}),
      });
    }
    case 'impostor': {
      const players: ImpostorPlayerConfig[] = seats.map((p) => ({
        uid: p.uid,
        displayName: p.displayName,
        seat: p.seat,
      }));
      return createImpostorState({
        players,
        now: input.now,
        actorUid: input.actorUid,
        ...(input.rng ? { rng: input.rng } : {}),
      });
    }
  }
}

/**
 * Menerapkan sebuah aksi ke state permainan.
 * Mengembalikan state baru atau error berkode tanpa memutasi state lama.
 */
export function applyGameAction(
  state: AnyGameState,
  action: Record<string, unknown>,
  context: { now: string; rng?: () => number },
): ActionResult<AnyGameState> {
  switch (state.gameType) {
    case 'chess':
      return chessReducer(state, action as ChessAction, {
        // Warna diambil dari state sendiri, bukan dari urutan array.
        players: state.players.map((p) => ({
          uid: p.uid,
          displayName: p.displayName,
          seat: p.seat,
          color: p.color,
        })),
        now: context.now,
      }) as ActionResult<AnyGameState>;
    case 'snakes':
      return snakesReducer(state, action as SnakesAction, {
        now: context.now,
      }) as ActionResult<AnyGameState>;
    case 'uno':
      return unoReducer(state, action as UnoAction, {
        now: context.now,
        ...(context.rng ? { rng: context.rng } : {}),
      }) as ActionResult<AnyGameState>;
    case 'impostor':
      return impostorReducer(state, action as ImpostorAction, {
        now: context.now,
      }) as ActionResult<AnyGameState>;
    default:
      return { ok: false, code: 'unknown-game', message: 'Jenis permainan tidak dikenal.' };
  }
}

/** Menyembunyikan informasi privat pemain lain sebelum state dikirim ke klien. */
export function redactState(state: AnyGameState, viewerUid: string): AnyGameState {
  switch (state.gameType) {
    case 'uno':
      return redactUno(state, viewerUid);
    case 'impostor':
      return redactImpostor(state, viewerUid);
    default:
      return state;
  }
}

/** Validasi ringan: aksi harus punya `type`. */
export function normalizeAction(action: Record<string, unknown>): Record<string, unknown> {
  if (!action || typeof action !== 'object') {
    throw new Error('Aksi tidak valid.');
  }
  if (typeof action.type !== 'string' || action.type.length === 0) {
    throw new Error('Aksi harus memiliki field "type".');
  }
  return action;
}
