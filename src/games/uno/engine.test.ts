import { describe, expect, it } from 'vitest';
import type { ActionResult } from '@/types/game';
import {
  createDeck,
  deckComposition,
  describeCard,
  isCardPlayable,
  isWild,
  shuffle,
  type UnoCard,
  type UnoColor,
} from './cards';
import {
  canPlayCard,
  canPlayDrawFour,
  createUnoState,
  handPoints,
  redactForPlayer,
  unoReducer,
  type UnoState,
} from './engine';

const NOW = '2026-01-01T00:00:00.000Z';

/** PRNG deterministik (mulberry32) untuk pengacakan yang bisa direproduksi. */
function seededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function init(playerCount = 2, rng: () => number = seededRng(42)): UnoState {
  const players = Array.from({ length: playerCount }, (_, i) => ({
    uid: `p${i}`,
    displayName: `P${i}`,
    seat: i,
  }));
  return createUnoState({ players, now: NOW, actorUid: 'p0', rng });
}

function withHands(state: UnoState, hands: Record<string, UnoCard[]>): UnoState {
  return {
    ...state,
    players: state.players.map((p) =>
      hands[p.uid] ? { ...p, hand: structuredClone(hands[p.uid]!) } : p,
    ),
  };
}

function num(color: UnoColor, value: number, id = `n-${color}-${value}-${Math.random()}`): UnoCard {
  return { id, kind: 'number', color, value };
}

function wildFour(id = `w4-${Math.random()}`): UnoCard {
  return { id, kind: 'wild-draw-four' };
}

function wild(id = `w-${Math.random()}`): UnoCard {
  return { id, kind: 'wild' };
}

function play(state: UnoState, uid: string, cardIndex: number, chosenColor?: UnoColor) {
  return unoReducer(
    state,
    { type: 'play', uid, cardIndex, ...(chosenColor ? { chosenColor } : {}) },
    { now: NOW, rng: seededRng(7) },
  );
}

function must(result: ActionResult<UnoState>): UnoState {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result.state;
}

describe('dek UNO', () => {
  it('dek awal berisi tepat 108 kartu', () => {
    const deck = createDeck();
    const comp = deckComposition(deck);
    expect(comp.total).toBe(108);
    expect(comp.wild).toBe(4);
    expect(comp.wildDrawFour).toBe(4);
    expect(comp.byColor.red).toBe(25);
    expect(comp.byColor.yellow).toBe(25);
    expect(comp.byColor.green).toBe(25);
    expect(comp.byColor.blue).toBe(25);
  });

  it('setiap warna punya satu kartu 0 dan dua kartu 1-9', () => {
    const deck = createDeck();
    for (const color of ['red', 'yellow', 'green', 'blue'] as const) {
      const numbers = deck.filter((c) => c.kind === 'number' && c.color === color);
      expect(numbers.filter((c) => c.kind === 'number' && c.value === 0)).toHaveLength(1);
      for (let v = 1; v <= 9; v += 1) {
        expect(numbers.filter((c) => c.kind === 'number' && c.value === v)).toHaveLength(2);
      }
    }
  });

  it('setiap warna punya dua Skip, dua Reverse, dan dua Draw Two', () => {
    const deck = createDeck();
    for (const color of ['red', 'yellow', 'green', 'blue'] as const) {
      expect(deck.filter((c) => c.kind === 'skip' && c.color === color)).toHaveLength(2);
      expect(deck.filter((c) => c.kind === 'reverse' && c.color === color)).toHaveLength(2);
      expect(deck.filter((c) => c.kind === 'draw-two' && c.color === color)).toHaveLength(2);
    }
  });

  it('setiap kartu punya id unik', () => {
    const ids = new Set(createDeck().map((c) => c.id));
    expect(ids.size).toBe(108);
  });

  it('shuffle tidak mengubah isi koleksi', () => {
    const deck = createDeck();
    const shuffled = shuffle(deck, seededRng(3));
    expect(shuffled).toHaveLength(108);
    expect(new Set(shuffled.map((c) => c.id)).size).toBe(108);
  });

  it('describeCard memberi label yang terbaca', () => {
    expect(describeCard(num('red', 7))).toBe('red 7');
    expect(describeCard(wild())).toBe('wild');
    expect(describeCard(wildFour())).toBe('wild draw four');
  });
});

describe('pembagian kartu', () => {
  it('membagikan 7 kartu per pemain dan menyisakan draw pile', () => {
    for (const count of [2, 3, 4, 6]) {
      const state = init(count);
      expect(state.players.every((p) => p.hand.length === 7)).toBe(true);
      // 108 - 1 kartu pembuka - 7 * jumlah pemain
      expect(state.drawPile.length).toBe(108 - 1 - 7 * count);
      expect(state.discardPile).toHaveLength(1);
    }
  });

  it('kartu pembuka selalu kartu bernomor dan warna aktif mengikutinya', () => {
    const state = init(2);
    const top = state.discardPile.at(-1)!;
    expect(top.kind).toBe('number');
    if (top.kind === 'number') {
      expect(state.activeColor).toBe(top.color);
    }
  });

  it('menolak jumlah pemain di luar rentang 2-6', () => {
    expect(() => init(1)).toThrow();
    expect(() => init(7)).toThrow();
  });
});

describe('aturan kecocokan kartu', () => {
  it('kartu berwarna sama selalu sah', () => {
    const state = init();
    const top = state.discardPile.at(-1)!;
    const topColor = state.activeColor;
    const shaped = withHands(state, { p0: [num(topColor, 3)] });
    expect(isCardPlayable(num(topColor, 3), top, topColor)).toBe(true);
    expect(canPlayCard(shaped, 'p0', 0)).toBe(true);
  });

  it('kartu bernomor sama dengan warna berbeda sah', () => {
    const top = num('red', 5);
    expect(isCardPlayable(num('blue', 5), top, 'red')).toBe(true);
    expect(isCardPlayable(num('blue', 6), top, 'red')).toBe(false);
  });

  it('kartu khusus dengan simbol sama sah meski warna berbeda', () => {
    const top: UnoCard = { id: 't', kind: 'skip', color: 'red' };
    expect(isCardPlayable({ id: 'x', kind: 'skip', color: 'green' }, top, 'red')).toBe(true);
    expect(isCardPlayable({ id: 'y', kind: 'reverse', color: 'green' }, top, 'red')).toBe(false);
  });

  it('kartu wild selalu sah', () => {
    const top = num('red', 5);
    expect(isCardPlayable(wild(), top, 'red')).toBe(true);
    expect(isCardPlayable(wildFour(), top, 'red')).toBe(true);
    expect(isWild(wild())).toBe(true);
    expect(isWild(num('red', 1))).toBe(false);
  });

  it('menolak kartu yang tidak cocok', () => {
    const state = init();
    const topColor = state.activeColor;
    const other = topColor === 'red' ? 'blue' : 'red';
    const shaped = withHands(state, { p0: [num(other, 3)] });
    const result = play(shaped, 'p0', 0);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('illegal-card');
  });
});

describe('Wild Draw Four — keabsahan dan penalti', () => {
  it('hanya sah jika pemain tidak memegang kartu berwarna aktif', () => {
    const state = init();
    const topColor = state.activeColor;

    const holding = withHands(state, { p0: [wildFour('a'), num(topColor, 2)] });
    expect(canPlayDrawFour(holding, 'p0').legal).toBe(false);

    const notHolding = withHands(state, {
      p0: [wildFour('b'), num(topColor === 'red' ? 'blue' : 'red', 2)],
    });
    expect(canPlayDrawFour(notHolding, 'p0').legal).toBe(true);
  });

  it('pelanggaran menghasilkan penalti: kartu ditolak, pelaku menarik 4 kartu, giliran dilewati', () => {
    const base = init();
    const topColor = base.activeColor;
    const offenderHand = [wildFour('bad'), num(topColor, 9)];
    const state = withHands(base, { p0: offenderHand });
    const before = state.players.find((p) => p.uid === 'p0')!.hand.length;

    const result = play(state, 'p0', 0, 'green');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const after = result.state.players.find((p) => p.uid === 'p0')!;
    // Kartu ditolak (tetap di tangan) + penalti tarik 4.
    expect(after.hand.some((c) => c.id === 'bad')).toBe(true);
    expect(after.hand.length).toBe(before + 4);
    expect(result.state.discardPile).toHaveLength(state.discardPile.length);
    expect(result.state.currentTurnUid).toBe('p1');
    expect(result.state.lastEvent?.type).toBe('draw-four-penalty');
    expect(result.state.log.some((e) => e.type === 'draw-four-penalty')).toBe(true);
    expect(result.state.version).toBeGreaterThan(state.version);
  });

  it('Wild Draw Four legal membuang kartu, memilih warna, dan membuat pemain berikutnya menarik 4', () => {
    const base = init();
    const topColor = base.activeColor;
    const other = topColor === 'red' ? 'blue' : 'red';
    const state = withHands(base, { p0: [wildFour('ok')], p1: [num(other, 1)] });

    const result = play(state, 'p0', 0, 'green');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.activeColor).toBe('green');
    expect(result.state.discardPile.at(-1)!.id).toBe('ok');
    expect(result.state.players[0]!.hand).toHaveLength(0);
    const p1 = result.state.players.find((p) => p.uid === 'p1')!;
    expect(p1.hand.length).toBe(1 + 4);
    expect(result.state.log.some((e) => e.type === 'draw-four-penalty')).toBe(true);
  });

  it('Wild Draw Four tanpa pilihan warna ditolak', () => {
    const base = init();
    const topColor = base.activeColor;
    const other = topColor === 'red' ? 'blue' : 'red';
    const state = withHands(base, { p0: [wildFour('x'), num(other, 8)] });
    const result = play(state, 'p0', 0);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('color-required');
  });
});

describe('kartu khusus', () => {
  it('Skip melewatkan giliran pemain berikutnya', () => {
    const base = init(3);
    const topColor = base.activeColor;
    const skipCard: UnoCard = { id: 'skip1', kind: 'skip', color: topColor };
    const state = withHands(base, { p0: [skipCard, num(topColor, 5)] });
    const result = play(state, 'p0', 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.currentTurnUid).toBe('p2');
  });

  it('Reverse membalik arah giliran', () => {
    const base = init(3);
    const topColor = base.activeColor;
    const reverseCard: UnoCard = { id: 'rev1', kind: 'reverse', color: topColor };
    const state = withHands(base, { p0: [reverseCard, num(topColor, 5)] });
    const result = play(state, 'p0', 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.direction).toBe(-1);
    expect(result.state.currentTurnUid).toBe('p2');
  });

  it('Reverse dengan 2 pemain berperilaku seperti Skip', () => {
    const base = init(2);
    const topColor = base.activeColor;
    const reverseCard: UnoCard = { id: 'rev2', kind: 'reverse', color: topColor };
    const state = withHands(base, { p0: [reverseCard, num(topColor, 5)] });
    const result = play(state, 'p0', 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.direction).toBe(-1);
    // Pemain berikutnya dilewati, giliran kembali ke p0.
    expect(result.state.currentTurnUid).toBe('p0');
  });

  it('Draw Two membuat pemain berikutnya menarik 2 kartu dan dilewati', () => {
    const base = init(3);
    const topColor = base.activeColor;
    const drawTwo: UnoCard = { id: 'd2', kind: 'draw-two', color: topColor };
    const state = withHands(base, {
      p0: [drawTwo, num(topColor, 6)],
      p1: [num(topColor, 4)],
    });
    const result = play(state, 'p0', 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[1]!.hand.length).toBe(3);
    expect(result.state.currentTurnUid).toBe('p2');
    expect(result.state.log.some((e) => e.type === 'draw-penalty')).toBe(true);
  });

  it('Wild mengganti warna aktif', () => {
    const base = init();
    const state = withHands(base, { p0: [wild('w1'), num(base.activeColor, 5)] });
    const result = play(state, 'p0', 0, 'yellow');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.activeColor).toBe('yellow');
    expect(result.state.status).toBe('playing');
  });
});

describe('teriakan UNO dan penalti', () => {
  it('bermain kartu hingga sisa satu memicu kewajiban teriak UNO', () => {
    const base = init();
    const topColor = base.activeColor;
    const state = withHands(base, { p0: [num(topColor, 1), num(topColor, 2)] });
    const result = play(state, 'p0', 1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.hand.length).toBe(1);
    expect(result.state.pendingUnoUid).toBe('p0');
    expect(result.state.players[0]!.unoCalled).toBe(false);
  });

  it('sayUno menandai pemain sudah meneriakkan', () => {
    const base = init();
    const topColor = base.activeColor;
    const state = withHands(base, { p0: [num(topColor, 1), num(topColor, 2)] });
    const afterPlay = must(play(state, 'p0', 1));
    const result = unoReducer(afterPlay, { type: 'sayUno', uid: 'p0' }, { now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.unoCalled).toBe(true);
    expect(result.state.pendingUnoUid).toBeNull();
    expect(result.state.lastEvent?.type).toBe('uno-called');
  });

  it('lupa teriak UNO menghasilkan penalti 2 kartu', () => {
    const base = init();
    const topColor = base.activeColor;
    const state = withHands(base, { p0: [num(topColor, 1), num(topColor, 2)] });
    const afterPlay = must(play(state, 'p0', 1));
    const result = unoReducer(
      afterPlay,
      { type: 'penalizeUno', byUid: 'p1', targetUid: 'p0' },
      { now: NOW, rng: seededRng(11) },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.players[0]!.hand.length).toBe(3);
    expect(result.state.log.some((e) => e.type === 'uno-penalty')).toBe(true);
  });

  it('penalti UNO ditolak bila pemain sudah teriak UNO', () => {
    const base = init();
    const topColor = base.activeColor;
    const state = withHands(base, { p0: [num(topColor, 1), num(topColor, 2)] });
    const afterPlay = must(play(state, 'p0', 1));
    const afterCall = must(
      unoReducer(afterPlay, { type: 'sayUno', uid: 'p0' }, { now: NOW }),
    );
    const result = unoReducer(
      afterCall,
      { type: 'penalizeUno', byUid: 'p1', targetUid: 'p0' },
      { now: NOW },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('uno-already-called');
  });
});

describe('reshuffle draw pile', () => {
  it('draw pile habis menyebabkan discard pile di-reshuffle dan permainan tetap berjalan', () => {
    const base = init();
    const topColor = base.activeColor;
    const discards: UnoCard[] = [
      num('red', 1, 'd1'),
      num('blue', 2, 'd2'),
      num('green', 3, 'd3'),
      num('yellow', 4, 'd4'),
      num(topColor, 8, 'top'),
    ];
    const state: UnoState = {
      ...withHands(base, { p0: [num(topColor, 5)], p1: [num(topColor, 6)] }),
      drawPile: [],
      discardPile: discards,
    };

    const result = unoReducer(state, { type: 'draw', uid: 'p0' }, { now: NOW, rng: seededRng(5) });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.state.log.some((e) => e.type === 'reshuffle')).toBe(true);
    expect(result.state.players[0]!.hand.length).toBe(2);
    // Kartu paling atas tetap, sisanya kembali ke draw pile.
    expect(result.state.discardPile.at(-1)!.id).toBe('top');
    expect(result.state.drawPile.length).toBe(3);
    expect(result.state.currentTurnUid).toBe('p1');
    expect(result.state.status).toBe('playing');
  });

  it('penalti saat draw pile kosong juga memicu reshuffle', () => {
    const base = init();
    const topColor = base.activeColor;
    const state: UnoState = {
      ...withHands(base, {
        p0: [wildFour('f'), num(topColor, 3)],
        p1: [num(topColor, 4)],
      }),
      drawPile: [],
      discardPile: [
        num('red', 1, 'd1'),
        num('blue', 2, 'd2'),
        num('green', 3, 'd3'),
        num('yellow', 4, 'd4'),
        num('red', 5, 'd5'),
        num('blue', 6, 'd6'),
        num(topColor, 9, 'top'),
      ],
    };

    const result = play(state, 'p0', 0, 'green');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.log.some((e) => e.type === 'reshuffle')).toBe(true);
    expect(result.state.players[0]!.hand.length).toBe(2 + 4);
  });
});

describe('kemenangan dan skor', () => {
  it('mengosongkan tangan memenangkan permainan', () => {
    const base = init();
    const topColor = base.activeColor;
    const state = withHands(base, { p0: [num(topColor, 7)], p1: [num(topColor, 1), num(topColor, 2)] });
    const result = play(state, 'p0', 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe('finished');
    expect(result.state.result?.winnerUids).toEqual(['p0']);
    expect(result.state.currentTurnUid).toBeNull();
  });

  it('skor akhir menjumlahkan poin sisa tangan lawan', () => {
    const base = init();
    const state = withHands(base, {
      p0: [],
      p1: [num('red', 5), { id: 's', kind: 'skip', color: 'blue' }, wild('w')],
    });
    expect(handPoints(state, 'p1')).toBe(5 + 20 + 50);
  });

  it('setelah permainan selesai, aksi ditolak', () => {
    const base = init();
    const topColor = base.activeColor;
    const state = withHands(base, { p0: [num(topColor, 7)], p1: [num(topColor, 1)] });
    const finished = must(play(state, 'p0', 0));
    const result = unoReducer(finished, { type: 'draw', uid: 'p1' }, { now: NOW });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('game-over');
  });

  it('resignasi memberi kemenangan pada lawan', () => {
    const state = init(3);
    const result = unoReducer(state, { type: 'resign', uid: 'p1' }, { now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.result?.winnerUids).toEqual(['p0', 'p2']);
  });
});

describe('giliran dan validasi umum', () => {
  it('menolak aksi dari pemain yang bukan gilirannya', () => {
    const state = init();
    const result = play(state, 'p1', 0);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('not-your-turn');
  });

  it('menolak indeks kartu yang tidak ada', () => {
    const state = init();
    const result = play(state, 'p0', 99);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('invalid-card');
  });

  it('reducer tidak memutasi state masukan', () => {
    const base = init();
    const state = withHands(base, { p0: [num(base.activeColor, 1)] });
    const snapshot = structuredClone(state);
    play(state, 'p0', 0);
    expect(state).toEqual(snapshot);
  });

  it('redactForPlayer menyembunyikan tangan lawan dan draw pile', () => {
    const state = init();
    const redacted = redactForPlayer(state, 'p0');
    expect(redacted.drawPile).toHaveLength(0);
    expect(redacted.players.find((p) => p.uid === 'p0')!.hand.length).toBe(7);
    expect(redacted.players.find((p) => p.uid === 'p1')!.hand).toHaveLength(0);
    // State asli tidak berubah.
    expect(state.drawPile.length).toBeGreaterThan(0);
    expect(state.players.find((p) => p.uid === 'p1')!.hand.length).toBe(7);
  });
});
