import type { ActionResult, BaseGameState, GamePlayer, GameResult } from '../../types/game';
import { CLASSIC_BOARD, type BoardConfig } from './boardConfig';

export interface SnakesPlayerState extends GamePlayer {
  /** Posisi di papan, 0 = belum mulai, `board.size` = menang. */
  position: number;
  /** Jumlah lemparan dadu yang sudah dilakukan. */
  rolls: number;
}

export interface SnakesState extends BaseGameState<SnakesPlayerState> {
  gameType: 'snakes';
  board: BoardConfig;
  /** Nilai dadu terakhir; `null` sebelum lemparan pertama. */
  lastDice: number | null;
  /** True bila pemain aktif wajib melempar dadu sebelum bergerak. */
  awaitingRoll: boolean;
  /** Ringkasan efek langkah terakhir, untuk narasi UI. */
  lastEvent: SnakesEvent | null;
  /** Pemain yang sudah menang (urutan finis). */
  finishOrder: string[];
}

export interface SnakesEvent {
  uid: string;
  dice: number;
  from: number;
  /** Posisi sebelum efek ular/tangga. */
  landed: number;
  to: number;
  effect: 'none' | 'snake' | 'ladder';
  moved: boolean;
  overshoot: boolean;
}

export interface SnakesPlayerConfig {
  uid: string;
  displayName: string;
  seat: number;
}

export interface InitSnakesOptions {
  players: SnakesPlayerConfig[];
  board?: BoardConfig;
  now: string;
  actorUid: string;
}

export type SnakesAction =
  | { type: 'roll'; uid: string; dice: number }
  | { type: 'move'; uid: string; dice: number }
  | { type: 'resign'; uid: string };

function clone<T>(value: T): T {
  return structuredClone(value);
}

function failure(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

export function createSnakesState(options: InitSnakesOptions): SnakesState {
  const board = options.board ?? CLASSIC_BOARD;
  const players = options.players
    .slice()
    .sort((a, b) => a.seat - b.seat)
    .map<SnakesPlayerState>((p) => ({
      uid: p.uid,
      displayName: p.displayName,
      seat: p.seat,
      connected: true,
      position: 0,
      rolls: 0,
    }));

  if (players.length < 2) {
    throw new Error('createSnakesState membutuhkan minimal 2 pemain.');
  }

  return {
    gameType: 'snakes',
    status: 'playing',
    players,
    currentTurnUid: players[0]!.uid,
    turnIndex: 0,
    result: null,
    version: 1,
    updatedAt: options.now,
    updatedBy: options.actorUid,
    board,
    lastDice: null,
    awaitingRoll: true,
    lastEvent: null,
    finishOrder: [],
  };
}

/**
 * Menyelesaikan efek berantai ular/tangga dari sebuah kotak.
 * Dijamin terminasi: ada guard terhadap rantai siklis.
 */
export function resolveLanding(
  startSquare: number,
  board: BoardConfig = CLASSIC_BOARD,
): { finalSquare: number; effect: 'none' | 'snake' | 'ladder'; trail: number[] } {
  let square = startSquare;
  const trail = [startSquare];
  let effect: 'none' | 'snake' | 'ladder' = 'none';
  const seen = new Set<number>([startSquare]);
  let hops = 0;

  while (hops < board.size + 1) {
    const ladderTarget = board.ladders[square];
    if (ladderTarget !== undefined) {
      if (seen.has(ladderTarget)) break;
      effect = 'ladder';
      square = ladderTarget;
      trail.push(square);
      seen.add(square);
      hops += 1;
      continue;
    }
    const snakeTarget = board.snakes[square];
    if (snakeTarget !== undefined) {
      if (seen.has(snakeTarget)) break;
      effect = effect === 'ladder' ? 'ladder' : 'snake';
      square = snakeTarget;
      trail.push(square);
      seen.add(square);
      hops += 1;
      continue;
    }
    break;
  }

  return { finalSquare: square, effect, trail };
}

/** Melempar dadu 1-6 memakai generator acak yang bisa disuntik (deterministik untuk test). */
export function rollDice(rng: () => number = Math.random): number {
  return Math.floor(rng() * 6) + 1;
}

function nextUidAfter(players: SnakesPlayerState[], currentUid: string): string | null {
  const index = players.findIndex((p) => p.uid === currentUid);
  if (index < 0) return null;
  for (let step = 1; step <= players.length; step += 1) {
    const candidate = players[(index + step) % players.length]!;
    if (!candidate.uid) continue;
    return candidate.uid;
  }
  return null;
}

/**
 * Reducer murni Ular Tangga.
 * `dice` adalah hasil lemparan dadu (1..6) yang sudah ditentukan oleh caller.
 */
export function snakesReducer(
  state: SnakesState,
  action: SnakesAction,
  context: { now: string },
): ActionResult<SnakesState> {
  const { now } = context;

  if (action.type === 'resign') {
    if (state.status !== 'playing') return failure('game-over', 'Permainan sudah selesai.');
    const winner = state.players.filter((p) => p.uid !== action.uid).map((p) => p.uid);
    return {
      ok: true,
      state: {
        ...clone(state),
        status: 'finished',
        result: { outcome: 'win', winnerUids: winner, reason: 'resignation' } satisfies GameResult,
        currentTurnUid: null,
        awaitingRoll: false,
        updatedAt: now,
        updatedBy: action.uid,
        version: state.version + 1,
      },
    };
  }

  if (state.status !== 'playing') return failure('game-over', 'Permainan sudah selesai.');
  if (state.currentTurnUid !== action.uid) {
    return failure('not-your-turn', 'Belum giliran Anda melempar dadu.');
  }
  if (!Number.isInteger(action.dice) || action.dice < 1 || action.dice > 6) {
    return failure('invalid-dice', 'Nilai dadu harus bilangan bulat 1 sampai 6.');
  }
  if (!state.awaitingRoll) {
    return failure('already-moved', 'Bidak sudah bergerak pada giliran ini.');
  }

  const board = state.board;
  const players = clone(state.players);
  const player = players.find((p) => p.uid === action.uid);
  if (!player) return failure('unknown-player', 'Pemain tidak terdaftar pada permainan ini.');

  const from = player.position;
  const target = from + action.dice;

  // Aturan klasik: angka yang melebihi sisa langkah ke kotak akhir membuat bidak tidak bergerak.
  const overshoot = target > board.size;
  const landed = overshoot ? from : target;
  const resolution = overshoot
    ? { finalSquare: from, effect: 'none' as const, trail: [from] }
    : resolveLanding(landed, board);

  player.position = resolution.finalSquare;
  player.rolls += 1;

  const event: SnakesEvent = {
    uid: action.uid,
    dice: action.dice,
    from,
    landed,
    to: resolution.finalSquare,
    effect: resolution.effect,
    moved: !overshoot && resolution.finalSquare !== from,
    overshoot,
  };

  const finishOrder = [...state.finishOrder];
  let result: GameResult | null = null;
  let status: SnakesState['status'] = 'playing';

  if (resolution.finalSquare === board.size && !finishOrder.includes(action.uid)) {
    finishOrder.push(action.uid);
    status = 'finished';
    result = {
      outcome: 'win',
      winnerUids: [action.uid],
      reason: 'reached-finish',
    };
  }

  const nextUid = status === 'finished' ? null : nextUidAfter(players, action.uid);

  return {
    ok: true,
    state: {
      ...state,
      players,
      status,
      result,
      currentTurnUid: nextUid,
      turnIndex: state.turnIndex + 1,
      lastDice: action.dice,
      awaitingRoll: status === 'finished' ? false : true,
      lastEvent: event,
      finishOrder,
      updatedAt: now,
      updatedBy: action.uid,
      version: state.version + 1,
    },
  };
}

/** Klasifikasi kotak untuk keperluan render papan. */
export { CLASSIC_BOARD };
