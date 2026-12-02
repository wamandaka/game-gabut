import { GAME_RULES } from '../config/constants';
import type { GameType } from '../types/game';
import type { ErrorCode, ValidationResult } from './types';

/**
 * Aturan murni untuk siklus hidup ruangan.
 * Tidak menyentuh Firestore — dipakai client, Cloud Functions, dan unit test.
 */

export function validateGameType(gameType: unknown): ValidationResult {
  if (typeof gameType !== 'string' || !(gameType in GAME_RULES)) {
    return {
      ok: false,
      code: 'invalid-game-type',
      message: 'Jenis permainan tidak dikenal.',
    };
  }
  return { ok: true };
}

/**
 * Validasi jumlah pemain terhadap batas minimum/maksimum per game type.
 * - chess: 2
 * - snakes: 2-4
 * - uno: 2-6
 * - impostor: 4-10
 */
export function validatePlayerCount(gameType: GameType, count: number): ValidationResult {
  const rules = GAME_RULES[gameType];
  if (!rules) {
    return {
      ok: false,
      code: 'invalid-game-type',
      message: 'Jenis permainan tidak dikenal.',
    };
  }
  if (!Number.isInteger(count)) {
    return {
      ok: false,
      code: 'too-few-players',
      message: 'Jumlah pemain harus bilangan bulat.',
    };
  }
  if (count < rules.minPlayers) {
    return {
      ok: false,
      code: 'too-few-players',
      message: `${rules.label} membutuhkan minimal ${rules.minPlayers} pemain (saat ini ${count}).`,
    };
  }
  if (count > rules.maxPlayers) {
    return {
      ok: false,
      code: 'too-many-players',
      message: `${rules.label} mendukung maksimal ${rules.maxPlayers} pemain (saat ini ${count}).`,
    };
  }
  return { ok: true };
}

export function playerLimits(gameType: GameType): { minPlayers: number; maxPlayers: number } {
  const rules = GAME_RULES[gameType];
  return { minPlayers: rules.minPlayers, maxPlayers: rules.maxPlayers };
}

export interface SeatAssignable {
  uid: string;
  seat: number;
}

/** Mengecek duplikasi seat dan uid pada daftar pemain. */
export function validateRoster(players: SeatAssignable[]): ValidationResult {
  const uids = new Set<string>();
  const seats = new Set<number>();
  for (const player of players) {
    if (uids.has(player.uid)) {
      return { ok: false, code: 'already-in-room', message: 'Terdapat duplikasi pemain.' };
    }
    if (seats.has(player.seat)) {
      return { ok: false, code: 'already-in-room', message: 'Terdapat duplikasi kursi.' };
    }
    uids.add(player.uid);
    seats.add(player.seat);
  }
  return { ok: true };
}

/** Kursi terendah yang masih kosong. */
export function nextAvailableSeat(takenSeats: readonly number[], maxPlayers: number): number | null {
  for (let seat = 0; seat < maxPlayers; seat += 1) {
    if (!takenSeats.includes(seat)) return seat;
  }
  return null;
}

export interface HostCandidate {
  uid: string;
  joinedAt: string;
  active: boolean;
}

/**
 * Memilih host baru saat host lama keluar.
 * Kandidat terbaik: pemain aktif dengan waktu bergabung paling awal.
 * Mengembalikan `null` bila tidak ada kandidat.
 */
export function electNewHost(players: readonly HostCandidate[]): string | null {
  const candidates = players.filter((p) => p.active);
  if (candidates.length === 0) return null;

  let best = candidates[0]!;
  for (const candidate of candidates.slice(1)) {
    if (candidate.joinedAt < best.joinedAt) {
      best = candidate;
    } else if (candidate.joinedAt === best.joinedAt && candidate.uid < best.uid) {
      best = candidate;
    }
  }
  return best.uid;
}

/** Apakah semua pemain aktif sudah berstatus siap. */
export function allPlayersReady(players: readonly { active: boolean; ready: boolean }[]): boolean {
  const active = players.filter((p) => p.active);
  return active.length > 0 && active.every((p) => p.ready);
}

/** Menerjemahkan kode error internal ke pesan yang ramah pengguna. */
export function describeRoomError(code: ErrorCode): string {
  switch (code) {
    case 'room-not-found':
      return 'Kode ruangan tidak ditemukan. Periksa kembali kode Anda.';
    case 'room-full':
      return 'Ruangan sudah penuh.';
    case 'room-not-waiting':
      return 'Ruangan sudah dimulai atau sudah selesai.';
    case 'already-in-room':
      return 'Anda sudah berada di ruangan ini.';
    case 'not-in-room':
      return 'Anda tidak terdaftar di ruangan ini.';
    case 'not-host':
      return 'Hanya host yang dapat melakukan aksi ini.';
    case 'invalid-game-type':
      return 'Jenis permainan tidak valid.';
    case 'too-few-players':
      return 'Jumlah pemain belum memenuhi minimum.';
    case 'too-many-players':
      return 'Jumlah pemain melebihi batas.';
    case 'permission-denied':
      return 'Anda tidak memiliki izin untuk melakukan aksi ini.';
  }
}
