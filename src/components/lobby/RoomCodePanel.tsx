import { useState } from 'react';
import { Eyebrow, SurfaceCard } from '@/components/ui';

/** Panel kode ruangan: menampilkan kode 6 karakter dan tombol salin. */
export function RoomCodePanel({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API tidak tersedia (mis. konteks tidak aman) — abaikan.
      setCopied(false);
    }
  };

  return (
    <SurfaceCard tone="brass" className="p-6">
      <Eyebrow className="mb-3">Kode ruangan</Eyebrow>
      <div className="flex flex-wrap items-center gap-4">
        <div className="rounded-xl border border-brass-500/30 bg-ink-950/70 px-6 py-4">
          <div className="mono-code text-3xl">{code}</div>
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => void copy()} className="btn-brass px-4 py-2 text-xs">
            {copied ? 'Kode tersalin' : 'Salin kode'}
          </button>
          <p className="max-w-[14rem] text-[11px] leading-relaxed text-cream-300/70">
            Bagikan kode ini ke teman-teman agar mereka bisa bergabung langsung.
          </p>
        </div>
      </div>
    </SurfaceCard>
  );
}
