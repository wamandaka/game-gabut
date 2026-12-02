import type { ActionResult, BaseGameState, GamePlayer, GameResult } from '../../types/game';
import {
  DRAW_AMOUNTS,
  UNO_COLORS,
  createDeck,
  isCardPlayable,
  isWild,
  shuffle,
  type UnoCard,
  type UnoColor,
} from './cards';

export interface UnoPlayerState extends GamePlayer {
  /** Tangan pemain — informasi privat, hanya dikirim ke pemiliknya. */
  hand: UnoCard[];
  /** True bila pemain sudah meneriakkan UNO. */
  unoCalled: boolean;
  /** Jumlah kartu yang berhasil dibuang. */
  discards: number;
}

export type UnoEventType =
  | 'play'
  | 'draw'
  | 'reshuffle'
  | 'skip'
  | 'reverse'
  | 'draw-penalty'
  | 'draw-four-penalty'
  | 'uno-called'
  | 'uno-penalty'
  | 'color-chosen';

export interface UnoEvent {
  type: UnoEventType;
  uid: string;
  detail: string;
  cardsDrawn?: number;
}

export interface UnoState extends BaseGameState<UnoPlayerState> {
  gameType: 'uno';
  /** Tumpukan tarik — privat; dibuang saat state dikirim ke klien. */
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  /** Warna aktif. */
  activeColor: UnoColor;
  /** 1 = searah jarum jam, -1 = berlawanan. */
  direction: 1 | -1;
  /** Pemain yang harus meneriakkan UNO sebelum giliran berikutnya. */
  pendingUnoUid: string | null;
  lastEvent: UnoEvent | null;
  log: UnoEvent[];
}

export interface UnoPlayerConfig {
  uid: string;
  displayName: string;
  seat: number;
}

export interface InitUnoOptions {
  players: UnoPlayerConfig[];
  now: string;
  actorUid: string;
  /** RNG untuk pengacakan; disuntik agar test deterministik. */
  rng?: () => number;
  /** Override jumlah kartu awal per pemain (default 7). */
  handSize?: number;
}

export type UnoAction =
  | { type: 'play'; uid: string; cardIndex: number; chosenColor?: UnoColor }
  | { type: 'draw'; uid: string }
  | { type: 'sayUno'; uid: string }
  | { type: 'penalizeUno'; byUid: string; targetUid: string }
  | { type: 'resign'; uid: string };

function clone<T>(value: T): T {
  return structuredClone(value);
}

function failure(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

function handOf(state: UnoState, uid: string): UnoCard[] | null {
  return state.players.find((p) => p.uid === uid)?.hand ?? null;
}

function nextIndex(current: number, direction: 1 | -1, length: number): number {
  return (((current + direction) % length) + length) % length;
}

interface DrawOutcome {
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  drawn: UnoCard[];
  reshuffled: boolean;
}

/**
 * Menarik `count` kartu dari draw pile.
 * Jika draw pile habis, discard pile (kecuali kartu paling atas) diacak ulang
 * menjadi draw pile baru sehingga permainan tetap dapat dilanjutkan.
 */
function drawCards(state: UnoState, rng: () => number, count: number): DrawOutcome {
  const drawPile = [...state.drawPile];
  const discardPile = [...state.discardPile];
  const drawn: UnoCard[] = [];
  let reshuffled = false;

  for (let i = 0; i < count; i += 1) {
    if (drawPile.length === 0) {
      const top = discardPile[discardPile.length - 1];
      const rest = discardPile.slice(0, -1);
      if (rest.length === 0) break;
      drawPile.push(...shuffle(rest, rng));
      discardPile.length = 0;
      if (top) discardPile.push(top);
      reshuffled = true;
    }
    const card = drawPile.shift();
    if (card) drawn.push(card);
  }

  return { drawPile, discardPile, drawn, reshuffled };
}

export function cardPoints(card: UnoCard): number {
  switch (card.kind) {
    case 'number':
      return card.value;
    case 'skip':
    case 'reverse':
    case 'draw-two':
      return 20;
    case 'wild':
    case 'wild-draw-four':
      return 50;
  }
}

export function createUnoState(options: InitUnoOptions): UnoState {
  const rng = options.rng ?? Math.random;
  const handSize = options.handSize ?? 7;
  const players = options.players.slice().sort((a, b) => a.seat - b.seat);

  if (players.length < 2) throw new Error('createUnoState membutuhkan minimal 2 pemain.');
  if (players.length > 6) throw new Error('createUnoState mendukung maksimal 6 pemain.');
  if (handSize * players.length >= 107) {
    throw new Error('Jumlah kartu awal melebihi ukuran dek.');
  }

  const deck = shuffle(createDeck(), rng);

  // Kartu pembuka harus bernomor agar tidak menuntut eksekusi efek saat permainan dimulai.
  let firstCardIndex = deck.findIndex((c) => c.kind === 'number');
  if (firstCardIndex < 0) firstCardIndex = 0;
  const firstCard = deck.splice(firstCardIndex, 1)[0]!;

  const unoPlayers: UnoPlayerState[] = players.map((p) => ({
    uid: p.uid,
    displayName: p.displayName,
    seat: p.seat,
    connected: true,
    hand: [],
    unoCalled: false,
    discards: 0,
  }));

  for (let i = 0; i < handSize; i += 1) {
    for (const player of unoPlayers) {
      const card = deck.shift();
      if (card) player.hand.push(card);
    }
  }

  const activeColor: UnoColor = isWild(firstCard) ? UNO_COLORS[0]! : firstCard.color;

  return {
    gameType: 'uno',
    status: 'playing',
    players: unoPlayers,
    currentTurnUid: unoPlayers[0]!.uid,
    turnIndex: 0,
    result: null,
    version: 1,
    updatedAt: options.now,
    updatedBy: options.actorUid,
    drawPile: deck,
    discardPile: [firstCard],
    activeColor,
    direction: 1,
    pendingUnoUid: null,
    lastEvent: null,
    log: [],
  };
}

/**
 * Wild Draw Four hanya sah bila pemain TIDAK memegang kartu berwarna sama
 * dengan warna aktif.
 */
export function canPlayDrawFour(
  state: UnoState,
  uid: string,
): { legal: boolean; heldColors: UnoColor[] } {
  const hand = handOf(state, uid) ?? [];
  const heldColors = Array.from(new Set(hand.filter((c) => !isWild(c)).map((c) => c.color)));
  return { legal: !heldColors.includes(state.activeColor), heldColors };
}

export function canPlayCard(state: UnoState, uid: string, cardIndex: number): boolean {
  const hand = handOf(state, uid);
  const card = hand?.[cardIndex];
  if (!card) return false;
  const top = state.discardPile[state.discardPile.length - 1];
  if (!top) return true;
  if (card.kind === 'wild-draw-four') return canPlayDrawFour(state, uid).legal;
  return isCardPlayable(card, top, state.activeColor);
}

function concludeIfWinner(state: UnoState, uid: string, now: string): UnoState {
  const player = state.players.find((p) => p.uid === uid);
  if (!player || player.hand.length > 0) return state;

  const totalPoints = state.players
    .filter((p) => p.uid !== uid)
    .flatMap((p) => p.hand)
    .reduce((sum, card) => sum + cardPoints(card), 0);

  return {
    ...state,
    status: 'finished',
    result: { outcome: 'win', winnerUids: [uid], reason: `empty-hand:${totalPoints}` },
    currentTurnUid: null,
    pendingUnoUid: null,
    updatedAt: now,
    updatedBy: uid,
    version: state.version + 1,
  };
}

/** Menerapkan penalti kartu ke pemain dan menulis log peristiwa. */
function applyDrawPenalty(
  state: UnoState,
  victimUid: string,
  amount: number,
  rng: () => number,
  now: string,
  actorUid: string,
  eventType: 'draw-penalty' | 'draw-four-penalty',
): { state: UnoState; events: UnoEvent[] } {
  const players = clone(state.players);
  const victim = players.find((p) => p.uid === victimUid);
  const events: UnoEvent[] = [];
  if (!victim) return { state, events };

  const draw = drawCards(state, rng, amount);
  victim.hand = [...victim.hand, ...draw.drawn];
  if (victim.hand.length > 1) victim.unoCalled = false;

  if (draw.reshuffled) {
    events.push({
      type: 'reshuffle',
      uid: actorUid,
      detail: 'Draw pile habis, discard pile diacak ulang',
    });
  }
  events.push({
    type: eventType,
    uid: victimUid,
    detail: `${victim.displayName} menarik ${draw.drawn.length} kartu`,
    cardsDrawn: draw.drawn.length,
  });

  return {
    state: {
      ...state,
      players,
      drawPile: draw.drawPile,
      discardPile: draw.discardPile,
      updatedAt: now,
      updatedBy: actorUid,
      version: state.version + 1,
    },
    events,
  };
}

export function unoReducer(
  state: UnoState,
  action: UnoAction,
  context: { now: string; rng?: () => number },
): ActionResult<UnoState> {
  const { now } = context;
  const rng = context.rng ?? Math.random;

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
        updatedAt: now,
        updatedBy: action.uid,
        version: state.version + 1,
      },
    };
  }

  if (state.status !== 'playing') return failure('game-over', 'Permainan sudah selesai.');

  if (action.type === 'sayUno') {
    const players = clone(state.players);
    const player = players.find((p) => p.uid === action.uid);
    if (!player) return failure('unknown-player', 'Pemain tidak terdaftar.');
    player.unoCalled = true;
    const event: UnoEvent = { type: 'uno-called', uid: action.uid, detail: 'UNO!' };
    return {
      ok: true,
      state: {
        ...state,
        players,
        pendingUnoUid: state.pendingUnoUid === action.uid ? null : state.pendingUnoUid,
        lastEvent: event,
        log: [...state.log, event],
        updatedAt: now,
        updatedBy: action.uid,
        version: state.version + 1,
      },
    };
  }

  if (action.type === 'penalizeUno') {
    const target = state.players.find((p) => p.uid === action.targetUid);
    if (!target) return failure('unknown-player', 'Pemain target tidak terdaftar.');
    if (target.hand.length !== 1) {
      return failure('no-uno-penalty', 'Penalti UNO hanya berlaku untuk pemain dengan satu kartu.');
    }
    if (target.unoCalled) {
      return failure('uno-already-called', 'Pemain sudah meneriakkan UNO.');
    }

    const { state: penalized, events: drawEvents } = applyDrawPenalty(
      state,
      action.targetUid,
      2,
      rng,
      now,
      action.byUid,
      'draw-penalty',
    );
    const events: UnoEvent[] = [
      ...drawEvents,
      {
        type: 'uno-penalty',
        uid: action.byUid,
        detail: `${target.displayName} lupa teriak UNO dan menerima penalti`,
      },
    ];

    return {
      ok: true,
      state: {
        ...penalized,
        pendingUnoUid: null,
        lastEvent: events.at(-1)!,
        log: [...state.log, ...events],
        updatedAt: now,
        updatedBy: action.byUid,
        version: penalized.version,
      },
    };
  }

  const playerIndex = state.players.findIndex((p) => p.uid === action.uid);
  if (playerIndex < 0) return failure('unknown-player', 'Pemain tidak terdaftar pada permainan ini.');
  if (state.currentTurnUid !== action.uid) {
    return failure('not-your-turn', 'Belum giliran Anda.');
  }

  if (action.type === 'draw') {
    const players = clone(state.players);
    const target = players[playerIndex]!;
    const draw = drawCards(state, rng, 1);
    if (draw.drawn.length === 0) {
      return failure('deck-exhausted', 'Tidak ada kartu tersisa untuk ditarik.');
    }
    target.hand = [...target.hand, ...draw.drawn];
    if (target.hand.length > 1) target.unoCalled = false;

    const events: UnoEvent[] = [];
    if (draw.reshuffled) {
      events.push({
        type: 'reshuffle',
        uid: action.uid,
        detail: 'Draw pile habis, discard pile diacak ulang',
      });
    }
    events.push({
      type: 'draw',
      uid: action.uid,
      detail: `${target.displayName} menarik ${draw.drawn.length} kartu`,
      cardsDrawn: draw.drawn.length,
    });

    return {
      ok: true,
      state: {
        ...state,
        players,
        drawPile: draw.drawPile,
        discardPile: draw.discardPile,
        currentTurnUid: players[nextIndex(playerIndex, state.direction, players.length)]!.uid,
        turnIndex: state.turnIndex + 1,
        pendingUnoUid: null,
        lastEvent: events.at(-1)!,
        log: [...state.log, ...events],
        updatedAt: now,
        updatedBy: action.uid,
        version: state.version + 1,
      },
    };
  }

  // action.type === 'play'
  const players = clone(state.players);
  const target = players[playerIndex]!;
  const card = target.hand[action.cardIndex];
  if (!card) return failure('invalid-card', 'Kartu tidak ditemukan di tangan Anda.');

  const top = state.discardPile[state.discardPile.length - 1];
  if (top && card.kind !== 'wild-draw-four' && !isCardPlayable(card, top, state.activeColor)) {
    return failure('illegal-card', 'Kartu tidak cocok dengan warna atau simbol yang aktif.');
  }

  if (card.kind === 'wild' || card.kind === 'wild-draw-four') {
    if (!action.chosenColor) return failure('color-required', 'Pilih warna terlebih dahulu.');
  }

  // Aturan Wild Draw Four: sah hanya bila pemain tidak memegang kartu berwarna aktif.
  // Pelanggaran menghasilkan penalti atomik: kartu ditolak, pelaku menarik 4 kartu,
  // dan gilirannya dilewati.
  if (card.kind === 'wild-draw-four') {
    const verdict = canPlayDrawFour(state, action.uid);
    if (!verdict.legal) {
      const step = 1;
      let cursor = playerIndex;
      for (let i = 0; i < step; i += 1) {
        cursor = nextIndex(cursor, state.direction, state.players.length);
      }

      const { state: penalized, events: drawEvents } = applyDrawPenalty(
        state,
        action.uid,
        DRAW_AMOUNTS['wild-draw-four'],
        rng,
        now,
        action.uid,
        'draw-four-penalty',
      );

      const events: UnoEvent[] = [
        {
          type: 'draw-four-penalty',
          uid: action.uid,
          detail: `Wild Draw Four tidak sah (masih memegang kartu ${state.activeColor}) — penalti`,
        },
        ...drawEvents,
      ];

      return {
        ok: true,
        state: {
          ...penalized,
          currentTurnUid: penalized.players[cursor]?.uid ?? null,
          pendingUnoUid: null,
          turnIndex: state.turnIndex + 1,
          lastEvent: events.at(-1)!,
          log: [...state.log, ...events],
          updatedAt: now,
          updatedBy: action.uid,
          version: penalized.version,
        },
      };
    }
  }

  target.hand = target.hand.filter((_, i) => i !== action.cardIndex);
  target.discards += 1;

  const discardPile = [...state.discardPile, card];
  const activeColor: UnoColor = isWild(card) ? action.chosenColor! : state.activeColor;

  let direction = state.direction;
  let skipNext = false;
  let drawPenalty = 0;

  switch (card.kind) {
    case 'reverse':
      direction = (state.direction * -1) as 1 | -1;
      skipNext = players.length === 2;
      break;
    case 'skip':
      skipNext = true;
      break;
    case 'draw-two':
      drawPenalty = DRAW_AMOUNTS['draw-two'];
      skipNext = true;
      break;
    case 'wild-draw-four':
      drawPenalty = DRAW_AMOUNTS['wild-draw-four'];
      skipNext = true;
      break;
    default:
      break;
  }

  const events: UnoEvent[] = [
    {
      type: 'play',
      uid: action.uid,
      detail: `${target.displayName} membuang ${card.kind}${isWild(card) ? '' : ` ${card.color}`}`,
    },
  ];
  if (isWild(card)) {
    events.push({ type: 'color-chosen', uid: action.uid, detail: `Warna aktif: ${activeColor}` });
  }

  let workingState: UnoState = {
    ...state,
    players,
    drawPile: state.drawPile,
    discardPile,
    activeColor,
    direction,
    pendingUnoUid: target.hand.length === 1 ? action.uid : null,
    turnIndex: state.turnIndex + 1,
    updatedAt: now,
    updatedBy: action.uid,
    version: state.version + 1,
    lastEvent: events[0]!,
    log: [...state.log, ...events],
  };

  if (drawPenalty > 0) {
    const victimIndex = nextIndex(playerIndex, direction, players.length);
    const victimUid = workingState.players[victimIndex]!.uid;
    const { state: penalized, events: drawEvents } = applyDrawPenalty(
      workingState,
      victimUid,
      drawPenalty,
      rng,
      now,
      action.uid,
      drawPenalty === 4 ? 'draw-four-penalty' : 'draw-penalty',
    );
    workingState = penalized;
    events.push(...drawEvents);
  }

  const step = skipNext ? 2 : 1;
  let cursor = playerIndex;
  for (let i = 0; i < step; i += 1) {
    cursor = nextIndex(cursor, direction, workingState.players.length);
  }

  workingState = {
    ...workingState,
    currentTurnUid: target.hand.length === 0 ? null : (workingState.players[cursor]?.uid ?? null),
    lastEvent: events.at(-1)!,
    log: [...state.log, ...events],
    version: workingState.version,
  };

  workingState = concludeIfWinner(workingState, action.uid, now);
  return { ok: true, state: workingState };
}

/** Membuang tangan pemain lain + draw pile sebelum state dikirim ke klien. */
export function redactForPlayer(state: UnoState, viewerUid: string): UnoState {
  return {
    ...state,
    drawPile: [],
    players: state.players.map((p) => (p.uid === viewerUid ? p : { ...p, hand: [] })),
  };
}

/** Total poin sisa tangan seorang pemain. */
export function handPoints(state: UnoState, uid: string): number {
  return (handOf(state, uid) ?? []).reduce((sum, card) => sum + cardPoints(card), 0);
}
