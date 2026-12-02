/**
 * Konfigurasi papan Ular Tangga klasik 100 kotak.
 * Papan direpresentasikan sebagai graf sederhana: kotak -> kotak tujuan efek.
 */

export interface BoardConfig {
  /** Jumlah kotak papan; kotak terakhir adalah tujuan kemenangan. */
  readonly size: number;
  /** Kepala ular -> ekor ular (turun). */
  readonly snakes: Readonly<Record<number, number>>;
  /** Kaki tangga -> puncak tangga (naik). */
  readonly ladders: Readonly<Record<number, number>>;
}

export const CLASSIC_BOARD: BoardConfig = {
  size: 100,
  snakes: {
    16: 6,
    47: 26,
    49: 11,
    56: 53,
    62: 19,
    64: 60,
    87: 24,
    93: 73,
    95: 75,
    98: 78,
  },
  ladders: {
    1: 38,
    4: 14,
    9: 31,
    21: 42,
    28: 84,
    36: 44,
    51: 67,
    71: 91,
    80: 100,
  },
};

export type SquareKind = 'start' | 'finish' | 'snake-head' | 'snake-tail' | 'ladder-bottom' | 'ladder-top' | 'plain';

export interface SquareInfo {
  number: number;
  kind: SquareKind;
  /** Untuk ular/tangga: kotak tujuan. */
  target?: number;
}

export function describeSquare(number: number, board: BoardConfig = CLASSIC_BOARD): SquareInfo {
  if (number === board.size) return { number, kind: 'finish' };
  if (number <= 0) return { number: 0, kind: 'start' };

  const snakeTarget = board.snakes[number];
  if (snakeTarget !== undefined) {
    return { number, kind: 'snake-head', target: snakeTarget };
  }
  const ladderTarget = board.ladders[number];
  if (ladderTarget !== undefined) {
    return { number, kind: 'ladder-bottom', target: ladderTarget };
  }
  return { number, kind: 'plain' };
}

/**
 * Urutan kotak papan untuk rendering CSS grid.
 * Mengembalikan nomor kotak dalam urutan visual: baris paling atas (kotak 100)
 * lebih dulu, lalu turun ke kotak 1 di kiri-bawah. Tiap baris zig-zag
 * (boustrophedon) seperti papan ular tangga fisik.
 */
export function boardOrder(size: number = CLASSIC_BOARD.size): number[] {
  const rows: number[][] = [];
  for (let start = 1; start <= size; start += 10) {
    const row = Array.from({ length: Math.min(10, size - start + 1) }, (_, i) => start + i);
    const leftToRight = Math.floor((start - 1) / 10) % 2 === 0;
    rows.push(leftToRight ? row : row.reverse());
  }
  return rows.reverse().flat();
}
