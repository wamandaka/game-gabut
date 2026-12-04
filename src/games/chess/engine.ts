import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { ActionResult } from '../../types/game';
import type {
  ChessAction,
  ChessColor,
  ChessMoveInput,
  ChessMoveRecord,
  ChessState,
  InitChessOptions,
} from './types';

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Kunci repetisi: hanya penempatan bidak + giliran + castling + en passant.
 * Dua field terakhir FEN (halfmove/fullmove clock) tidak boleh ikut menjadi kunci.
 */
export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

function failure(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

/** Membangun state catur awal yang murni. */
export function createChessState(options: InitChessOptions): ChessState {
  const startFen = options.startFen ?? DEFAULT_POSITION;
  const chess = new Chess(startFen);
  const fenParts = chess.fen().split(' ');
  const parsedHalfMoves = Number(fenParts[4] ?? 0);
  const parsedFullMoves = Number(fenParts[5] ?? 1);
  const players = options.players
    .slice()
    .sort((a, b) => a.seat - b.seat)
    .map((p) => ({
      uid: p.uid,
      displayName: p.displayName,
      seat: p.seat,
      // Warna disimpan eksplisit agar tidak perlu disimpulkan dari urutan array.
      color: p.color,
      connected: true,
    }));

  const white = options.players.find((p) => p.color === 'w');
  const black = options.players.find((p) => p.color === 'b');
  if (!white || !black) {
    throw new Error('createChessState membutuhkan tepat satu pemain putih dan satu pemain hitam.');
  }

  return {
    gameType: 'chess',
    status: 'playing',
    players,
    currentTurnUid: white.uid,
    turnIndex: 0,
    result: null,
    version: 1,
    updatedAt: options.now,
    updatedBy: options.actorUid,
    fen: chess.fen(),
    startFen,
    history: [],
    moveLog: [],
    turn: 'w',
    inCheck: chess.isCheck(),
    repetition: { [positionKey(chess.fen())]: 1 },
    halfMoves: Number.isFinite(parsedHalfMoves) ? parsedHalfMoves : 0,
    fullMoves: Number.isFinite(parsedFullMoves) ? parsedFullMoves : 1,
  };
}

function uidForColor(players: InitChessOptions['players'], color: ChessColor) {
  return players.find((p) => p.color === color)?.uid ?? null;
}

function concludeIfOver(
  state: ChessState,
  chess: Chess,
  players: InitChessOptions['players'],
  now: string,
  actorUid: string,
): ChessState {
  const key = positionKey(chess.fen());
  const repetitions = state.repetition[key] ?? 0;

  const isOver =
    chess.isCheckmate() ||
    chess.isStalemate() ||
    chess.isInsufficientMaterial() ||
    chess.isDrawByFiftyMoves() ||
    repetitions >= 3;

  if (!isOver) return state;

  const whiteUid = uidForColor(players, 'w');
  const blackUid = uidForColor(players, 'b');
  const loserColor: ChessColor = state.turn;
  const winnerUid = loserColor === 'w' ? blackUid : whiteUid;

  let result;
  if (chess.isCheckmate()) {
    result = {
      outcome: 'win' as const,
      winnerUids: winnerUid ? [winnerUid] : [],
      reason: 'checkmate',
    };
  } else if (chess.isStalemate()) {
    result = { outcome: 'draw' as const, winnerUids: [], reason: 'stalemate' };
  } else if (repetitions >= 3) {
    result = { outcome: 'draw' as const, winnerUids: [], reason: 'threefold-repetition' };
  } else if (chess.isDrawByFiftyMoves()) {
    result = { outcome: 'draw' as const, winnerUids: [], reason: 'fifty-move-rule' };
  } else {
    result = { outcome: 'draw' as const, winnerUids: [], reason: 'insufficient-material' };
  }

  return {
    ...state,
    status: 'finished',
    result,
    currentTurnUid: null,
    updatedAt: now,
    updatedBy: actorUid,
    version: state.version + 1,
  };
}

/**
 * Reducer murni untuk catur.
 * Tidak pernah memutasi `state`; langkah ilegal mengembalikan error tanpa perubahan.
 */
export function chessReducer(
  state: ChessState,
  action: ChessAction,
  context: { players: InitChessOptions['players']; now: string },
): ActionResult<ChessState> {
  const { players, now } = context;

  if (action.type === 'resign') {
    if (state.status !== 'playing') return failure('game-over', 'Permainan sudah selesai.');
    const winner = players.filter((p) => p.uid !== action.uid).map((p) => p.uid);
    return {
      ok: true,
      state: {
        ...clone(state),
        status: 'finished',
        result: { outcome: 'win', winnerUids: winner, reason: 'resignation' },
        currentTurnUid: null,
        updatedAt: now,
        updatedBy: action.uid,
        version: state.version + 1,
      },
    };
  }

  if (action.type === 'offerDraw') {
    if (state.status !== 'playing') return failure('game-over', 'Permainan sudah selesai.');
    return failure('draw-offer-unsupported', 'Penawaran seri harus disepakati kedua pemain di UI.');
  }

  if (state.status !== 'playing') return failure('game-over', 'Permainan sudah selesai.');
  if (state.result) return failure('game-over', 'Permainan sudah selesai.');

  const mover = players.find((p) => p.uid === action.uid);
  if (!mover) return failure('unknown-player', 'Pemain tidak terdaftar pada permainan ini.');
  if (state.currentTurnUid !== action.uid) {
    return failure('not-your-turn', 'Belum giliran Anda bergerak.');
  }

  const chess = new Chess(state.fen);

  // Beri pesan khusus bila langkah membutuhkan promosi tetapi tidak dipilih.
  // Tanpa ini pengguna hanya melihat "langkah tidak valid" yang menyesatkan.
  if (action.type === 'move' && !action.promotion) {
    const needsPromotion = chess
      .moves({ square: action.from as never, verbose: true })
      .some((m) => m.to === action.to && Boolean(m.promotion));
    if (needsPromotion) {
      return failure('promotion-required', 'Pilih bidak promosi (ratu/benteng/gajah/kuda).');
    }
  }

  let moveResult;
  try {
    moveResult =
      action.type === 'move'
        ? chess.move({
            from: action.from,
            to: action.to,
            ...(action.promotion ? { promotion: action.promotion } : {}),
          })
        : chess.move(action.san);
  } catch {
    moveResult = null;
  }

  if (!moveResult) {
    return failure(
      'illegal-move',
      'Langkah tidak valid atau membuat raja Anda skak.',
    );
  }

  const fenAfter = chess.fen();
  const halfMovesAfter = Number(fenAfter.split(' ')[4] ?? 0);
  const record: ChessMoveRecord = {
    san: moveResult.san,
    from: moveResult.from,
    to: moveResult.to,
    color: moveResult.color,
    piece: moveResult.piece,
    ...(moveResult.captured ? { captured: moveResult.captured } : {}),
    ...(moveResult.promotion ? { promotion: moveResult.promotion } : {}),
    flags: moveResult.flags,
    fenAfter,
    moveNumber: chess.moveNumber(),
  };

  const repetition = { ...state.repetition };
  const key = positionKey(fenAfter);
  repetition[key] = (repetition[key] ?? 0) + 1;

  const nextTurn: ChessColor = moveResult.color === 'w' ? 'b' : 'w';
  const nextUid = players.find((p) => p.color === nextTurn)?.uid ?? null;

  let next: ChessState = {
    ...clone(state),
    fen: fenAfter,
    history: [...state.history, moveResult.san],
    moveLog: [...state.moveLog, record],
    turn: nextTurn,
    inCheck: chess.isCheck(),
    repetition,
    halfMoves: Number.isFinite(halfMovesAfter) ? halfMovesAfter : 0,
    fullMoves: chess.moveNumber(),
    currentTurnUid: nextUid,
    turnIndex: state.turnIndex + 1,
    updatedAt: now,
    updatedBy: action.uid,
    version: state.version + 1,
  };

  next = concludeIfOver(next, chess, players, now, action.uid);
  return { ok: true, state: next };
}

/** Daftar langkah legal dari sebuah kotak (untuk UI). */
export function legalMovesFrom(fen: string, square: string): ChessMoveInput[] {
  const chess = new Chess(fen);
  return chess.moves({ square: square as never, verbose: true }).map((m) => ({
    from: m.from,
    to: m.to,
    ...(m.promotion ? { promotion: m.promotion as 'q' | 'r' | 'b' | 'n' } : {}),
  }));
}

/** Render papan sebagai matriks untuk keperluan UI/serialisasi. */
/**
 * Render papan sebagai matriks untuk keperluan UI/serialisasi.
 *
 * Penting: `chess.board()` mengembalikan `null` untuk kotak kosong, sehingga
 * nama kotaknya hilang. Nama kotak harus diisi ulang dari posisi baris/kolom,
 * kalau tidak tombol klik pada kotak kosong tidak akan pernah bisa menerima
 * langkah (pion tidak bisa bergerak ke kotak yang kosong).
 */
export function boardMatrix(
  fen: string,
): { square: string; type: string | null; color: string | null }[][] {
  const chess = new Chess(fen);
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  return chess.board().map((row, rowIndex) =>
    row.map((cell, colIndex) => ({
      square: `${files[colIndex]}${8 - rowIndex}`,
      type: cell ? cell.type : null,
      color: cell ? cell.color : null,
    })),
  );
}

/**
 * Evaluasi status posisi dari sebuah FEN.
 * Catatan: threefold repetition tidak bisa dievaluasi dari FEN tunggal karena
 * butuh riwayat posisi — gunakan `isThreefoldRepetition` dengan peta `repetition`.
 */
export function evaluateFen(fen: string): {
  isCheckmate: boolean;
  isStalemate: boolean;
  isDrawByFiftyMoves: boolean;
  isInsufficientMaterial: boolean;
  isCheck: boolean;
} {
  const chess = new Chess(fen);
  return {
    isCheckmate: chess.isCheckmate(),
    isStalemate: chess.isStalemate(),
    isDrawByFiftyMoves: chess.isDrawByFiftyMoves(),
    isInsufficientMaterial: chess.isInsufficientMaterial(),
    isCheck: chess.isCheck(),
  };
}

/** Apakah posisi `key` sudah terjadi minimal `threshold` kali (threefold repetition). */
export function isThreefoldRepetition(
  repetition: Record<string, number>,
  key: string,
  threshold = 3,
): boolean {
  return (repetition[key] ?? 0) >= threshold;
}
