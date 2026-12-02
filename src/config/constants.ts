import type { GameType } from '../types/game';

/** Batas pemain per tipe permainan. */
export const GAME_RULES: Record<GameType, { minPlayers: number; maxPlayers: number; label: string }> =
  {
    chess: { minPlayers: 2, maxPlayers: 2, label: 'Catur' },
    snakes: { minPlayers: 2, maxPlayers: 4, label: 'Ular Tangga' },
    uno: { minPlayers: 2, maxPlayers: 6, label: 'UNO' },
    impostor: { minPlayers: 4, maxPlayers: 10, label: 'Find the Impostor' },
  };

/** Kode ruangan: 6 karakter dari alfabet yang tidak membingungkan. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

/** Toleransi keterlambatan update (ms) sebelum state dianggap basi. */
export const STATE_STALE_MS = 30_000;

/** Batas waktu tunggu reconnect (ms) sebelum presence ditandai offline. */
export const PRESENCE_TIMEOUT_MS = 20_000;

export const APP_NAME = 'Ruang Permainan';
