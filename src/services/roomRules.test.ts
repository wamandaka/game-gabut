import { describe, expect, it } from 'vitest';
import {
  allPlayersReady,
  describeRoomError,
  electNewHost,
  nextAvailableSeat,
  playerLimits,
  validateGameType,
  validatePlayerCount,
  validateRoster,
} from './roomRules';
import { GAME_RULES } from '../config/constants';
import type { GameType } from '../types/game';

describe('validateGameType', () => {
  it('menerima empat jenis permainan yang sah', () => {
    for (const gameType of ['chess', 'snakes', 'uno', 'impostor'] as const) {
      expect(validateGameType(gameType).ok).toBe(true);
    }
  });

  it('menolak jenis permainan yang tidak dikenal', () => {
    for (const bad of ['checkers', '', 'UNO', 42, null, undefined, {}]) {
      const result = validateGameType(bad);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe('invalid-game-type');
    }
  });
});

describe('validatePlayerCount — batas minimum dan maksimum', () => {
  it('chess membutuhkan tepat 2 pemain', () => {
    expect(playerLimits('chess')).toEqual({ minPlayers: 2, maxPlayers: 2 });
    expect(validatePlayerCount('chess', 1).ok).toBe(false);
    expect(validatePlayerCount('chess', 2).ok).toBe(true);
    expect(validatePlayerCount('chess', 3).ok).toBe(false);
  });

  it('snakes menerima 2 sampai 4 pemain', () => {
    expect(playerLimits('snakes')).toEqual({ minPlayers: 2, maxPlayers: 4 });
    expect(validatePlayerCount('snakes', 1).ok).toBe(false);
    expect(validatePlayerCount('snakes', 2).ok).toBe(true);
    expect(validatePlayerCount('snakes', 4).ok).toBe(true);
    expect(validatePlayerCount('snakes', 5).ok).toBe(false);
  });

  it('uno menerima 2 sampai 6 pemain', () => {
    expect(playerLimits('uno')).toEqual({ minPlayers: 2, maxPlayers: 6 });
    expect(validatePlayerCount('uno', 1).ok).toBe(false);
    expect(validatePlayerCount('uno', 2).ok).toBe(true);
    expect(validatePlayerCount('uno', 6).ok).toBe(true);
    expect(validatePlayerCount('uno', 7).ok).toBe(false);
  });

  it('impostor menerima 4 sampai 10 pemain', () => {
    expect(playerLimits('impostor')).toEqual({ minPlayers: 4, maxPlayers: 10 });
    expect(validatePlayerCount('impostor', 3).ok).toBe(false);
    expect(validatePlayerCount('impostor', 4).ok).toBe(true);
    expect(validatePlayerCount('impostor', 10).ok).toBe(true);
    expect(validatePlayerCount('impostor', 11).ok).toBe(false);
  });

  it('di bawah minimum menghasilkan kode too-few-players dan pesan spesifik', () => {
    const result = validatePlayerCount('impostor', 2);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('too-few-players');
    expect(result.message).toContain('4');
    expect(result.message).toContain('2');
  });

  it('di atas maksimum menghasilkan kode too-many-players', () => {
    const result = validatePlayerCount('uno', 9);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('too-many-players');
    expect(result.message).toContain('6');
    expect(result.message).toContain('9');
  });

  it('menolak jumlah pemain yang bukan bilangan bulat', () => {
    for (const count of [2.5, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      const result = validatePlayerCount('uno', count);
      expect(result.ok).toBe(false);
    }
  });

  it('konsisten dengan GAME_RULES untuk semua kombinasi batas', () => {
    for (const gameType of Object.keys(GAME_RULES) as GameType[]) {
      const { minPlayers, maxPlayers } = GAME_RULES[gameType];
      for (let count = minPlayers - 1; count <= maxPlayers + 1; count += 1) {
        const result = validatePlayerCount(gameType, count);
        const shouldBeValid = count >= minPlayers && count <= maxPlayers;
        expect(result.ok).toBe(shouldBeValid);
      }
    }
  });
});

describe('validateRoster', () => {
  it('menerima roster tanpa duplikasi', () => {
    expect(
      validateRoster([
        { uid: 'a', seat: 0 },
        { uid: 'b', seat: 1 },
      ]).ok,
    ).toBe(true);
  });

  it('menolak duplikasi uid', () => {
    const result = validateRoster([
      { uid: 'a', seat: 0 },
      { uid: 'a', seat: 1 },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('already-in-room');
  });

  it('menolak duplikasi seat', () => {
    const result = validateRoster([
      { uid: 'a', seat: 0 },
      { uid: 'b', seat: 0 },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('already-in-room');
  });
});

describe('nextAvailableSeat', () => {
  it('mengembalikan kursi terendah yang kosong', () => {
    expect(nextAvailableSeat([], 4)).toBe(0);
    expect(nextAvailableSeat([0], 4)).toBe(1);
    expect(nextAvailableSeat([0, 1, 2], 4)).toBe(3);
    expect(nextAvailableSeat([1, 2], 4)).toBe(0);
  });

  it('mengembalikan null bila ruangan penuh', () => {
    expect(nextAvailableSeat([0, 1, 2, 3], 4)).toBeNull();
  });
});

describe('electNewHost — host migration', () => {
  it('memilih pemain aktif yang paling awal bergabung', () => {
    const host = electNewHost([
      { uid: 'b', joinedAt: '2026-01-01T00:00:02Z', active: true },
      { uid: 'a', joinedAt: '2026-01-01T00:00:01Z', active: true },
      { uid: 'c', joinedAt: '2026-01-01T00:00:03Z', active: true },
    ]);
    expect(host).toBe('a');
  });

  it('mengabaikan pemain yang tidak aktif', () => {
    const host = electNewHost([
      { uid: 'a', joinedAt: '2026-01-01T00:00:01Z', active: false },
      { uid: 'b', joinedAt: '2026-01-01T00:00:02Z', active: true },
    ]);
    expect(host).toBe('b');
  });

  it('memecah seri berdasarkan uid agar deterministik', () => {
    const host = electNewHost([
      { uid: 'zeta', joinedAt: '2026-01-01T00:00:01Z', active: true },
      { uid: 'alpha', joinedAt: '2026-01-01T00:00:01Z', active: true },
    ]);
    expect(host).toBe('alpha');
  });

  it('mengembalikan null bila tidak ada pemain aktif', () => {
    expect(electNewHost([])).toBeNull();
    expect(
      electNewHost([{ uid: 'a', joinedAt: '2026-01-01T00:00:01Z', active: false }]),
    ).toBeNull();
  });
});

describe('allPlayersReady', () => {
  it('true hanya bila semua pemain aktif siap', () => {
    expect(
      allPlayersReady([
        { active: true, ready: true },
        { active: true, ready: true },
      ]),
    ).toBe(true);
    expect(
      allPlayersReady([
        { active: true, ready: true },
        { active: true, ready: false },
      ]),
    ).toBe(false);
  });

  it('mengabaikan pemain yang tidak aktif', () => {
    expect(
      allPlayersReady([
        { active: true, ready: true },
        { active: false, ready: false },
      ]),
    ).toBe(true);
  });

  it('false bila tidak ada pemain aktif', () => {
    expect(allPlayersReady([])).toBe(false);
    expect(allPlayersReady([{ active: false, ready: true }])).toBe(false);
  });
});

describe('describeRoomError', () => {
  it('memberi pesan yang jelas untuk setiap kode error', () => {
    const codes = [
      'room-not-found',
      'room-full',
      'room-not-waiting',
      'already-in-room',
      'not-in-room',
      'not-host',
      'invalid-game-type',
      'too-few-players',
      'too-many-players',
      'permission-denied',
    ] as const;
    for (const code of codes) {
      expect(describeRoomError(code).length).toBeGreaterThan(5);
    }
  });

  it('pesan room-not-found menyebut kode ruangan', () => {
    expect(describeRoomError('room-not-found').toLowerCase()).toContain('kode ruangan');
  });
});
