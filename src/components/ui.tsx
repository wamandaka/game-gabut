import type { ReactNode } from 'react';

/** Permukaan kartu gelap dengan garis rambut kuningan. */
export function SurfaceCard({
  children,
  className = '',
  tone = 'ink',
}: {
  children: ReactNode;
  className?: string;
  tone?: 'ink' | 'felt' | 'brass';
}) {
  const tones: Record<string, string> = {
    ink: 'bg-ink-800/80 border-white/[0.07]',
    felt: 'bg-felt-700/70 border-felt-400/20',
    brass: 'bg-gradient-to-b from-brass-500/[0.12] to-brass-600/[0.04] border-brass-500/25',
  };
  return (
    <div className={`rounded-2xl border shadow-card backdrop-blur-sm ${tones[tone]} ${className}`}>
      {children}
    </div>
  );
}

/** Label kecil huruf kapital dengan jarak lebar. */
export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-400/80 ${className}`}
    >
      {children}
    </span>
  );
}

/** Judul display Fraunces dengan cahaya lampu di belakangnya. */
export function LampTitle({
  children,
  className = '',
  as: Tag = 'h1',
}: {
  children: ReactNode;
  className?: string;
  as?: 'h1' | 'h2' | 'h3';
}) {
  return (
    <div className="relative">
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-10 -inset-y-6 bg-[radial-gradient(60%_120%_at_50%_0%,rgba(232,188,107,0.20),transparent_72%)]"
      />
      <Tag className={`title-display relative text-cream-100 ${className}`}>{children}</Tag>
    </div>
  );
}

/** Pil status untuk giliran, koneksi, dan hasil. */
export function StatusPill({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'active' | 'danger' | 'success';
}) {
  const tones: Record<string, string> = {
    neutral: 'border-white/10 bg-white/[0.04] text-cream-300',
    active: 'border-brass-500/45 bg-brass-500/15 text-brass-300',
    danger: 'border-ember-500/45 bg-ember-500/15 text-ember-400',
    success: 'border-felt-400/45 bg-felt-500/15 text-felt-400',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

/** Panel kode ruangan dengan tombol salin. */
export function RoomCode({
  code,
  onCopy,
  copied,
}: {
  code: string;
  onCopy?: () => void;
  copied?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="rounded-xl border border-brass-500/25 bg-ink-950/60 px-5 py-3">
        <div className="mono-code">{code}</div>
      </div>
      {onCopy ? (
        <button type="button" onClick={onCopy} className="btn-ghost text-xs">
          {copied ? 'Tersalin' : 'Salin'}
        </button>
      ) : null}
    </div>
  );
}
