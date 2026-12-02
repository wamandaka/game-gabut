import { describe, expect, it } from 'vitest';
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  roomCodeSpaceSize,
} from './roomCode';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../config/constants';

function seededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

describe('normalizeRoomCode', () => {
  it('mengubah ke huruf besar dan membuang spasi serta tanda hubung', () => {
    expect(normalizeRoomCode('  ab1-2c 3 ')).toBe('AB12C3');
    expect(normalizeRoomCode('xyz789')).toBe('XYZ789');
    expect(normalizeRoomCode('')).toBe('');
  });
});

describe('isValidRoomCode', () => {
  it('menerima kode 6 karakter dari alfabet yang diizinkan', () => {
    expect(isValidRoomCode('ABC234')).toBe(true);
    expect(isValidRoomCode('ab c2 34')).toBe(true);
    expect(isValidRoomCode('abc-234')).toBe(true);
  });

  it('menolak panjang yang salah', () => {
    expect(isValidRoomCode('ABC23')).toBe(false);
    expect(isValidRoomCode('ABC2345')).toBe(false);
    expect(isValidRoomCode('')).toBe(false);
  });

  it('menolak karakter di luar alfabet (termasuk huruf yang membingungkan)', () => {
    for (const char of ['I', 'O', '0', '1', '!', '@', '#', '%', 'Ü']) {
      expect(isValidRoomCode(`ABCD2${char}`)).toBe(false);
    }
  });

  it('alfabet tidak memuat karakter yang membingungkan', () => {
    expect(ROOM_CODE_ALPHABET).not.toContain('I');
    expect(ROOM_CODE_ALPHABET).not.toContain('O');
    expect(ROOM_CODE_ALPHABET).not.toContain('0');
    expect(ROOM_CODE_ALPHABET).not.toContain('1');
    expect(ROOM_CODE_ALPHABET.length).toBe(32);
    expect(ROOM_CODE_LENGTH).toBe(6);
  });
});

describe('generateRoomCode', () => {
  it('menghasilkan kode valid sepanjang 6 karakter', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const code = generateRoomCode(seededRng(seed));
      expect(code).toHaveLength(6);
      expect(isValidRoomCode(code)).toBe(true);
    }
  });

  it('hanya memakai karakter dari alfabet', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const code = generateRoomCode(seededRng(seed));
      for (const char of code) {
        expect(ROOM_CODE_ALPHABET).toContain(char);
      }
    }
  });

  it('menghindari kode yang sudah dipakai', () => {
    const taken = new Set<string>();
    for (let seed = 1; seed <= 200; seed += 1) {
      const code = generateRoomCode(seededRng(seed), taken);
      expect(taken.has(code)).toBe(false);
      taken.add(code);
    }
    expect(taken.size).toBe(200);
  });

  it('melempar bila ruang kode habis', () => {
    // rng konstan selalu menghasilkan kode yang sama ('SSSSSS'),
    // sehingga percobaan tidak pernah menemukan kode bebas.
    const taken = new Set<string>(['SSSSSS']);
    expect(() => generateRoomCode(() => 0.5, taken, 3)).toThrow(/unik/i);
  });

  it('ruang kombinasi cukup besar untuk ribuan ruangan', () => {
    expect(roomCodeSpaceSize()).toBe(Math.pow(32, 6));
    expect(roomCodeSpaceSize()).toBeGreaterThan(1_000_000);
  });
});
