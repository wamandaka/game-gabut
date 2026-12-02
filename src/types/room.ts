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
