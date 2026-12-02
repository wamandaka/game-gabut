/**
 * Definisi kartu UNO dan konstruksi dek standar 108 kartu.
 *
 * Komposisi dek:
 * - 4 warna (merah, kuning, hijau, biru) masing-masing 25 kartu:
 *   satu 0, dua 1..9, dua Skip, dua Reverse, dua Draw Two  -> 100 kartu
 * - 4 Wild + 4 Wild Draw Four                               ->   8 kartu
 * Total: 108 kartu.
 */

export type UnoColor = 'red' | 'yellow' | 'green' | 'blue';

export const UNO_COLORS: readonly UnoColor[] = ['red', 'yellow', 'green', 'blue'];

export type UnoCard =
  | { id: string; kind: 'number'; color: UnoColor; value: number }
  | { id: string; kind: 'skip'; color: UnoColor }
  | { id: string; kind: 'reverse'; color: UnoColor }
  | { id: string; kind: 'draw-two'; color: UnoColor }
  | { id: string; kind: 'wild' }
  | { id: string; kind: 'wild-draw-four' };

export type UnoCardKind = UnoCard['kind'];

/** Jumlah kartu yang harus ditarik saat kartu khusus dimainkan. */
export const DRAW_AMOUNTS: Record<UnoCardKind, number> = {
  number: 0,
  skip: 0,
  reverse: 0,
  'draw-two': 2,
  wild: 0,
  'wild-draw-four': 4,
};

export function isWild(card: UnoCard): card is Extract<UnoCard, { kind: 'wild' | 'wild-draw-four' }> {
  return card.kind === 'wild' || card.kind === 'wild-draw-four';
}

/** Warna efektif kartu untuk perbandingan dengan warna aktif. */
export function cardColor(card: UnoCard): UnoColor | null {
  return isWild(card) ? null : card.color;
}

/** Apakah `card` boleh dibuang di atas `top` dengan `activeColor`. */
export function isCardPlayable(card: UnoCard, top: UnoCard, activeColor: UnoColor): boolean {
  if (isWild(card)) return true;
  if (card.color === activeColor) return true;
  if (card.kind === 'number' && top.kind === 'number' && card.value === top.value) return true;
  return card.kind === top.kind && card.kind !== 'number';
}

function cardId(counter: { n: number }): string {
  counter.n += 1;
  return `c${counter.n}`;
}

/** Membangun dek baru yang lengkap berisi tepat 108 kartu. */
export function createDeck(): UnoCard[] {
  const counter = { n: 0 };
  const deck: UnoCard[] = [];

  for (const color of UNO_COLORS) {
    deck.push({ id: cardId(counter), kind: 'number', color, value: 0 });
    for (let value = 1; value <= 9; value += 1) {
      deck.push({ id: cardId(counter), kind: 'number', color, value });
      deck.push({ id: cardId(counter), kind: 'number', color, value });
    }
    for (const kind of ['skip', 'reverse', 'draw-two'] as const) {
      deck.push({ id: cardId(counter), kind, color });
      deck.push({ id: cardId(counter), kind, color });
    }
  }

  for (let i = 0; i < 4; i += 1) deck.push({ id: cardId(counter), kind: 'wild' });
  for (let i = 0; i < 4; i += 1) deck.push({ id: cardId(counter), kind: 'wild-draw-four' });

  return deck;
}

/** Fisher-Yates dengan RNG yang bisa disuntik agar deterministik untuk test. */
export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = out[i]!;
    const b = out[j]!;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

/** Ringkasan komposisi dek — dipakai test untuk memverifikasi 108 kartu. */
export function deckComposition(deck: UnoCard[]): {
  total: number;
  byColor: Record<UnoColor, number>;
  wild: number;
  wildDrawFour: number;
} {
  const byColor = { red: 0, yellow: 0, green: 0, blue: 0 } as Record<UnoColor, number>;
  let wild = 0;
  let wildDrawFour = 0;

  for (const card of deck) {
    if (card.kind === 'wild') wild += 1;
    else if (card.kind === 'wild-draw-four') wildDrawFour += 1;
    else byColor[card.color] += 1;
  }

  return { total: deck.length, byColor, wild, wildDrawFour };
}

/** Label pendek untuk UI. */
export function describeCard(card: UnoCard): string {
  switch (card.kind) {
    case 'number':
      return `${card.color} ${card.value}`;
    case 'skip':
      return `${card.color} skip`;
    case 'reverse':
      return `${card.color} reverse`;
    case 'draw-two':
      return `${card.color} draw two`;
    case 'wild':
      return 'wild';
    case 'wild-draw-four':
      return 'wild draw four';
  }
}
