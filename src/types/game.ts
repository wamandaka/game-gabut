/**
 * Kontrak tipe untuk entitas inti permainan.
 * Semua interface wajib punya `version` + `updatedAt` agar state lama bisa ditolak.
 */

export type GameType = 'chess' | 'snakes' | 'uno' | 'impostor';

export const GAME_TYPES: readonly GameType[] = ['chess', 'snakes', 'uno', 'impostor'];

/** Status siklus hidup sebuah state permainan. */
export type GameStatus = 'idle' | 'playing' | 'finished';

/** Roster pemain yang mengikuti sebuah state permainan. */
export interface GamePlayer {
  uid: string;
  displayName: string;
  /** Urutan giliran / kursi, dimulai dari 0. */
  seat: number;
  /** True jika pemain masih terhubung (presence). */
  connected: boolean;
}

/** Basis untuk semua state permainan spesifik game. */
export interface BaseGameState<P extends GamePlayer = GamePlayer> {
  gameType: GameType;
  status: GameStatus;
  players: P[];
  /** Pemain yang sedang berturn. `null` bila permainan belum/selesai. */
  currentTurnUid: string | null;
  /** Nomor giliran monotonik, naik setiap aksi resmi. */
  turnIndex: number;
  /** Pemenang (uid) atau 'draw'. `null` bila belum selesai. */
  result: GameResult | null;
  /** Versi skema + penanda urutan; state dengan versi lebih rendah harus ditolak. */
  version: number;
  /** ISO-8601 timestamp pembaruan terakhir. */
  updatedAt: string;
  /** UID pemain yang menulis state terakhir. */
  updatedBy: string;
}

export interface GameResult {
  outcome: 'win' | 'draw';
  winnerUids: string[];
  reason: string;
}

/** Peta uid -> state spesifik pemain (mis. tangan kartu). Disimpan terpisah dari state publik. */
export interface PlayerPrivateState {
  uid: string;
  data: Record<string, unknown>;
  version: number;
  updatedAt: string;
}

/** Hasil validasi sebuah aksi. */
export type ActionResult<T> =
  | { ok: true; state: T }
  | { ok: false; code: string; message: string };

export function isGameType(value: unknown): value is GameType {
  return typeof value === 'string' && (GAME_TYPES as readonly string[]).includes(value);
}
