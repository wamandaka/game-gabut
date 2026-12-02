import { validatePlayerCount, playerLimits, electNewHost, allPlayersReady } from '../../src/services/roomRules';
import type { GameType } from '../../src/types/game';
import type { ValidationResult } from '../../src/services/types';

/**
 * Validasi khusus Cloud Functions.
 * Logika batas pemain bersumber dari modul yang sama dengan client,
 * sehingga aturan tidak pernah berbeda antar lapisan.
 */

export { validatePlayerCount, playerLimits, electNewHost, allPlayersReady };
export type { GameType, ValidationResult };

export const MIN_PLAYERS: Record<GameType, number> = {
  chess: 2,
  snakes: 2,
  uno: 2,
  impostor: 4,
};

export const MAX_PLAYERS: Record<GameType, number> = {
  chess: 2,
  snakes: 4,
  uno: 6,
  impostor: 10,
};

/** Memvalidasi bahwa jumlah pemain memenuhi syarat untuk memulai permainan. */
export function assertStartable(gameType: GameType, playerCount: number): ValidationResult {
  return validatePlayerCount(gameType, playerCount);
}

/**
 * Memvalidasi input dasar callable function.
 * Melempar pesan error yang jelas agar mudah ditangani di UI.
 */
export function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Field "${field}" wajib berupa string yang tidak kosong.`);
  }
  return value;
}

export function requireUid(value: unknown): string {
  return requireString(value, 'uid');
}
