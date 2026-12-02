import { describe, expect, it } from 'vitest';
import {
  CLASSIC_BOARD,
  createSnakesState,
  resolveLanding,
  rollDice,
  snakesReducer,
  type SnakesState,
} from './engine';
import { boardOrder, describeSquare } from './boardConfig';

const NOW = '2026-01-01T00:00:00.000Z';

function init(playerCount = 2): SnakesState {
  const players = Array.from({ length: playerCount }, (_, i) => ({
    uid: `p${i}`,
    displayName: `P${i}`,
    seat: i,
  }));
  return createSnakesState({ players, now: NOW, actorUid: players[0]!.uid });
}

function apply(state: SnakesState, uid: string, dice: number) {
  return snakesReducer(state, { type: 'move', uid, dice }, { now: NOW });
}

function mustApply(state: SnakesState, uid: string, dice: number): SnakesState {
  const result = apply(state, uid, dice);
  if (!result.ok) throw new Error(result.message);
  return result.state;
}

describe('createSnakesState', () => {
  it('memulai permainan dengan semua bidak di kotak 0 dan giliran pemain pertama', () => {
    const state = init(3);
    expect(state.status).toBe('playing');
    expect(state.players).toHaveLength(3);
    expect(state.players.every((p) => p.position === 0)).toBe(true);
    expect(state.currentTurnUid).toBe('p0');
    expect(state.awaitingRoll).toBe(true);
    expect(state.version).toBe(1);
  });

  it('menolak kurang dari 2 pemain', () => {
    expect(() =>
      createSnakesState({ players: [{ uid: 'a', displayName: 'A', seat: 0 }], now: NOW, actorUid: 'a' }),
    ).toThrow();
  });

  it('mengurutkan pemain berdasarkan seat', () => {
    const state = createSnakesState({
      players: [
        { uid: 'z', displayName: 'Z', seat: 2 },
        { uid: 'a', displayName: 'A', seat: 0 },
        { uid: 'm', displayName: 'M', seat: 1 },
      ],
      now: NOW,
      actorUid: 'a',
    });
    expect(state.players.map((p) => p.uid)).toEqual(['a', 'm', 'z']);
  });
});

describe('resolveLanding — efek ular/tangga berantai', () => {
  it('tangga memindahkan bidak ke puncak', () => {
    const result = resolveLanding(4, CLASSIC_BOARD);
    expect(result.finalSquare).toBe(14);
    expect(result.effect).toBe('ladder');
  });

  it('ular memindahkan bidak ke ekor', () => {
    const result = resolveLanding(16, CLASSIC_BOARD);
    expect(result.finalSquare).toBe(6);
    expect(result.effect).toBe('snake');
  });

  it('efek berantai diterapkan sampai tidak ada ular/tangga lagi', () => {
    // 80 -> 100 (tangga). Kotak 100 adalah finis, tidak ada efek lanjutan.
    const result = resolveLanding(80, CLASSIC_BOARD);
    expect(result.trail).toEqual([80, 100]);
    expect(result.finalSquare).toBe(100);
  });

  it('menghentikan rantai jika terjadi siklus (guard loop)', () => {
    const cyclic = { size: 100, snakes: { 2: 1 }, ladders: { 1: 2 } };
    const result = resolveLanding(1, cyclic);
    expect(result.trail.length).toBeLessThanOrEqual(3);
    expect([1, 2]).toContain(result.finalSquare);
  });

  it('kotak polos tidak bergerak', () => {
    const result = resolveLanding(30, CLASSIC_BOARD);
    expect(result.finalSquare).toBe(30);
    expect(result.effect).toBe('none');
  });
});

describe('applyMove — perpindahan bidak', () => {
  it('menerima input dadu dan menghasilkan posisi akhir setelah efek', () => {
    const state = init();
    const result = apply(state, 'p0', 4);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 0 + 4 = 4, lalu tangga 4 -> 14.
    expect(result.state.players[0]!.position).toBe(14);
    expect(result.state.lastEvent?.effect).toBe('ladder');
    expect(result.state.lastDice).toBe(4);
    expect(result.state.turnIndex).toBe(1);
  });

  it('mendarat di kepala ular menurunkan bidak', () => {
    const base = init();
    const state: SnakesState = {
      ...base,
      players: base.players.map((p) => (p.uid === 'p0' ? { ...p, position: 9 } : p)),
    };
    // 9 + 7 tidak valid; pakai posisi 10 lalu lempar 6 -> mendarat di 16 (kepala ular) -> 6.
    const positioned: SnakesState = {
      ...state,
      players: state.players.map((p) => (p.uid === 'p0' ? { ...p, position: 10 } : p)),
    };
    const result = apply(positioned, 'p0', 6);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.position).toBe(6);
    expect(result.state.lastEvent?.effect).toBe('snake');
  });

  it('menolak nilai dadu di luar 1..6', () => {
    const state = init();
    for (const dice of [0, 7, -1, 2.5]) {
      const result = apply(state, 'p0', dice);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.code).toBe('invalid-dice');
    }
  });

  it('menolak aksi dari pemain yang bukan gilirannya', () => {
    const state = init();
    const result = apply(state, 'p1', 3);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('not-your-turn');
  });

  it('mendarat tepat di kepala ular pada kotak terakhir-area memicu efek turun', () => {
    // Bangun posisi manual: p0 di 15, lalu lempar 1 -> mendarat di 16 (kepala ular) -> 6.
    const state: SnakesState = {
      ...init(),
      players: init().players.map((p) => (p.uid === 'p0' ? { ...p, position: 15 } : p)),
    };
    const result = apply(state, 'p0', 1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.position).toBe(6);
    expect(result.state.lastEvent?.effect).toBe('snake');
    expect(result.state.lastEvent?.landed).toBe(16);
    expect(result.state.lastEvent?.to).toBe(6);
  });
});

describe('aturan angka melebihi kotak akhir', () => {
  it('angka dadu melebihi sisa langkah ke kotak 100 menyebabkan bidak tidak bergerak', () => {
    const base = init();
    const state: SnakesState = {
      ...base,
      players: base.players.map((p) => (p.uid === 'p0' ? { ...p, position: 97 } : p)),
    };
    // 97 + 4 = 101 > 100 -> bidak tetap di 97.
    const result = apply(state, 'p0', 4);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.position).toBe(97);
    expect(result.state.lastEvent?.overshoot).toBe(true);
    expect(result.state.lastEvent?.moved).toBe(false);
    expect(result.state.status).toBe('playing');
    expect(result.state.currentTurnUid).toBe('p1');
  });

  it('mendarat tepat di kotak 100 memenangkan permainan', () => {
    const base = init();
    const state: SnakesState = {
      ...base,
      players: base.players.map((p) => (p.uid === 'p0' ? { ...p, position: 96 } : p)),
    };
    const result = apply(state, 'p0', 4);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.position).toBe(100);
    expect(result.state.status).toBe('finished');
    expect(result.state.result?.winnerUids).toEqual(['p0']);
    expect(result.state.result?.reason).toBe('reached-finish');
  });

  it('mendarat di 100 via tangga (80 -> 100) juga memenangkan permainan', () => {
    const base = init();
    const state: SnakesState = {
      ...base,
      players: base.players.map((p) => (p.uid === 'p0' ? { ...p, position: 78 } : p)),
    };
    const result = apply(state, 'p0', 2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.position).toBe(100);
    expect(result.state.result?.winnerUids).toEqual(['p0']);
  });
});

describe('giliran berputar dan kemenangan terkunci', () => {
  it('giliran berputar sesuai jumlah pemain', () => {
    let state = init(4);
    expect(state.currentTurnUid).toBe('p0');
    state = mustApply(state, 'p0', 1);
    expect(state.currentTurnUid).toBe('p1');
    state = mustApply(state, 'p1', 1);
    expect(state.currentTurnUid).toBe('p2');
    state = mustApply(state, 'p2', 1);
    expect(state.currentTurnUid).toBe('p3');
    state = mustApply(state, 'p3', 1);
    expect(state.currentTurnUid).toBe('p0');
  });

  it('giliran melompat ke pemain berikutnya saat bidak tidak bergerak (overshoot)', () => {
    const base = init(3);
    let state: SnakesState = {
      ...base,
      players: base.players.map((p) => (p.uid === 'p0' ? { ...p, position: 99 } : p)),
    };
    state = mustApply(state, 'p0', 3); // overshoot, tetap di 99
    expect(state.players[0]!.position).toBe(99);
    expect(state.currentTurnUid).toBe('p1');
    state = mustApply(state, 'p1', 1);
    expect(state.currentTurnUid).toBe('p2');
  });

  it('kemenangan dikunci setelah satu pemain mencapai kotak akhir', () => {
    const base = init(3);
    const state: SnakesState = {
      ...base,
      players: base.players.map((p) => (p.uid === 'p1' ? { ...p, position: 99 } : p)),
      currentTurnUid: 'p1',
    };
    const won = mustApply(state, 'p1', 1);
    expect(won.status).toBe('finished');
    expect(won.result?.winnerUids).toEqual(['p1']);
    expect(won.currentTurnUid).toBeNull();

    // Aksi berikutnya harus ditolak.
    const after = apply(won, 'p0', 2);
    expect(after.ok).toBe(false);
    if (after.ok) return;
    expect(after.code).toBe('game-over');
  });

  it('setelah menang, finishOrder mencatat pemenang lebih dulu', () => {
    const base = init(2);
    const state: SnakesState = {
      ...base,
      players: base.players.map((p) => (p.uid === 'p1' ? { ...p, position: 97 } : p)),
      currentTurnUid: 'p1',
    };
    const won = mustApply(state, 'p1', 3);
    expect(won.finishOrder).toEqual(['p1']);
  });

  it('resignasi menghasilkan kemenangan lawan', () => {
    const state = init(3);
    const result = snakesReducer(state, { type: 'resign', uid: 'p0' }, { now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.result?.winnerUids).toEqual(['p1', 'p2']);
  });
});

describe('immutabilitas dan dadu', () => {
  it('reducer tidak memutasi state masukan', () => {
    const before = init();
    const snapshot = structuredClone(before);
    apply(before, 'p0', 3);
    expect(before).toEqual(snapshot);
  });

  it('rollDice menghasilkan nilai 1..6 dan menghormati rng yang disuntik', () => {
    expect(rollDice(() => 0)).toBe(1);
    expect(rollDice(() => 0.9999)).toBe(6);
    for (let i = 0; i < 200; i += 1) {
      const value = rollDice();
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(6);
    }
  });
});

describe('konfigurasi papan', () => {
  it('papan klasik memiliki 100 kotak tanpa tabrakan ular/tangga', () => {
    expect(CLASSIC_BOARD.size).toBe(100);
    for (const [from, to] of Object.entries(CLASSIC_BOARD.ladders)) {
      expect(Number(from)).toBeLessThan(to);
      expect(CLASSIC_BOARD.snakes[Number(from)]).toBeUndefined();
    }
    for (const [from, to] of Object.entries(CLASSIC_BOARD.snakes)) {
      expect(Number(from)).toBeGreaterThan(to);
      expect(CLASSIC_BOARD.ladders[Number(from)]).toBeUndefined();
    }
  });

  it('boardOrder mengembalikan 100 kotak unik dalam pola zig-zag', () => {
    const order = boardOrder();
    expect(order).toHaveLength(100);
    expect(new Set(order).size).toBe(100);
    expect(order[0]).toBe(100);
    expect(order.at(-1)).toBe(10);
    expect(order[10]).toBe(81);
  });

  it('describeSquare mengenali jenis kotak', () => {
    expect(describeSquare(100).kind).toBe('finish');
    expect(describeSquare(16).kind).toBe('snake-head');
    expect(describeSquare(4).kind).toBe('ladder-bottom');
    expect(describeSquare(30).kind).toBe('plain');
    expect(describeSquare(4).target).toBe(14);
  });
});
