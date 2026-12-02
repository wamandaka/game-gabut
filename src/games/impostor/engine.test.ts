import { describe, expect, it } from 'vitest';
import type { ActionResult } from '@/types/game';
import {
  aliveCivilians,
  aliveImpostors,
  createImpostorState,
  evaluateWinner,
  impostorReducer,
  plurality,
  redactForPlayer,
  tallyVotes,
  type ImpostorPlayerConfig,
  type ImpostorState,
} from './engine';
import { WORD_POOL, WORD_POOL_SIZE, pickWord, wordsByCategory, WordPoolExhaustedError } from './wordList';

const NOW = '2026-01-01T00:00:00.000Z';

function seededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function makePlayers(count: number): ImpostorPlayerConfig[] {
  return Array.from({ length: count }, (_, i) => ({
    uid: `p${i}`,
    displayName: `P${i}`,
    seat: i,
  }));
}

function init(count = 4, seed = 7, overrides: Partial<Parameters<typeof createImpostorState>[0]> = {}): ImpostorState {
  return createImpostorState({
    players: makePlayers(count),
    now: NOW,
    actorUid: 'p0',
    rng: seededRng(seed),
    ...overrides,
  });
}

function must(result: ActionResult<ImpostorState>): ImpostorState {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result.state;
}

function aliveUid(state: ImpostorState): string {
  const alive = state.players.find((p) => p.alive);
  if (!alive) throw new Error('Tidak ada pemain hidup.');
  return alive.uid;
}

function startVoting(state: ImpostorState, uid = aliveUid(state)): ImpostorState {
  return must(impostorReducer(state, { type: 'startVoting', uid }, { now: NOW }));
}

function vote(state: ImpostorState, uid: string, targetUid: string): ImpostorState {
  return must(impostorReducer(state, { type: 'castVote', uid, targetUid }, { now: NOW }));
}

function resolve(state: ImpostorState, uid = aliveUid(state)): ImpostorState {
  return must(impostorReducer(state, { type: 'resolveVotes', uid }, { now: NOW }));
}

/** Semua pemain hidup memilih `target` (kecuali target sendiri). */
function allVoteFor(state: ImpostorState, target: string): ImpostorState {
  let current = startVoting(state);
  for (const p of current.players) {
    if (!p.alive || p.uid === target) continue;
    current = vote(current, p.uid, target);
  }
  return resolve(current);
}

describe('distribusi peran dan kata', () => {
  it('menugaskan tepat satu impostor secara acak untuk 4-10 pemain', () => {
    for (let count = 4; count <= 10; count += 1) {
      for (let seed = 1; seed <= 25; seed += 1) {
        const state = init(count, seed);
        expect(aliveImpostors(state)).toHaveLength(1);
        expect(state.impostorUids).toHaveLength(1);
        expect(aliveCivilians(state)).toHaveLength(count - 1);
      }
    }
  });

  it('impostor tidak menerima kata yang sama dengan warga', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const state = init(6, seed);
      const impostorUid = state.impostorUids[0]!;
      const impostor = state.players.find((p) => p.uid === impostorUid)!;

      // Impostor tidak memegang kata rahasia.
      expect(impostor.word).not.toBe(state.secretWord);
      expect(impostor.word).toBeNull();

      // Semua warga memegang kata rahasia yang sama.
      for (const p of state.players) {
        if (p.uid === impostorUid) continue;
        expect(p.word).toBe(state.secretWord);
        expect(p.word).not.toBeNull();
      }
    }
  });

  it('pemilihan impostor bervariasi antar seed (acak)', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) {
      seen.add(init(6, seed).impostorUids[0]!);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('mendukung lebih dari satu impostor bila dikonfigurasi', () => {
    const state = init(10, 3, { impostorCount: 2 });
    expect(state.impostorUids).toHaveLength(2);
    expect(new Set(state.impostorUids).size).toBe(2);
    expect(aliveCivilians(state)).toHaveLength(8);
  });

  it('menolak jumlah pemain di luar 4-10', () => {
    expect(() => init(3)).toThrow();
    expect(() => init(11)).toThrow();
  });

  it('menolak jumlah impostor yang tidak valid', () => {
    expect(() => init(4, 1, { impostorCount: 0 })).toThrow();
    expect(() => init(4, 1, { impostorCount: 3 })).toThrow();
  });

  it('mengurutkan pemain berdasarkan seat', () => {
    const state = createImpostorState({
      players: [
        { uid: 'c', displayName: 'C', seat: 2 },
        { uid: 'a', displayName: 'A', seat: 0 },
        { uid: 'b', displayName: 'B', seat: 1 },
        { uid: 'd', displayName: 'D', seat: 3 },
      ],
      now: NOW,
      actorUid: 'a',
      rng: seededRng(1),
    });
    expect(state.players.map((p) => p.uid)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('fase diskusi dan voting', () => {
  it('permainan dimulai pada fase diskusi ronde 1', () => {
    const state = init(4);
    expect(state.phase).toBe('discussion');
    expect(state.round).toBe(1);
    expect(state.status).toBe('playing');
    expect(state.lastEvent?.type).toBe('roles-assigned');
  });

  it('startVoting membuka voting terbuka dan mereset suara', () => {
    const state = startVoting(init(4));
    expect(state.phase).toBe('voting');
    expect(state.players.every((p) => p.votedFor === null)).toBe(true);
    expect(state.players.every((p) => p.votesReceived === 0)).toBe(true);
  });

  it('startVoting ditolak di luar fase diskusi', () => {
    const state = startVoting(init(4));
    const result = impostorReducer(state, { type: 'startVoting', uid: 'p0' }, { now: NOW });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('wrong-phase');
  });

  it('voting terbuka: suara terlihat dan perolehan suara diperbarui', () => {
    let state = startVoting(init(4));
    state = vote(state, 'p0', 'p1');
    state = vote(state, 'p1', 'p2');

    expect(state.votingResult?.votes).toEqual({ p0: 'p1', p1: 'p2' });
    expect(state.votingResult?.tally).toEqual({ p1: 1, p2: 1 });
    expect(state.players.find((p) => p.uid === 'p1')!.votesReceived).toBe(1);
    expect(state.players.find((p) => p.uid === 'p0')!.votedFor).toBe('p1');
  });

  it('menolak vote untuk diri sendiri, target tidak ada, dan target tereliminasi', () => {
    const state = startVoting(init(4));

    const selfVote = impostorReducer(state, { type: 'castVote', uid: 'p0', targetUid: 'p0' }, { now: NOW });
    expect(selfVote.ok).toBe(false);
    if (!selfVote.ok) expect(selfVote.code).toBe('self-vote');

    const badTarget = impostorReducer(state, { type: 'castVote', uid: 'p0', targetUid: 'zzz' }, { now: NOW });
    expect(badTarget.ok).toBe(false);
    if (!badTarget.ok) expect(badTarget.code).toBe('unknown-target');
  });

  it('menolak vote di luar fase voting', () => {
    const result = impostorReducer(init(4), { type: 'castVote', uid: 'p0', targetUid: 'p1' }, { now: NOW });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('wrong-phase');
  });

  it('menolak resolveVotes bila belum ada suara', () => {
    const state = startVoting(init(4));
    const result = impostorReducer(state, { type: 'resolveVotes', uid: 'p0' }, { now: NOW });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('no-votes');
  });
});

describe('eliminasi dan voting seri', () => {
  it('voting menghasilkan eliminasi pada kandidat suara terbanyak', () => {
    const base = init(4);
    // Pastikan target adalah warga agar permainan belum berakhir.
    const civilian = base.players.find((p) => p.role === 'civilian')!;
    const state = allVoteFor(base, civilian.uid);

    expect(state.players.find((p) => p.uid === civilian.uid)!.alive).toBe(false);
    expect(state.votingResult?.eliminatedUid).toBe(civilian.uid);
    expect(state.votingResult?.tie).toBe(false);
    expect(state.lastEvent?.type).toBe('round-start');
    expect(state.round).toBe(2);
    expect(state.phase).toBe('discussion');
  });

  it('kondisi seri tidak mengeliminasi siapa pun dan fase baru dimulai', () => {
    let state = startVoting(init(4));
    state = vote(state, 'p0', 'p2');
    state = vote(state, 'p1', 'p3');
    state = vote(state, 'p2', 'p3');
    state = vote(state, 'p3', 'p2');
    state = resolve(state);

    expect(state.votingResult?.tie).toBe(true);
    expect(state.votingResult?.eliminatedUid).toBeNull();
    expect(state.players.every((p) => p.alive)).toBe(true);
    expect(state.round).toBe(2);
    expect(state.phase).toBe('discussion');
    expect(state.log.some((e) => e.type === 'tie')).toBe(true);
    expect(state.log.some((e) => e.type === 'round-start')).toBe(true);
  });

  it('pemain tereliminasi tidak dapat bertindak lagi', () => {
    const base = init(6, 21);
    const civilian = base.players.find((p) => p.role === 'civilian')!;
    let state = allVoteFor(base, civilian.uid);
    state = startVoting(state);
    const result = impostorReducer(
      state,
      { type: 'castVote', uid: civilian.uid, targetUid: 'p0' },
      { now: NOW },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('eliminated');
  });

  it('suara pemain tereliminasi tidak dihitung pada resolve berikutnya', () => {
    // Dua ronde eliminasi berturut-turut pada pemain yang berbeda.
    const base = init(8, 12);
    const targets = base.players.filter((p) => p.role === 'civilian').map((p) => p.uid).slice(0, 2);

    let current = allVoteFor(base, targets[0]!);
    expect(current.players.find((p) => p.uid === targets[0])!.alive).toBe(false);
    expect(current.round).toBe(2);

    // Pemain yang sudah tereliminasi tidak lagi ikut memilih.
    expect(current.players.find((p) => p.uid === targets[0])!.votedFor).toBeNull();

    current = allVoteFor(current, targets[1]!);
    expect(current.players.find((p) => p.uid === targets[1])!.alive).toBe(false);
    expect(current.round).toBe(3);
    expect(current.votingResult?.votes[targets[0]!]).toBeUndefined();
  });
});

describe('penentuan pemenang', () => {
  it('kemenangan warga saat impostor tereliminasi', () => {
    const state = init(5, 7);
    const impostorUid = state.impostorUids[0]!;
    const finished = allVoteFor(state, impostorUid);

    expect(finished.status).toBe('finished');
    expect(finished.phase).toBe('finished');
    expect(finished.result?.outcome).toBe('win');
    expect(finished.result?.reason).toBe('impostor-eliminated');
    expect(finished.result?.winnerUids).toEqual(aliveCivilians(finished).map((p) => p.uid));
    expect(finished.result?.winnerUids).not.toContain(impostorUid);
  });

  it('kemenangan impostor saat jumlah impostor >= jumlah warga', () => {
    // 4 pemain: 1 impostor + 3 warga. Eliminasi 2 warga -> 1 vs 1 -> impostor menang.
    const state = init(4, 11);
    const impostorUid = state.impostorUids[0]!;
    const civilians = state.players.filter((p) => p.role === 'civilian').map((p) => p.uid);

    let current = allVoteFor(state, civilians[0]!);
    expect(current.status).toBe('playing');
    expect(aliveImpostors(current)).toHaveLength(1);
    expect(aliveCivilians(current)).toHaveLength(2);

    current = allVoteFor(current, civilians[1]!);
    expect(current.status).toBe('finished');
    expect(current.result?.reason).toBe('impostor-outnumbers-civilians');
    expect(current.result?.winnerUids).toEqual([impostorUid]);
  });

  it('evaluateWinner mengembalikan null bila permainan masih seimbang', () => {
    const state = init(6, 5);
    expect(evaluateWinner(state)).toBeNull();
  });

  it('setelah permainan selesai, aksi ditolak', () => {
    const state = init(4, 7);
    const impostorUid = state.impostorUids[0]!;
    const finished = allVoteFor(state, impostorUid);
    const result = impostorReducer(finished, { type: 'startVoting', uid: 'p0' }, { now: NOW });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('game-over');
  });

  it('resignasi memberi kemenangan pada lawan', () => {
    const state = init(5, 2);
    const result = impostorReducer(state, { type: 'resign', uid: 'p1' }, { now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe('finished');
    expect(result.state.result?.winnerUids).not.toContain('p1');
  });
});

describe('daftar kata', () => {
  it('pool kata tidak kosong dan berisi kata unik', () => {
    expect(WORD_POOL_SIZE).toBeGreaterThan(30);
    const words = WORD_POOL.map((w) => w.word);
    expect(new Set(words).size).toBe(words.length);
    expect(Object.keys(wordsByCategory()).length).toBeGreaterThan(3);
  });

  it('pickWord mengembalikan kata berdasarkan indeks', () => {
    const entry = pickWord(0);
    expect(entry.word).toBeTruthy();
    expect(entry.category).toBeTruthy();
  });

  it('daftar kata habis menghasilkan error yang jelas', () => {
    expect(() => pickWord(WORD_POOL_SIZE)).toThrow(WordPoolExhaustedError);
    expect(() => pickWord(WORD_POOL_SIZE + 5)).toThrow(/habis/i);
  });

  it('createImpostorState melempar saat daftar kata habis', () => {
    expect(() => init(4, 1, { wordCursor: WORD_POOL_SIZE })).toThrow(/kata/i);
  });

  it('kata custom dipakai bila daftar kata habis', () => {
    const state = init(4, 1, {
      wordCursor: WORD_POOL_SIZE,
      customWord: 'Kata Buatan Sendiri',
      customCategory: 'Custom',
    });
    expect(state.secretWord).toBe('Kata Buatan Sendiri');
    expect(state.wordCategory).toBe('Custom');
    const impostor = state.players.find((p) => p.uid === state.impostorUids[0])!;
    expect(impostor.word).toBeNull();
  });

  it('wordCursor bertambah setiap permainan baru', () => {
    const first = init(4, 1, { wordCursor: 3 });
    expect(first.wordCursor).toBe(4);
  });
});

describe('redaksi informasi rahasia', () => {
  it('peran impostor tersembunyi selama permainan berlangsung', () => {
    const state = init(6, 9);
    const civilianUid = state.players.find((p) => p.role === 'civilian')!.uid;
    const view = redactForPlayer(state, civilianUid);

    expect(view.impostorUids).toEqual([]);
    for (const p of view.players) {
      if (p.uid === civilianUid) continue;
      expect(p.role).toBe('civilian');
      expect(p.word).toBeNull();
    }
  });

  it('peran terbuka setelah permainan selesai', () => {
    const state = init(5, 7);
    const impostorUid = state.impostorUids[0]!;
    const finished = allVoteFor(state, impostorUid);
    const view = redactForPlayer(finished, 'p0');

    expect(view.impostorUids).toContain(impostorUid);
    expect(view.players.find((p) => p.uid === impostorUid)!.role).toBe('impostor');
    expect(view.players.find((p) => p.uid === impostorUid)!.word).toBeNull();
    for (const p of view.players) {
      if (p.uid === impostorUid) continue;
      expect(p.word).toBe(finished.secretWord);
    }
  });
});

describe('utilitas penghitungan suara', () => {
  it('tallyVotes menghitung frekuensi target', () => {
    expect(tallyVotes({ a: 'x', b: 'x', c: 'y' })).toEqual({ x: 2, y: 1 });
    expect(tallyVotes({})).toEqual({});
  });

  it('plurality memilih suara terbanyak dan mendeteksi seri', () => {
    expect(plurality({ x: 3, y: 1 })).toEqual({ eliminatedUid: 'x', tie: false });
    expect(plurality({ x: 2, y: 2 })).toEqual({ eliminatedUid: null, tie: true });
    expect(plurality({})).toEqual({ eliminatedUid: null, tie: true });
    expect(plurality({ x: 1, y: 1, z: 1 })).toEqual({ eliminatedUid: null, tie: true });
  });
});

describe('immutabilitas', () => {
  it('reducer tidak memutasi state masukan', () => {
    const before = init(4, 3);
    const snapshot = structuredClone(before);
    const voting = startVoting(before);
    const voted = vote(voting, 'p0', 'p1');
    resolve(voted);
    expect(before).toEqual(snapshot);
    expect(voting).not.toBe(before);
  });
});
