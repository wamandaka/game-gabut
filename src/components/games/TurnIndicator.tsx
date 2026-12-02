import type { GameResult } from '@/types/game';
import { StatusPill } from '@/components/ui';

export interface TurnIndicatorProps {
  /** Nama pemain yang sedang berturn, atau null. */
  activePlayerName: string | null;
  /** Apakah giliran pemain yang sedang melihat layar. */
  isMyTurn: boolean;
  result: GameResult | null;
  myUid: string | null;
  /** Tambahan informasi (mis. warna aktif UNO, ronde voting). */
  caption?: string;
}

/**
 * Indikator giliran + pesan hasil akhir yang dipakai semua papan permainan.
 */
export function TurnIndicator({
  activePlayerName,
  isMyTurn,
  result,
  myUid,
  caption,
}: TurnIndicatorProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {result ? (
        <>
          <StatusPill
            tone={result.outcome === 'draw' ? 'neutral' : result.winnerUids.includes(myUid ?? '') ? 'success' : 'danger'}
          >
            {result.outcome === 'draw' ? 'Seri' : 'Permainan selesai'}
          </StatusPill>
          <p className="text-sm text-cream-200">
            {result.outcome === 'draw'
              ? 'Permainan berakhir seri.'
              : result.winnerUids.includes(myUid ?? '')
                ? 'Anda menang!'
                : 'Anda kalah.'}
            <span className="ml-2 text-cream-300/60">({result.reason})</span>
          </p>
        </>
      ) : (
        <>
          <span
            className={`relative flex h-2.5 w-2.5 ${isMyTurn ? 'animate-pulse-soft' : ''}`}
            aria-hidden
          >
            <span
              className={`absolute inline-flex h-full w-full rounded-full ${
                isMyTurn ? 'bg-brass-400' : 'bg-cream-400/40'
              }`}
            />
          </span>
          <StatusPill tone={isMyTurn ? 'active' : 'neutral'}>
            {isMyTurn ? 'Giliran Anda' : 'Giliran lawan'}
          </StatusPill>
          {isMyTurn ? (
            <p className="text-sm text-cream-200">
              Silakan bergerak.
              {caption ? <span className="ml-2 text-cream-300/60">{caption}</span> : null}
            </p>
          ) : (
            <>
              {activePlayerName ? (
                <p className="text-sm text-cream-200">
                  Menunggu <span className="font-semibold text-brass-300">{activePlayerName}</span>
                </p>
              ) : null}
              {caption ? <p className="text-xs text-cream-300/65">{caption}</p> : null}
            </>
          )}
        </>
      )}
    </div>
  );
}
