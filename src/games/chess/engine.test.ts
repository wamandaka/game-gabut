import { describe, expect, it } from 'vitest';
import {
  boardMatrix,
  createChessState,
  chessReducer,
  evaluateFen,
  isThreefoldRepetition,
  legalMovesFrom,
  positionKey,
} from './engine';
import type { ChessState, InitChessOptions } from './types';

const PLAYERS: InitChessOptions['players'] = [
  { uid: 'white', displayName: 'Putih', color: 'w', seat: 0 },
  { uid: 'black', displayName: 'Hitam', color: 'b', seat: 1 },
];

const NOW = '2026-01-01T00:00:00.000Z';

function init(overrides: Partial<InitChessOptions> = {}): ChessState {
  return createChessState({
    players: PLAYERS,
    now: NOW,
    actorUid: 'white',
    ...overrides,
  });
}

function move(state: ChessState, uid: string, from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') {
  return chessReducer(state, { type: 'move', uid, from, to, ...(promotion ? { promotion } : {}) }, {
    players: PLAYERS,
    now: NOW,
  });
}

function playSan(state: ChessState, sans: string[]): ChessState {
  let current = state;
  sans.forEach((san, index) => {
    const uid = index % 2 === 0 ? 'white' : 'black';
    const result = chessReducer(current, { type: 'moveSan', uid, san }, { players: PLAYERS, now: NOW });
    if (!result.ok) throw new Error(`Langkah ${san} gagal: ${result.message}`);
    current = result.state;
  });
  return current;
}

describe('createChessState', () => {
  it('membuat state awal dengan FEN posisi awal dan giliran putih', () => {
    const state = init();
    expect(state.gameType).toBe('chess');
    expect(state.status).toBe('playing');
    expect(state.turn).toBe('w');
    expect(state.currentTurnUid).toBe('white');
    expect(state.fen).toContain('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
    expect(state.version).toBe(1);
    expect(state.players).toHaveLength(2);
  });

  it('menolak konfigurasi tanpa pasangan putih dan hitam', () => {
    expect(() =>
      createChessState({
        players: [PLAYERS[0]!],
        now: NOW,
        actorUid: 'white',
      }),
    ).toThrow();
  });
});

describe('validasi langkah dasar', () => {
  it('langkah pembuka legal diterima dan menaikkan version', () => {
    const result = move(init(), 'white', 'e2', 'e4');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.history).toEqual(['e4']);
    expect(result.state.currentTurnUid).toBe('black');
    expect(result.state.version).toBe(2);
  });

  it('langkah ilegal menghasilkan error dan tidak mengubah state', () => {
    const before = init();
    const result = move(before, 'white', 'e2', 'e5');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('illegal-move');
    expect(before.fen).toBe(init().fen);
    expect(before.history).toEqual([]);
  });

  it('langkah yang membuat raja sendiri skak ditolak', () => {
    // Bishop putih e2 di-pin oleh benteng hitam e8 terhadap raja putih e1.
    const startFen = '4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1';
    const before = init({ startFen });
    const illegal = move(before, 'white', 'e2', 'd3');
    expect(illegal.ok).toBe(false);
    if (illegal.ok) return;
    expect(illegal.code).toBe('illegal-move');
    expect(before.fen).toBe(startFen);
  });

  it('pemain tidak boleh bergerak di luar gilirannya', () => {
    const result = move(init(), 'black', 'e7', 'e5');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('not-your-turn');
  });

  it('uid yang tidak dikenal ditolak', () => {
    const result = move(init(), 'intruder', 'e2', 'e4');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('unknown-player');
  });

  it('legalMovesFrom hanya mengembalikan langkah valid', () => {
    const moves = legalMovesFrom(init().fen, 'e2');
    const targets = moves.map((m) => m.to).sort();
    expect(targets).toEqual(['e3', 'e4']);
  });
});

describe('en passant', () => {
  it('pion dapat menangkap en passant', () => {
    let state = init();
    state = playSan(state, ['e4', 'a6', 'e5', 'd5']);
    const result = move(state, 'white', 'e5', 'd6');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.history.at(-1)).toBe('exd6');
    expect(result.state.fen).not.toContain(' d6');
  });

  it('en passant tidak tersedia setelah giliran berlalu', () => {
    let state = init();
    state = playSan(state, ['e4', 'a6', 'e5', 'd5', 'a3', 'a5']);
    const late = move(state, 'white', 'e5', 'd6');
    expect(late.ok).toBe(false);
  });
});

describe('castling', () => {
  it('castling sisi raja (O-O) legal setelah jalur bebas', () => {
    let state = init();
    state = playSan(state, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']);
    expect(state.history.at(-1)).toBe('O-O');
    expect(state.fen.split(' ')[2]).not.toContain('K');
  });

  it('castling sisi menteri (O-O-O) legal', () => {
    let state = init();
    state = playSan(state, ['d4', 'd5', 'Nc3', 'Nc6', 'Bf4', 'Bf5', 'Qd2', 'Qd7', 'O-O-O']);
    expect(state.history.at(-1)).toBe('O-O-O');
    expect(state.fen.split(' ')[2]).not.toContain('Q');
  });

  it('castling ditolak saat raja sudah bergerak', () => {
    let state = init();
    state = playSan(state, ['e4', 'e5', 'Ke2', 'Nc6', 'Ke1', 'Nf6']);
    const result = move(state, 'white', 'e1', 'g1');
    expect(result.ok).toBe(false);
  });

  it('castling ditolak saat ada bidak di antara raja dan benteng', () => {
    let state = init();
    state = playSan(state, ['e4', 'e5', 'Nf3', 'Nc6']);
    // Bishop f1 masih menghalangi raja melalui f1 menuju g1.
    const result = move(state, 'white', 'e1', 'g1');
    expect(result.ok).toBe(false);
  });
});

describe('promosi pion', () => {
  it('promosi ke ratu berhasil dan dicatat di moveLog', () => {
    const startFen = '8/P7/8/8/8/8/8/k1K5 w - - 0 1';
    const state = init({ startFen });
    const result = move(state, 'white', 'a7', 'a8', 'q');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.moveLog.at(-1)?.promotion).toBe('q');
    expect(result.state.fen.startsWith('Q7')).toBe(true);
  });

  it('promosi ke kuda tersedia', () => {
    const startFen = '8/P7/8/8/8/8/8/k1K5 w - - 0 1';
    const result = move(init({ startFen }), 'white', 'a7', 'a8', 'n');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.fen.startsWith('N7')).toBe(true);
  });

  it('promosi wajib eksplisit untuk pion yang mencapai baris akhir', () => {
    const startFen = '8/P7/8/8/8/8/8/k1K5 w - - 0 1';
    const result = move(init({ startFen }), 'white', 'a7', 'a8');
    // chess.js menolak langkah tanpa promotion.
    expect(result.ok).toBe(false);
  });
});

describe('deteksi akhir permainan', () => {
  it('skakmat Fool\'s Mate terdeteksi dengan benar', () => {
    const state = playSan(init(), ['f3', 'e5', 'g4', 'Qh4#']);
    expect(state.status).toBe('finished');
    expect(state.result?.outcome).toBe('win');
    expect(state.result?.reason).toBe('checkmate');
    expect(state.result?.winnerUids).toEqual(['black']);
    expect(state.inCheck).toBe(true);
  });

  it('skakmat Scholar\'s Mate terdeteksi', () => {
    const state = playSan(init(), ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
    expect(state.status).toBe('finished');
    expect(state.result?.reason).toBe('checkmate');
    expect(state.result?.winnerUids).toEqual(['white']);
  });

  it('stalemate memberi hasil seri', () => {
    // Raja hitam a8 terjepit oleh Raja putih b6 + Ratu putih yang mendarat di c7.
    const startFen = 'k7/8/1K6/8/8/8/8/2Q5 w - - 0 1';
    const state = init({ startFen });
    const result = move(state, 'white', 'c1', 'c7');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe('finished');
    expect(result.state.result?.outcome).toBe('draw');
    expect(result.state.result?.reason).toBe('stalemate');
  });

  it('insufficient material (raja vs raja) adalah seri', () => {
    const evalResult = evaluateFen('8/8/8/4k3/8/8/8/4K3 w - - 0 1');
    expect(evalResult.isInsufficientMaterial).toBe(true);
  });

  it('threefold repetition menghasilkan seri', () => {
    const state = playSan(init(), ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);
    expect(isThreefoldRepetition(state.repetition, positionKey(state.fen))).toBe(true);
    expect(state.status).toBe('finished');
    expect(state.result?.outcome).toBe('draw');
    expect(state.result?.reason).toBe('threefold-repetition');
  });

  it('fifty-move rule menghasilkan seri', () => {
    const startFen = '8/8/8/8/8/8/8/k1K5 w - - 99 80';
    const result = move(init({ startFen }), 'white', 'c1', 'c2');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe('finished');
    expect(result.state.result?.reason).toBe('fifty-move-rule');
  });
});

describe('resign', () => {
  it('resignasi menghasilkan kemenangan lawan', () => {
    const result = chessReducer(init(), { type: 'resign', uid: 'white' }, { players: PLAYERS, now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe('finished');
    expect(result.state.result?.reason).toBe('resignation');
    expect(result.state.result?.winnerUids).toEqual(['black']);
  });

  it('setelah permainan selesai, aksi ditolak', () => {
    const finished = playSan(init(), ['f3', 'e5', 'g4', 'Qh4#']);
    const result = move(finished, 'white', 'a2', 'a3');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('game-over');
  });
});

describe('boardMatrix — nama kotak untuk UI', () => {
  it('setiap sel punya nama kotak yang benar sesuai posisi baris/kolom', () => {
    const matrix = boardMatrix(init().fen);
    expect(matrix).toHaveLength(8);
    expect(matrix[0]![0]!.square).toBe('a8');
    expect(matrix[0]![7]!.square).toBe('h8');
    expect(matrix[7]![0]!.square).toBe('a1');
    expect(matrix[7]![7]!.square).toBe('h1');
    for (const row of matrix) {
      for (const cell of row) {
        expect(cell.square).toMatch(/^[a-h][1-8]$/);
      }
    }
    expect(new Set(matrix.flat().map((c) => c.square)).size).toBe(64);
  });

  it('kotak KOSONG tetap punya nama kotak (regresi: pion tidak bisa bergerak)', () => {
    // chess.js.board() mengembalikan null untuk kotak kosong, sehingga nama
    // kotaknya hilang. Tanpa nama, klik kotak tujuan tidak pernah cocok dengan
    // target legal dan langkah dibatalkan.
    const matrix = boardMatrix('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    const cells = matrix.flat();
    const empty = cells.filter((c) => c.type === null);
    expect(empty).toHaveLength(62);
    for (const cell of empty) {
      expect(cell.square).toMatch(/^[a-h][1-8]$/);
    }
  });

  it('kotak berisi bidak juga bernama benar', () => {
    const matrix = boardMatrix('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    const kings = matrix.flat().filter((c) => c.type === 'k');
    expect(kings.map((c) => c.square).sort()).toEqual(['e1', 'e8']);
    expect(kings.find((c) => c.square === 'e1')!.color).toBe('w');
    expect(kings.find((c) => c.square === 'e8')!.color).toBe('b');
  });
});

describe('immutabilitas reducer', () => {
  it('state asli tidak berubah setelah langkah', () => {
    const before = init();
    const snapshot = structuredClone(before);
    move(before, 'white', 'e2', 'e4');
    expect(before).toEqual(snapshot);
  });
});
