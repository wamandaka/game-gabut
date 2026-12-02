/** Tipe hasil validasi yang dipakai lintas modul (client, functions, test). */

export type ErrorCode =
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

export type ValidationResult =
  | { ok: true }
  | { ok: false; code: ErrorCode; message: string };
