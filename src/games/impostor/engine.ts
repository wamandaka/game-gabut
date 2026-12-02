import type { ActionResult, BaseGameState, GamePlayer, GameResult } from '../../types/game';
import { WordPoolExhaustedError, pickWord } from './wordList';

export type ImpostorRole = 'impostor' | 'civilian';

export type ImpostorPhase = 'discussion' | 'voting' | 'reveal' | 'finished';

export interface ImpostorPlayerState extends GamePlayer {
  role: ImpostorRole;
  alive: boolean;
  /**
   * Kata yang diterima pemain. Warga mendapat kata rahasia,
   * impostor menerima `null` (tidak pernah kata yang sama dengan warga).
   */
  word: string | null;
  /** Target voting terakhir pemain ini (voting terbuka). */
  votedFor: string | null;
  /** Jumlah suara yang diterima pada voting terakhir. */
  votesReceived: number;
}

export interface VotingResult {
  round: number;
  /** Suara terbuka: uid pemilih -> uid target. */
  votes: Record<string, string>;
  /** Perolehan suara: uid target -> jumlah suara. */
  tally: Record<string, number>;
  eliminatedUid: string | null;
  /** True bila terjadi seri sehingga tidak ada yang tereliminasi. */
  tie: boolean;
  resolvedAt: string;
}

export interface ImpostorEvent {
  type:
    | 'roles-assigned'
    | 'discussion-start'
    | 'voting-start'
    | 'vote-cast'
    | 'vote-resolved'
    | 'tie'
    | 'eliminated'
    | 'round-start'
    | 'reveal'
    | 'game-over';
  detail: string;
  uid?: string;
}

export interface ImpostorState extends BaseGameState<ImpostorPlayerState> {
  gameType: 'impostor';
  phase: ImpostorPhase;
  round: number;
  /** Kata rahasia bersama para warga. */
  secretWord: string | null;
  /** Kategori kata, untuk bantuan narasi. */
  wordCategory: string | null;
  impostorUids: string[];
  /** Indeks kata berikutnya pada pool; untuk deteksi daftar kata habis. */
  wordCursor: number;
  votingResult: VotingResult | null;
  lastEvent: ImpostorEvent | null;
  log: ImpostorEvent[];
}

export interface ImpostorPlayerConfig {
  uid: string;
  displayName: string;
  seat: number;
}

export interface InitImpostorOptions {
  players: ImpostorPlayerConfig[];
  now: string;
  actorUid: string;
  /** Jumlah impostor; default 1. */
  impostorCount?: number;
  /** RNG yang bisa disuntik agar test deterministik. */
  rng?: () => number;
  /** Kata custom (mis. bila daftar kata habis). */
  customWord?: string;
  customCategory?: string;
  /** Pakai pool dari indeks ini; default 0. */
  wordCursor?: number;
}

export type ImpostorAction =
  | { type: 'startVoting'; uid: string }
  | { type: 'castVote'; uid: string; targetUid: string }
  | { type: 'resolveVotes'; uid: string }
  | { type: 'resign'; uid: string };

function clone<T>(value: T): T {
  return structuredClone(value);
}

function failure(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

export function createImpostorState(options: InitImpostorOptions): ImpostorState {
  const {
    players,
    now,
    actorUid,
    impostorCount = 1,
    rng = Math.random,
    customWord,
    customCategory,
    wordCursor = 0,
  } = options;

  if (players.length < 4 || players.length > 10) {
    throw new Error('Find the Impostor membutuhkan 4 sampai 10 pemain.');
  }
  if (impostorCount < 1 || impostorCount >= players.length - 1) {
    throw new Error('Jumlah impostor tidak valid.');
  }

  const ordered = players.slice().sort((a, b) => a.seat - b.seat);

  // Distribusi peran acak: tepat `impostorCount` impostor.
  const shuffledUids = shuffleUids(ordered.map((p) => p.uid), rng);
  const impostorUids = shuffledUids.slice(0, impostorCount);
  const impostorSet = new Set(impostorUids);

  // Distribusi kata rahasia. Impostor tidak pernah menerima kata yang sama dengan warga.
  let secretWord: string;
  let wordCategory: string | null;
  let nextCursor = wordCursor;

  if (customWord) {
    secretWord = customWord;
    wordCategory = customCategory ?? null;
  } else {
    let entry;
    try {
      entry = pickWord(wordCursor);
    } catch (error) {
      if (error instanceof WordPoolExhaustedError) {
        throw new Error(
          'Daftar kata habis. Berikan `customWord` untuk melanjutkan permainan.',
        );
      }
      throw error;
    }
    secretWord = entry.word;
    wordCategory = entry.category;
    nextCursor = wordCursor + 1;
  }

  const unoPlayers: ImpostorPlayerState[] = ordered.map((p) => ({
    uid: p.uid,
    displayName: p.displayName,
    seat: p.seat,
    connected: true,
    role: impostorSet.has(p.uid) ? 'impostor' : 'civilian',
    alive: true,
    // Impostor menerima null — tidak pernah kata yang sama dengan warga.
    word: impostorSet.has(p.uid) ? null : secretWord,
    votedFor: null,
    votesReceived: 0,
  }));

  return {
    gameType: 'impostor',
    status: 'playing',
    players: unoPlayers,
    currentTurnUid: null,
    turnIndex: 0,
    result: null,
    version: 1,
    updatedAt: now,
    updatedBy: actorUid,
    phase: 'discussion',
    round: 1,
    secretWord,
    wordCategory,
    impostorUids: [...impostorUids],
    wordCursor: nextCursor,
    votingResult: null,
    lastEvent: {
      type: 'roles-assigned',
      detail: `Peran dibagikan untuk ${unoPlayers.length} pemain`,
    },
    log: [{ type: 'roles-assigned', detail: `Peran dibagikan untuk ${unoPlayers.length} pemain` }],
  };
}

function shuffleUids(uids: string[], rng: () => number): string[] {
  const out = [...uids];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = out[i]!;
    const b = out[j]!;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

export function alivePlayers(state: ImpostorState): ImpostorPlayerState[] {
  return state.players.filter((p) => p.alive);
}

export function aliveImpostors(state: ImpostorState): ImpostorPlayerState[] {
  return state.players.filter((p) => p.alive && p.role === 'impostor');
}

export function aliveCivilians(state: ImpostorState): ImpostorPlayerState[] {
  return state.players.filter((p) => p.alive && p.role === 'civilian');
}

/**
 * Menentukan pemenang berdasarkan sisa pemain.
 * - Warga menang bila semua impostor tereliminasi.
 * - Impostor menang bila jumlah impostor >= jumlah warga.
 */
export function evaluateWinner(state: ImpostorState): GameResult | null {
  const impostors = aliveImpostors(state).length;
  const civilians = aliveCivilians(state).length;

  if (impostors === 0) {
    return {
      outcome: 'win',
      winnerUids: aliveCivilians(state).map((p) => p.uid),
      reason: 'impostor-eliminated',
    };
  }
  if (impostors >= civilians) {
    return {
      outcome: 'win',
      winnerUids: aliveImpostors(state).map((p) => p.uid),
      reason: 'impostor-outnumbers-civilians',
    };
  }
  return null;
}

/** Menghitung perolehan suara dari voting terbuka. */
export function tallyVotes(votes: Record<string, string>): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const target of Object.values(votes)) {
    tally[target] = (tally[target] ?? 0) + 1;
  }
  return tally;
}

/**
 * Menentukan target tereliminasi dari perolehan suara.
 * Mengembalikan `tie: true` bila dua kandidat atau lebih berbagi suara terbanyak.
 */
export function plurality(tally: Record<string, number>): {
  eliminatedUid: string | null;
  tie: boolean;
} {
  const entries = Object.entries(tally);
  if (entries.length === 0) return { eliminatedUid: null, tie: true };

  const max = Math.max(...entries.map(([, count]) => count));
  const leaders = entries.filter(([, count]) => count === max).map(([uid]) => uid);

  if (leaders.length !== 1) return { eliminatedUid: null, tie: true };
  return { eliminatedUid: leaders[0]!, tie: false };
}

export function impostorReducer(
  state: ImpostorState,
  action: ImpostorAction,
  context: { now: string },
): ActionResult<ImpostorState> {
  const { now } = context;

  if (action.type === 'resign') {
    if (state.status !== 'playing') return failure('game-over', 'Permainan sudah selesai.');
    const winner = state.players.filter((p) => p.uid !== action.uid).map((p) => p.uid);
    return {
      ok: true,
      state: {
        ...clone(state),
        status: 'finished',
        phase: 'finished',
        result: { outcome: 'win', winnerUids: winner, reason: 'resignation' } satisfies GameResult,
        currentTurnUid: null,
        updatedAt: now,
        updatedBy: action.uid,
        version: state.version + 1,
      },
    };
  }

  if (state.status !== 'playing') return failure('game-over', 'Permainan sudah selesai.');

  const actor = state.players.find((p) => p.uid === action.uid);
  if (!actor) return failure('unknown-player', 'Pemain tidak terdaftar pada permainan ini.');
  if (!actor.alive) return failure('eliminated', 'Anda sudah tereliminasi dan tidak dapat bertindak.');

  if (action.type === 'startVoting') {
    if (state.phase !== 'discussion') {
      return failure('wrong-phase', 'Voting hanya dapat dimulai dari fase diskusi.');
    }
    const event: ImpostorEvent = {
      type: 'voting-start',
      detail: `Voting ronde ${state.round} dimulai`,
      uid: action.uid,
    };
    return {
      ok: true,
      state: {
        ...clone(state),
        phase: 'voting',
        votingResult: null,
        players: state.players.map((p) => ({ ...p, votedFor: null, votesReceived: 0 })),
        lastEvent: event,
        log: [...state.log, event],
        updatedAt: now,
        updatedBy: action.uid,
        version: state.version + 1,
      },
    };
  }

  if (action.type === 'castVote') {
    if (state.phase !== 'voting') {
      return failure('wrong-phase', 'Voting belum dibuka.');
    }
    const target = state.players.find((p) => p.uid === action.targetUid);
    if (!target) return failure('unknown-target', 'Target voting tidak ditemukan.');
    if (!target.alive) return failure('target-eliminated', 'Target voting sudah tereliminasi.');
    if (action.targetUid === action.uid) {
      return failure('self-vote', 'Anda tidak bisa memilih diri sendiri.');
    }

    const players = clone(state.players);
    const voter = players.find((p) => p.uid === action.uid)!;
    voter.votedFor = action.targetUid;

    const votes: Record<string, string> = { ...(state.votingResult?.votes ?? {}) };
    for (const p of players) {
      if (p.votedFor) votes[p.uid] = p.votedFor;
    }
    for (const p of players) p.votesReceived = 0;
    for (const targetUid of Object.values(votes)) {
      const receiver = players.find((p) => p.uid === targetUid);
      if (receiver) receiver.votesReceived += 1;
    }

    const event: ImpostorEvent = {
      type: 'vote-cast',
      detail: `${voter.displayName} memilih ${target.displayName}`,
      uid: action.uid,
    };

    return {
      ok: true,
      state: {
        ...state,
        players,
        votingResult: {
          round: state.round,
          votes,
          tally: tallyVotes(votes),
          eliminatedUid: null,
          tie: false,
          resolvedAt: now,
        },
        lastEvent: event,
        log: [...state.log, event],
        updatedAt: now,
        updatedBy: action.uid,
        version: state.version + 1,
      },
    };
  }

  // action.type === 'resolveVotes'
  if (state.phase !== 'voting') {
    return failure('wrong-phase', 'Tidak ada voting yang bisa dihitung.');
  }

  const votes: Record<string, string> = {};
  for (const p of state.players) {
    if (p.alive && p.votedFor) votes[p.uid] = p.votedFor;
  }

  if (Object.keys(votes).length === 0) {
    return failure('no-votes', 'Belum ada suara yang masuk.');
  }

  const tally = tallyVotes(votes);
  const { eliminatedUid, tie } = plurality(tally);

  const players = clone(state.players);
  let events: ImpostorEvent[] = [];
  let result: GameResult | null = null;
  let phase: ImpostorPhase = 'discussion';
  let status: ImpostorState['status'] = 'playing';
  let round = state.round;

  if (tie) {
    // Kondisi seri: tidak ada yang tereliminasi, fase baru dimulai.
    round = state.round + 1;
    events = [
      { type: 'tie', detail: `Voting seri pada ronde ${state.round}, tidak ada yang tereliminasi` },
      { type: 'round-start', detail: `Ronde ${round} dimulai` },
    ];
    for (const p of players) {
      p.votedFor = null;
      p.votesReceived = 0;
    }
  } else if (eliminatedUid) {
    const eliminated = players.find((p) => p.uid === eliminatedUid)!;
    eliminated.alive = false;
    events = [
      {
        type: 'eliminated',
        detail: `${eliminated.displayName} tereliminasi dengan ${tally[eliminatedUid] ?? 0} suara`,
        uid: eliminatedUid,
      },
    ];

    result = evaluateWinner({
      ...state,
      players,
    });

    if (result) {
      status = 'finished';
      phase = 'finished';
      events.push({ type: 'game-over', detail: `Permainan selesai: ${result.reason}` });
    } else {
      round = state.round + 1;
      events.push({ type: 'round-start', detail: `Ronde ${round} dimulai` });
      for (const p of players) {
        p.votedFor = null;
        p.votesReceived = 0;
      }
    }
  }

  const votingResult: VotingResult = {
    round: state.round,
    votes,
    tally,
    eliminatedUid,
    tie,
    resolvedAt: now,
  };

  return {
    ok: true,
    state: {
      ...state,
      players,
      phase,
      status,
      result,
      round,
      votingResult,
      lastEvent: events.at(-1)!,
      log: [...state.log, ...events],
      updatedAt: now,
      updatedBy: action.uid,
      version: state.version + 1,
    },
  };
}

/**
 * Redaksi state untuk klien: peran dan kata pemain lain disembunyikan
 * sampai permainan berakhir (fase reveal/finished).
 */
export function redactForPlayer(state: ImpostorState, viewerUid: string): ImpostorState {
  const revealAll = state.phase === 'reveal' || state.phase === 'finished';
  return {
    ...state,
    impostorUids: revealAll ? state.impostorUids : [],
    players: state.players.map((p) => {
      if (p.uid === viewerUid) return p;
      return {
        ...p,
        role: revealAll ? p.role : ('civilian' as ImpostorRole),
        word: revealAll ? p.word : null,
      };
    }),
  };
}
