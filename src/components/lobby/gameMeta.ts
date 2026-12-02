import type { GameType } from '@/types/game';

export interface GameMeta {
  type: GameType;
  title: string;
  tagline: string;
  description: string;
  accent: string;
  glow: string;
  emblem: string;
  players: string;
}

export const GAME_META: Record<GameType, GameMeta> = {
  chess: {
    type: 'chess',
    title: 'Catur',
    tagline: 'Dua pikiran, satu papan',
    description:
      'Langkah tervalidasi penuh — skakmat, stalemate, en passant, castling, promosi, sampai remis 50-move dan threefold.',
    accent: 'from-felt-500 to-felt-700',
    glow: 'shadow-[0_24px_60px_-28px_rgba(43,122,92,0.8)]',
    emblem: '♞',
    players: '2 pemain',
  },
  snakes: {
    type: 'snakes',
    title: 'Ular Tangga',
    tagline: 'Dadu, tangga, dan nasib',
    description:
      'Lempar dadu, panjat tangga, hindari ular. Angka yang melebihi kotak terakhir membuat bidak tetap di tempat.',
    accent: 'from-brass-500 to-brass-600',
    glow: 'shadow-[0_24px_60px_-28px_rgba(217,162,75,0.8)]',
    emblem: '⚀',
    players: '2–4 pemain',
  },
  uno: {
    type: 'uno',
    title: 'UNO',
    tagline: 'Buang kartu, teriak UNO',
    description:
      'Dek 108 kartu, Skip, Reverse, Draw Two, Wild, sampai Wild Draw Four yang hanya sah saat Anda benar-benar kehabisan warna.',
    accent: 'from-ember-500 to-ember-600',
    glow: 'shadow-[0_24px_60px_-28px_rgba(200,80,60,0.8)]',
    emblem: '🃏',
    players: '2–6 pemain',
  },
  impostor: {
    type: 'impostor',
    title: 'Find the Impostor',
    tagline: 'Satu di antara kita berbohong',
    description:
      'Satu kata rahasia, satu impostor. Diskusikan, tuduh, lalu voting terbuka — sampai impostor terungkap.',
    accent: 'from-slateblue-500 to-[#2C3F58]',
    glow: 'shadow-[0_24px_60px_-28px_rgba(78,108,142,0.85)]',
    emblem: '🎭',
    players: '4–10 pemain',
  },
};
