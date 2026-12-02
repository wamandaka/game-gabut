import type { GameMeta } from './gameMeta';
import { GAME_RULES } from '@/config/constants';

interface GameCardProps {
  meta: GameMeta;
  selected: boolean;
  onSelect: () => void;
}

/** Kartu pilihan permainan di beranda. */
export function GameCard({ meta, selected, onSelect }: GameCardProps) {
  const rules = GAME_RULES[meta.type];

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`group relative flex h-full flex-col overflow-hidden rounded-2xl border p-6 text-left transition-all duration-300 ${
        selected
          ? `border-brass-500/60 bg-gradient-to-b ${meta.accent} ${meta.glow} -translate-y-1`
          : 'border-white/[0.08] bg-ink-800/70 hover:-translate-y-1 hover:border-white/20'
      }`}
    >
      {/* Semburan cahaya di sudut kartu. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full blur-2xl transition-opacity duration-300 ${
          selected ? 'opacity-60' : 'opacity-20 group-hover:opacity-40'
        }`}
        style={{ background: 'radial-gradient(circle, rgba(255,255,255,0.35), transparent 70%)' }}
      />

      <div className="relative mb-5 flex items-start justify-between">
        <span
          className={`flex h-12 w-12 items-center justify-center rounded-xl border text-2xl ${
            selected
              ? 'border-white/25 bg-white/15'
              : 'border-white/10 bg-white/[0.04] saturate-[0.7]'
          }`}
        >
          {meta.emblem}
        </span>
        <span
          className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${
            selected ? 'bg-black/20 text-white/80' : 'bg-white/[0.05] text-cream-300/70'
          }`}
        >
          {meta.players}
        </span>
      </div>

      <h3
        className={`title-display relative mb-1 text-2xl ${selected ? 'text-white' : 'text-cream-100'}`}
      >
        {meta.title}
      </h3>
      <p
        className={`relative mb-4 font-display text-sm italic ${
          selected ? 'text-white/85' : 'text-brass-400/85'
        }`}
      >
        {meta.tagline}
      </p>
      <p
        className={`relative mt-auto text-[12.5px] leading-relaxed ${
          selected ? 'text-white/80' : 'text-cream-300/70'
        }`}
      >
        {meta.description}
      </p>

      <div
        className={`relative mt-5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] ${
          selected ? 'text-white/90' : 'text-cream-400/60'
        }`}
      >
        <span>{selected ? 'Terpilih' : 'Pilih permainan'}</span>
        <span className="transition-transform group-hover:translate-x-1">→</span>
        <span className="ml-auto">
          {rules.minPlayers === rules.maxPlayers
            ? `${rules.minPlayers}`
            : `${rules.minPlayers}–${rules.maxPlayers}`}
        </span>
      </div>
    </button>
  );
}
