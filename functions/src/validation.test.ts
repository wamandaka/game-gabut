import { describe, expect, it } from 'vitest';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  assertStartable,
  allPlayersReady,
  electNewHost,
  playerLimits,
  requireString,
  requireUid,
  validatePlayerCount,
} from './validation';

describe('minimum pemain per game type', () => {
  it('chess: 2 pemain', () => {
    expect(MIN_PLAYERS.chess).toBe(2);
    expect(MAX_PLAYERS.chess).toBe(2);
    expect(assertStartable('chess', 1).ok).toBe(false);
    expect(assertStartable('chess', 2).ok).toBe(true);
    expect(assertStartable('chess', 3).ok).toBe(false);
  });

  it('snakes: 2 sampai 4 pemain', () => {
    expect(MIN_PLAYERS.snakes).toBe(2);
    expect(MAX_PLAYERS.snakes).toBe(4);
    expect(assertStartable('snakes', 1).ok).toBe(false);
    expect(assertStartable('snakes', 2).ok).toBe(true);
    expect(assertStartable('snakes', 4).ok).toBe(true);
    expect(assertStartable('snakes', 5).ok).toBe(false);
  });

  it('uno: 2 sampai 6 pemain', () => {
    expect(MIN_PLAYERS.uno).toBe(2);
    expect(MAX_PLAYERS.uno).toBe(6);
    expect(assertStartable('uno', 1).ok).toBe(false);
    expect(assertStartable('uno', 2).ok).toBe(true);
    expect(assertStartable('uno', 6).ok).toBe(true);
    expect(assertStartable('uno', 7).ok).toBe(false);
  });

  it('impostor: 4 sampai 10 pemain', () => {
    expect(MIN_PLAYERS.impostor).toBe(4);
    expect(MAX_PLAYERS.impostor).toBe(10);
    expect(assertStartable('impostor', 3).ok).toBe(false);
    expect(assertStartable('impostor', 4).ok).toBe(true);
    expect(assertStartable('impostor', 10).ok).toBe(true);
    expect(assertStartable('impostor', 11).ok).toBe(false);
  });

  it('startRoom menolak jumlah di bawah minimum dengan pesan spesifik', () => {
    const result = assertStartable('impostor', 2);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('too-few-players');
    expect(result.message).toContain('minimal 4');
    expect(result.message).toContain('saat ini 2');
  });

  it('startRoom menolak jumlah di atas maksimum dengan pesan spesifik', () => {
    const result = assertStartable('uno', 9);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('too-many-players');
    expect(result.message).toContain('maksimal 6');
    expect(result.message).toContain('saat ini 9');
  });

  it('playerLimits konsisten dengan MIN/MAX_PLAYERS', () => {
    for (const gameType of ['chess', 'snakes', 'uno', 'impostor'] as const) {
      expect(playerLimits(gameType)).toEqual({
        minPlayers: MIN_PLAYERS[gameType],
        maxPlayers: MAX_PLAYERS[gameType],
      });
    }
  });

  it('validatePlayerCount menolak input non-bilangan bulat', () => {
    for (const count of [Number.NaN, 2.5, Number.POSITIVE_INFINITY]) {
      expect(validatePlayerCount('uno', count).ok).toBe(false);
    }
  });
});

describe('kewajiban semua pemain siap', () => {
  it('menolak bila ada pemain yang belum siap', () => {
    expect(
      allPlayersReady([
        { active: true, ready: true },
        { active: true, ready: false },
      ]),
    ).toBe(false);
  });

  it('menerima bila semua pemain aktif siap', () => {
    expect(
      allPlayersReady([
        { active: true, ready: true },
        { active: true, ready: true },
      ]),
    ).toBe(true);
  });

  it('mengabaikan pemain non-aktif', () => {
    expect(
      allPlayersReady([
        { active: true, ready: true },
        { active: false, ready: false },
      ]),
    ).toBe(true);
  });
});

describe('host migration', () => {
  it('memilih pemain aktif paling awal bergabung', () => {
    expect(
      electNewHost([
        { uid: 'b', joinedAt: '2026-01-01T00:00:05Z', active: true },
        { uid: 'a', joinedAt: '2026-01-01T00:00:01Z', active: true },
      ]),
    ).toBe('a');
  });

  it('mengabaikan pemain non-aktif', () => {
    expect(
      electNewHost([
        { uid: 'a', joinedAt: '2026-01-01T00:00:01Z', active: false },
        { uid: 'b', joinedAt: '2026-01-01T00:00:02Z', active: true },
      ]),
    ).toBe('b');
  });

  it('mengembalikan null bila tidak ada kandidat', () => {
    expect(electNewHost([])).toBeNull();
  });

  it('deterministik saat waktu bergabung sama', () => {
    expect(
      electNewHost([
        { uid: 'zeta', joinedAt: '2026-01-01T00:00:01Z', active: true },
        { uid: 'alpha', joinedAt: '2026-01-01T00:00:01Z', active: true },
      ]),
    ).toBe('alpha');
  });
});

describe('validasi input callable', () => {
  it('requireString menolak nilai kosong atau bukan string', () => {
    expect(() => requireString('', 'roomId')).toThrow();
    expect(() => requireString('   ', 'roomId')).toThrow();
    expect(() => requireString(123, 'roomId')).toThrow();
    expect(() => requireString(null, 'roomId')).toThrow();
    expect(requireString('abc', 'roomId')).toBe('abc');
  });

  it('requireUid menolak uid kosong', () => {
    expect(() => requireUid('')).toThrow();
    expect(requireUid('user-1')).toBe('user-1');
  });
});
