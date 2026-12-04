import type { BaseGameState, GamePlayer, GameResult } from '../../types/game';

export type ChessColor = 'w' | 'b';

export interface ChessMoveRecord {
  /** Notasi SAN, mis. "Nf3", "exd8=Q+". */
  san: string;
  from: string;
  to: string;
  color: ChessColor;
  piece: string;
  captured?: string;
  promotion?: string;
  flags: string;
  /** FEN setelah langkah dieksekusi. */
  fenAfter: string;
  /** Nomor langkah penuh (1 = setelah 1... ) */
  moveNumber: number;
}

/**
 * Pemain catur beserta warnanya.
 *
 * Warna DISIMPAN di state, tidak disimpulkan dari urutan array. Menyimpulkannya
 * dari indeks (`players[0] === putih`) rapuh: bila urutan array berbeda dari
 * urutan kursi, warna tersalin diam-diam dan UI menjadi salah paham siapa
 * pemilik bidak serta langkah mana yang legal.
 */
export interface ChessPlayerState extends GamePlayer {
  color: ChessColor;
}

export interface ChessState extends BaseGameState<ChessPlayerState> {
  gameType: 'chess';
  /** Posisi papan dalam FEN. */
  fen: string;
  /** FEN awal permainan. */
  startFen: string;
  /** Riwayat langkah dalam SAN (untuk threefold repetition). */
  history: string[];
  moveLog: ChessMoveRecord[];
  /** Warna yang sedang bergerak. */
  turn: ChessColor;
  /** True bila raja yang bergerak sedang skak. */
  inCheck: boolean;
  /** Posisi yang pernah terjadi { fen -> jumlah kemunculan }. */
  repetition: Record<string, number>;
  /** Setengah langkah sejak capture/pawn move terakhir (50-move rule). */
  halfMoves: number;
  /** Hitungan langkah penuh. */
  fullMoves: number;
}

export type ChessAction =
  | {
      type: 'move';
      uid: string;
      from: string;
      to: string;
      promotion?: 'q' | 'r' | 'b' | 'n';
    }
  | { type: 'moveSan'; uid: string; san: string }
  | { type: 'resign'; uid: string }
  | { type: 'offerDraw'; uid: string };

export interface ChessPlayerConfig {
  uid: string;
  displayName: string;
  /** Warna yang dimainkan pemain. */
  color: ChessColor;
  seat: number;
  connected?: boolean;
}

export interface InitChessOptions {
  players: ChessPlayerConfig[];
  startFen?: string;
  now: string;
  actorUid: string;
}

export type ChessMoveInput = {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
};

export type { GamePlayer, GameResult };
