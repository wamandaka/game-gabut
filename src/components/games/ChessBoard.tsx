import { useMemo, useState } from 'react';
import type { ChessState } from '@/games/chess/types';
import { boardMatrix, legalMovesFrom } from '@/games/chess/engine';
import { TurnIndicator } from './TurnIndicator';
import { Eyebrow, SurfaceCard } from '@/components/ui';

const GLYPHS: Record<string, string> = {
  wk: '♔',
  wq: '♕',
  wr: '♖',
  wb: '♗',
  wn: '♘',
  wp: '♙',
  bk: '♚',
  bq: '♛',
  br: '♜',
  bb: '♝',
  bn: '♞',
  bp: '♟',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

interface ChessBoardProps {
  state: ChessState;
  myUid: string | null;
  onMove: (move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => void;
  onResign: () => void;
}

/**
 * Papan catur.
 * Interaksi hanya aktif pada giliran pemain yang sedang melihat layar;
 * di luar giliran kontrol dinonaktifkan.
 */
export function ChessBoard({ state, myUid, onMove, onResign }: ChessBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(null);

  // Warna diambil dari state pemain, bukan dari urutan array.
  const myColor = useMemo(() => {
    if (!myUid) return null;
    return state.players.find((p) => p.uid === myUid)?.color ?? null;
  }, [myUid, state.players]);

  const isMyTurn = Boolean(myUid) && state.currentTurnUid === myUid;
  const canInteract = isMyTurn && state.status === 'playing';
  const orientation: 'w' | 'b' = myColor === 'b' ? 'b' : 'w';

  const matrix = useMemo(() => boardMatrix(state.fen), [state.fen]);
  const squares = useMemo(() => {
    const list: { square: string; type: string | null; color: string | null }[] = [];
    for (const row of matrix) {
      for (const cell of row) {
        list.push({ square: cell.square, type: cell.type, color: cell.color });
      }
    }
    return list;
  }, [matrix]);

  const legalTargets = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set(legalMovesFrom(state.fen, selected).map((m) => m.to));
  }, [selected, state.fen]);

  const activeName =
    state.players.find((p) => p.uid === state.currentTurnUid)?.displayName ?? null;

  const handleSquare = (square: string) => {
    if (!canInteract) return;

    if (selected && legalTargets.has(square)) {
      const moves = legalMovesFrom(state.fen, selected).filter((m) => m.to === square);
      const needsPromotion = moves.some((m) => m.promotion);
      if (needsPromotion) {
        setPendingPromotion({ from: selected, to: square });
        setSelected(null);
        return;
      }
      onMove({ from: selected, to: square });
      setSelected(null);
      return;
    }

    const piece = squares.find((s) => s.square === square);
    const ownPiece = piece && myColor && piece.color === myColor;
    setSelected(ownPiece ? square : null);
  };

  // Susun ulang untuk orientasi papan milik pemain.
  const ordered = useMemo(() => {
    const rows: typeof squares = [];
    const chunk = 8;
    for (let r = 0; r < 8; r += 1) {
      const row = squares.slice(r * chunk, r * chunk + chunk);
      const flippedRow = orientation === 'b' ? [...row].reverse() : row;
      rows.push(...flippedRow);
    }
    return orientation === 'b' ? rows.reverse() : rows;
  }, [squares, orientation]);

  const rankLabels = orientation === 'w'
    ? ['8', '7', '6', '5', '4', '3', '2', '1']
    : ['1', '2', '3', '4', '5', '6', '7', '8'];
  const fileLabels = orientation === 'w' ? FILES : [...FILES].reverse();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <TurnIndicator
          activePlayerName={activeName}
          isMyTurn={isMyTurn}
          result={state.result}
          myUid={myUid}
          caption={`Langkah ke-${state.turnIndex + 1} · ${state.history.length} langkah tercatat`}
        />
        <button
          type="button"
          onClick={onResign}
          disabled={state.status !== 'playing'}
          className="btn-ember px-4 py-2 text-xs"
        >
          Menyerah
        </button>
      </div>

      <SurfaceCard tone="felt" className="p-4 sm:p-6">
        <div className="flex gap-2">
          {/* Label peringkat */}
          <div className="hidden w-5 flex-col justify-between py-1 sm:flex">
            {rankLabels.map((label) => (
              <span
                key={label}
                className="flex h-full items-center justify-center font-mono text-[10px] text-cream-300/50"
              >
                {label}
              </span>
            ))}
          </div>

          <div className="flex flex-1 flex-col gap-2">
            <div className="grid grid-cols-8 overflow-hidden rounded-xl border border-white/10">
              {ordered.map((cell, index) => {
                const row = Math.floor(index / 8);
                const col = index % 8;
                const isDark = (row + col) % 2 === 1;
                const isSelected = selected === cell.square;
                const isTarget = legalTargets.has(cell.square);
                const glyph = cell.type && cell.color ? GLYPHS[cell.color + cell.type] : null;

                return (
                  <button
                    key={cell.square || index}
                    type="button"
                    onClick={() => handleSquare(cell.square)}
                    disabled={!canInteract}
                    aria-label={cell.square || `kotak ${index + 1}`}
                    className={`relative flex aspect-square items-center justify-center text-[clamp(1.1rem,4.2vw,2.2rem)] leading-none transition-colors ${
                      isDark ? 'bg-felt-700' : 'bg-felt-500/70'
                    } ${
                      isSelected
                        ? 'ring-2 ring-inset ring-brass-400'
                        : isTarget
                          ? 'ring-2 ring-inset ring-brass-400/55'
                          : ''
                    } ${canInteract ? 'cursor-pointer hover:brightness-110' : 'cursor-default'}`}
                  >
                    {isTarget && !glyph ? (
                      <span className="h-2 w-2 rounded-full bg-brass-400/70" />
                    ) : null}
                    {glyph ? (
                      /**
                       * Bidak diberi cakram berlawanan warna agar langsung
                       * terbaca di atas kotak terang maupun gelap.
                       * Sengaja memakai inline style, bukan kelas Tailwind
                       * arbitrary, supaya tidak bergantung pada pemindaian kelas.
                       */
                      <span
                        className="select-none leading-none"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '1.28em',
                          height: '1.28em',
                          borderRadius: '999px',
                          background: cell.color === 'w' ? '#F4EDE2' : '#17120E',
                          color: cell.color === 'w' ? '#17120E' : '#F4EDE2',
                          border:
                            cell.color === 'w'
                              ? '1px solid rgba(23,18,14,0.35)'
                              : '1px solid rgba(244,237,226,0.45)',
                          boxShadow: '0 2px 5px rgba(0,0,0,0.45)',
                          fontSize: '0.86em',
                        }}
                      >
                        {glyph}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Label berkas */}
            <div className="grid grid-cols-8">
              {fileLabels.map((label) => (
                <span
                  key={label}
                  className="text-center font-mono text-[10px] uppercase text-cream-300/50"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* Riwayat langkah */}
      <SurfaceCard className="p-5">
        <Eyebrow className="mb-3">Riwayat langkah</Eyebrow>
        {state.moveLog.length === 0 ? (
          <p className="text-xs text-cream-300/60">Belum ada langkah. Putih bergerak lebih dulu.</p>
        ) : (
          <ol className="flex max-h-52 flex-wrap gap-x-4 gap-y-1.5 overflow-y-auto font-mono text-xs text-cream-200/85">
            {state.moveLog.map((move, index) => {
              const isWhiteMove = index % 2 === 0;
              return (
                <li key={`${move.san}-${index}`} className="flex items-center gap-1.5">
                  {isWhiteMove ? (
                    <span className="text-cream-400/50">{Math.floor(index / 2) + 1}.</span>
                  ) : null}
                  <span className={move.color === 'w' ? 'text-cream-100' : 'text-cream-300/70'}>
                    {move.san}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </SurfaceCard>

      {/* Dialog promosi pion */}
      {pendingPromotion ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-950/80 px-6">
          <SurfaceCard className="w-full max-w-sm p-6">
            <Eyebrow className="mb-2">Promosi pion</Eyebrow>
            <h3 className="title-display mb-4 text-xl text-cream-100">Pilih bidak baru</h3>
            <div className="grid grid-cols-4 gap-3">
              {(
                [
                  ['q', '♕', 'Ratu'],
                  ['r', '♖', 'Benteng'],
                  ['b', '♗', 'Gajah'],
                  ['n', '♘', 'Kuda'],
                ] as const
              ).map(([value, glyph, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    onMove({
                      from: pendingPromotion.from,
                      to: pendingPromotion.to,
                      promotion: value,
                    });
                    setPendingPromotion(null);
                  }}
                  className="btn-ghost flex flex-col items-center gap-2 py-4 text-2xl"
                >
                  <span>{glyph}</span>
                  <span className="text-[10px] uppercase tracking-[0.16em]">{label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="btn-ghost mt-4 w-full"
            >
              Batal
            </button>
          </SurfaceCard>
        </div>
      ) : null}
    </div>
  );
}
