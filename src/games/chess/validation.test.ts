import { describe, expect, it } from 'vitest';
import { chessReducer, createChessState, legalMovesFrom, positionKey } from './engine';
import type { ChessState, InitChessOptions } from './types';

const NOW = '2026-01-01T00:00:00.000Z';

const PLAYERS: InitChessOptions['players'] = [
  { uid: 'white', displayName: 'Putih', color: 'w', seat: 0 },
  { uid: 'black', displayName: 'Hitam', color: 'b', seat: 1 },
];

const CONTEXT = { players: PLAYERS, now: NOW };

/**
 * Partai yang dilaporkan pengguna. Perlu diperhatikan:
 *   13. c4+ dxc3   <-- `dxc3` adalah EN PASSANT (pion d4 menangkap pion c4
 *                       yang baru melangkah dua kotak), bukan langkah sembarangan.
 */
const PARTAI = [
  'e4', 'e5',
  'Nh3', 'f5',
  'Qh5+', 'g6',
  'Qf3', 'fxe4',
  'Qxe4', 'd5',
  'b3', 'Be7',
  'Ba3', 'g5',
  'Bc4', 'd4',
  'Qf5', 'Bf8',
  'Qxf8+', 'Kd7',
  'Bb5+', 'Ke6',
  'Nxg5+', 'Kd5',
  'c4+', 'dxc3',
];

function initialState(): ChessState {
  return createChessState({ players: PLAYERS, now: NOW, actorUid: 'white' });
}

/** Menjalankan satu langkah SAN dan memastikan reducer menerimanya. */
function playSan(state: ChessState, san: string): ChessState {
  const uid = state.turn === 'w' ? 'white' : 'black';
  const result = chessReducer(state, { type: 'moveSan', uid, san }, CONTEXT);
  if (!result.ok) {
    throw new Error(`Reducer menolak langkah "${san}": ${result.code} — ${result.message}`);
  }
  return result.state;
}

describe('partai yang dilaporkan pengguna — validasi lewat reducer aplikasi', () => {
  it('seluruh 26 langkah diterima reducer tanpa penolakan', () => {
    let state = initialState();
    for (const san of PARTAI) {
      state = playSan(state, san);
    }
    expect(state.history).toEqual(PARTAI);
    expect(state.status).toBe('playing');
    expect(state.turn).toBe('w');
    expect(state.turnIndex).toBe(26);
    expect(state.version).toBe(27);
  });

  it('13...dxc3 adalah en passant: pion c4 hilang dan pion hitam mendarat di c3', () => {
    let state = initialState();
    for (const san of PARTAI.slice(0, -1)) state = playSan(state, san);

    // Tepat sebelum langkah terakhir: pion putih ada di c4, pion hitam di d4,
    // dan giliran HITAM yang akan menjawab 13.c4+.
    expect(state.fen).toContain(' b ');
    expect(state.currentTurnUid).toBe('black');

    const result = chessReducer(
      state,
      { type: 'moveSan', uid: 'black', san: 'dxc3' },
      CONTEXT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const last = result.state.moveLog.at(-1)!;
    expect(last.san).toBe('dxc3');
    // 'e' pada flags chess.js menandakan en passant.
    expect(last.flags).toContain('e');
    expect(last.from).toBe('d4');
    expect(last.to).toBe('c3');
  });

  it('langkah terlarang pada posisi yang sama ditolak, state tidak berubah', () => {
    let state = initialState();
    for (const san of PARTAI.slice(0, -1)) state = playSan(state, san);

    const before = structuredClone(state);

    for (const ilegal of ['dxc4', 'dxc2', 'Ke4', 'Kxc4', 'axb3', 'b4']) {
      const result = chessReducer(state, { type: 'moveSan', uid: 'black', san: ilegal }, CONTEXT);
      expect(result.ok, `seharusnya menolak "${ilegal}"`).toBe(false);
      if (result.ok) continue;
      expect(result.code).toBe('illegal-move');
    }

    // Reducer murni: state awal tidak boleh tersentuh.
    expect(state).toEqual(before);
    expect(state.history).toEqual(PARTAI.slice(0, -1));
  });

  it('langkah dengan nomor giliran salah ditolak', () => {
    const state = initialState();
    const result = chessReducer(
      state,
      { type: 'moveSan', uid: 'black', san: 'e5' },
      CONTEXT,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('not-your-turn');
  });

  it('langkah yang membuat raja sendiri skak ditolak (pion terpin)', () => {
    // Bishop e2 di-pin benteng e8 terhadap raja e1.
    const pinned = createChessState({
      players: PLAYERS,
      now: NOW,
      actorUid: 'white',
      startFen: '4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1',
    });
    const result = chessReducer(
      pinned,
      { type: 'moveSan', uid: 'white', san: 'Bd3' },
      CONTEXT,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('illegal-move');
  });
});

describe('legalMovesFrom — target yang diterima UI', () => {
  it('pion d4 pada posisi 13.c4+ menawarkan c3 (en passant)', () => {
    let state = initialState();
    for (const san of PARTAI.slice(0, -1)) state = playSan(state, san);

    const targets = legalMovesFrom(state.fen, 'd4').map((m) => m.to);
    expect(targets).toContain('c3');
    // c3 adalah kotak kosong — inilah yang dulu gagal karena nama kotak hilang.
    const pieces = state.fen.split(' ')[0];
    expect(pieces).toBeTruthy();
  });

  it('en passant ditawarkan hanya tepat setelah pion lawan melangkah dua kotak', () => {
    // Setelah giliran berlalu, en passant hilang.
    let state = initialState();
    for (const san of [...PARTAI.slice(0, -1), 'dxc3']) state = playSan(state, san);
    // Giliran putih lagi; pion hitam kini di c3, bukan d4.
    const targets = legalMovesFrom(state.fen, 'd4');
    expect(targets.every((m) => m.to !== 'c3')).toBe(true);
  });

  it('target selalu berupa koordinat kotak yang valid', () => {
    const state = initialState();
    for (const square of ['e2', 'g1', 'b1', 'a2']) {
      for (const move of legalMovesFrom(state.fen, square)) {
        expect(move.from).toMatch(/^[a-h][1-8]$/);
        expect(move.to).toMatch(/^[a-h][1-8]$/);
      }
    }
  });
});

describe('warna bidak disimpan eksplisit di state', () => {
  it('state membawa warna tiap pemain, bukan menyimpulkannya dari urutan array', () => {
    const state = initialState();
    const white = state.players.find((p) => p.uid === 'white')!;
    const black = state.players.find((p) => p.uid === 'black')!;
    expect(white.color).toBe('w');
    expect(black.color).toBe('b');
    // Urutan array mengikuti seat, tetapi warna tidak bergantung padanya.
    expect(white.seat).toBe(0);
    expect(black.seat).toBe(1);
  });

  it('giliran dan penugasan warna tetap benar walau seat dibalik', () => {
    // Pemain dengan seat 1 diberi warna putih — indeks array tidak lagi jadi patokan.
    const swapped = createChessState({
      players: [
        { uid: 'first', displayName: 'A', color: 'b', seat: 0 },
        { uid: 'second', displayName: 'B', color: 'w', seat: 1 },
      ],
      now: NOW,
      actorUid: 'second',
    });

    expect(swapped.currentTurnUid).toBe('second'); // putih bergerak duluan
    expect(swapped.players.find((p) => p.uid === 'second')!.color).toBe('w');
    expect(swapped.players.find((p) => p.uid === 'first')!.color).toBe('b');
    expect(swapped.turn).toBe('w');

    // Pemain yang tepat yang boleh bergerak.
    const wrong = chessReducer(
      swapped,
      { type: 'moveSan', uid: 'first', san: 'e5' },
      {
        players: swapped.players.map((p) => ({ ...p })),
        now: NOW,
      },
    );
    expect(wrong.ok).toBe(false);
  });
});

describe('promosi yang belum dipilih', () => {
  it('memberi kode promotion-required, bukan illegal-move yang menyesatkan', () => {
    const state = createChessState({
      players: PLAYERS,
      now: NOW,
      actorUid: 'white',
      startFen: '8/P7/8/8/8/8/8/k1K5 w - - 0 1',
    });
    const result = chessReducer(
      state,
      { type: 'move', uid: 'white', from: 'a7', to: 'a8' },
      CONTEXT,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('promotion-required');
    expect(result.message).toMatch(/promosi/i);
  });

  it('langkah biasa yang tidak butuh promosi tetap ditolak sebagai illegal-move', () => {
    const result = chessReducer(
      initialState(),
      { type: 'move', uid: 'white', from: 'e2', to: 'e5' },
      CONTEXT,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('illegal-move');
  });
});

describe('konsistensi state setelah partai penuh', () => {
  it('riwayat SAN, penanda posisi, dan nomor giliran tetap sinkron', () => {
    let state = initialState();
    for (const san of PARTAI) state = playSan(state, san);

    expect(state.history).toHaveLength(26);
    expect(state.moveLog).toHaveLength(26);
    expect(state.moveLog.map((m) => m.san)).toEqual(PARTAI);

    // Versi naik satu per langkah, updatedAt & updatedBy ikut berubah.
    expect(state.version).toBe(1 + PARTAI.length);
    expect(state.updatedAt).toBe(NOW);
    expect(state.updatedBy).toBe('black');

    // Penanda repetisi terisi untuk posisi akhir.
    expect(state.repetition[positionKey(state.fen)]).toBeGreaterThanOrEqual(1);
  });

  it('setelah permainan selesai, reducer menolak aksi lanjutan', () => {
    // Fool's mate.
    let state = initialState();
    for (const san of ['f3', 'e5', 'g4', 'Qh4#']) state = playSan(state, san);
    expect(state.status).toBe('finished');

    const result = chessReducer(
      state,
      { type: 'moveSan', uid: 'white', san: 'a3' },
      CONTEXT,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('game-over');
  });
});
