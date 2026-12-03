import type { GameType } from './game';

export type RoomStatus = 'waiting' | 'playing' | 'finished' | 'cancelled';

export interface RoomPlayer {
  uid: string;
  displayName: string;
  isHost: boolean;
  ready: boolean;
  /** True bila pemain masih di lobi/permainan (bukan sekadar dokumen lama). */
  active: boolean;
  seat: number;
  joinedAt: string;
  lastSeenAt: string;
}

export interface Room {
  id: string;
  code: string;
  gameType: GameType;
  status: RoomStatus;
  hostUid: string;
  maxPlayers: number;
  minPlayers: number;
  players: RoomPlayer[];
  /**
   * Daftar uid pemain aktif.
   *
   * Sengaja dipertahankan terpisah dari `players`: bahasa security rules
   * Firestore tidak punya `list.map()`, sehingga keanggotaan harus bisa
   * dicek lewat `request.auth.uid in memberUids`.
   */
  memberUids: string[];
  /** ID dokumen state permainan di rooms/{id}/state/current. */
  stateId: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface CreateRoomInput {
  gameType: GameType;
  hostUid: string;
  hostDisplayName: string;
}

export interface JoinRoomInput {
  code: string;
  uid: string;
  displayName: string;
}

/**
 * Membangun `memberUids` dari roster pemain.
 *
 * Makna "anggota" di sini adalah **pernah bergabung dan belum keluar**, bukan
 * "sedang aktif". Status hidup/mati ada di `players[].active`.
 *
 * Ini penting: bila `memberUids` ikut dikosongkan saat pemain offline, tidak
 * ada seorang pun yang lolos `isRoomMember` untuk mengaktifkan kembali dirinya
 * — ruangan jadi terkunci selamanya.
 */
export function toMemberUids(players: readonly RoomPlayer[]): string[] {
  return players.map((p) => p.uid);
}

/** Kode error yang dikembalikan roomService / Cloud Functions. */
export type RoomErrorCode =
  | 'room-not-found'
  | 'room-full'
  | 'room-not-waiting'
  | 'already-in-room'
  | 'not-in-room'
  | 'not-host'
  | 'invalid-game-type'
  | 'too-few-players'
  | 'too-many-players'
  | 'permission-denied';

export interface RoomError {
  code: RoomErrorCode;
  message: string;
}

export type RoomResult<T> = { ok: true; data: T } | { ok: false; error: RoomError };
