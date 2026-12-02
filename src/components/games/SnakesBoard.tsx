import { useMemo, useState } from 'react';
import type { SnakesState } from '@/games/snakes/engine';
import { boardOrder, describeSquare, type BoardConfig } from '@/games/snakes/boardConfig';
import { TurnIndicator } from './TurnIndicator';
import { Eyebrow, SurfaceCard } from '@/components/ui';

interface SnakesBoardProps {
  state: SnakesState;
  myUid: string | null;
  onRoll: (dice: number) => void;
  onResign: () => void;
}

function cellCenter(square: number, size: number): { x: number; y: number } {
  const order = boardOrder(size);
  const index = order.indexOf(square);
  const row = Math.floor(index / 10);
  const col = index % 10;
  return { x: col * 10 + 5, y: row * 10 + 5 };
}

/**
 * Papan Ular Tangga.
 * Interaksi (lempar dadu) hanya aktif pada giliran pemain yang melihat layar.
 */
export function SnakesBoard({ state, myUid, onRoll, onResign }: SnakesBoardProps) {
  const [rolling, setRolling] = useState(false);
  const board: BoardConfig = state.board;
  const order = useMemo(() => boardOrder(board.size), [board.size]);

  const isMyTurn = Boolean(myUid) && state.currentTurnUid === myUid;
  const canInteract = isMyTurn && state.status === 'playing' && state.awaitingRoll;

  const activeName =
    state.players.find((p) => p.uid === state.currentTurnUid)?.displayName ?? null;

  const tokenColors = ['bg-brass-400', 'bg-ember-400', 'bg-felt-400', 'bg-slateblue-400'];

  const roll = () => {
    if (!canInteract || rolling) return;
    setRolling(true);
    const dice = Math.floor(Math.random() * 6) + 1;
    window.setTimeout(() => {
      onRoll(dice);
      setRolling(false);
    }, 380);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <TurnIndicator
          activePlayerName={activeName}
          isMyTurn={isMyTurn}
          result={state.result}
          myUid={myUid}
          caption={
            state.lastEvent
              ? `Langkah terakhir: ${state.lastEvent.from} → ${state.lastEvent.to}${
                  state.lastEvent.effect === 'snake'
                    ? ' (ular!)'
                    : state.lastEvent.effect === 'ladder'
                      ? ' (tangga!)'
                      : state.lastEvent.overshoot
                        ? ' (melebihi kotak akhir)'
                        : ''
                }`
              : 'Lempar dadu untuk bergerak.'
          }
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <SurfaceCard tone="felt" className="p-3 sm:p-5">
          <div className="relative aspect-square w-full">
            {/* Grid kotak */}
            <div className="grid h-full w-full grid-cols-10 overflow-hidden rounded-xl border border-white/10">
              {order.map((square) => {
                const info = describeSquare(square, board);
                const playersHere = state.players.filter((p) => p.position === square);
                const isFinish = info.kind === 'finish';

                return (
                  <div
                    key={square}
                    className={`relative flex items-center justify-center border border-white/[0.05] ${
                      isFinish
                        ? 'bg-brass-500/25'
                        : info.kind === 'snake-head'
                          ? 'bg-ember-500/18'
                          : info.kind === 'ladder-bottom'
                            ? 'bg-brass-500/18'
                            : square % 2 === 0
                              ? 'bg-white/[0.03]'
                              : 'bg-black/10'
                    }`}
                  >
                    <span className="absolute left-0.5 top-0.5 font-mono text-[7px] font-bold leading-none text-cream-200/70 sm:text-[8px]">
                      {square}
                    </span>

                    {info.kind === 'snake-head' ? (
                      <span
                        className="flex h-3 w-3 items-center justify-center rounded-full border border-ember-400/70 bg-ember-500/35 text-[8px] font-bold leading-none text-ember-400 sm:h-4 sm:w-4 sm:text-[9px]"
                        title={`Kepala ular → kotak ${info.target}`}
                      >
                        ↓
                      </span>
                    ) : null}
                    {info.kind === 'ladder-bottom' ? (
                      <span
                        className="flex h-3 w-3 items-center justify-center rounded-full border border-brass-400/70 bg-brass-500/35 text-[8px] font-bold leading-none text-brass-300 sm:h-4 sm:w-4 sm:text-[9px]"
                        title={`Kaki tangga → kotak ${info.target}`}
                      >
                        ↑
                      </span>
                    ) : null}

                    {/* Token pemain */}
                    {playersHere.length > 0 ? (
                      <div className="absolute bottom-0.5 right-0.5 flex flex-wrap justify-end gap-[2px]">
                        {playersHere.map((player) => {
                          const colorIndex = state.players.findIndex((p) => p.uid === player.uid);
                          return (
                            <span
                              key={player.uid}
                              title={player.displayName}
                              className={`h-2 w-2 rounded-full ring-1 ring-black/40 sm:h-2.5 sm:w-2.5 ${
                                tokenColors[colorIndex % tokenColors.length]
                              }`}
                            />
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Lapisan ular & tangga — digambar tipis di atas kotak agar papan tetap terbaca. */}
            <svg
              viewBox="0 0 100 100"
              className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
              aria-hidden
            >
              {Object.entries(board.ladders).map(([from, to]) => {
                const a = cellCenter(Number(from), board.size);
                const b = cellCenter(Number(to), board.size);
                return (
                  <g key={`ladder-${from}`}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#D9A24B"
                      strokeWidth="0.8"
                      strokeLinecap="round"
                      opacity="0.5"
                    />
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#F2D499"
                      strokeWidth="0.22"
                      strokeLinecap="round"
                      opacity="0.65"
                    />
                  </g>
                );
              })}
              {Object.entries(board.snakes).map(([from, to]) => {
                const a = cellCenter(Number(from), board.size);
                const b = cellCenter(Number(to), board.size);
                const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.18;
                const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.18;
                return (
                  <path
                    key={`snake-${from}`}
                    d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                    fill="none"
                    stroke="#E06A54"
                    strokeWidth="0.8"
                    strokeLinecap="round"
                    opacity="0.5"
                  />
                );
              })}
            </svg>
          </div>
        </SurfaceCard>

        <div className="flex flex-col gap-6">
          {/* Dadu */}
          <SurfaceCard tone="brass" className="p-6">
            <Eyebrow className="mb-4">Lempar dadu</Eyebrow>
            <div className="flex items-center gap-5">
              <div
                className={`flex h-20 w-20 items-center justify-center rounded-2xl border border-brass-500/35 bg-ink-950/70 font-display text-4xl text-brass-300 ${
                  rolling ? 'animate-die-tumble' : ''
                }`}
              >
                {state.lastDice ?? '—'}
              </div>
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={roll}
                  disabled={!canInteract || rolling}
                  className="btn-brass px-6 py-3"
                >
                  {rolling ? 'Mengocok…' : canInteract ? 'Lempar dadu' : 'Menunggu giliran'}
                </button>
                <p className="text-[11px] leading-relaxed text-cream-300/70">
                  Angka yang melebihi sisa langkah ke kotak {board.size} membuat bidak tidak
                  bergerak.
                </p>
              </div>
            </div>
          </SurfaceCard>

          {/* Klasemen */}
          <SurfaceCard className="p-6">
            <Eyebrow className="mb-3">Posisi pemain</Eyebrow>
            <ul className="flex flex-col gap-2">
              {[...state.players]
                .sort((a, b) => b.position - a.position)
                .map((player) => {
                  const colorIndex = state.players.findIndex((p) => p.uid === player.uid);
                  const isMe = player.uid === myUid;
                  return (
                    <li
                      key={player.uid}
                      className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
                        isMe
                          ? 'border-brass-500/35 bg-brass-500/[0.08]'
                          : 'border-white/[0.07] bg-white/[0.02]'
                      }`}
                    >
                      <span
                        className={`h-3 w-3 rounded-full ring-1 ring-black/30 ${
                          tokenColors[colorIndex % tokenColors.length]
                        }`}
                      />
                      <span className="flex-1 truncate text-sm text-cream-100">
                        {player.displayName}
                        {isMe ? <span className="ml-2 text-[10px] text-brass-400">Anda</span> : null}
                      </span>
                      <span className="font-mono text-sm text-brass-300">
                        {player.position}
                        <span className="text-cream-400/50">/{board.size}</span>
                      </span>
                    </li>
                  );
                })}
            </ul>
          </SurfaceCard>

          <SurfaceCard className="p-5">
            <Eyebrow className="mb-2">Keterangan</Eyebrow>
            <ul className="flex flex-col gap-1.5 text-[11px] text-cream-300/70">
              <li>
                <span className="mr-2 inline-block h-2 w-2 rounded-full bg-ember-500" />
                Kepala ular — bidak turun ke ekornya.
              </li>
              <li>
                <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brass-500" />
                Kaki tangga — bidak naik ke puncaknya.
              </li>
              <li>
                <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brass-300" />
                Kotak {board.size} — tujuan akhir.
              </li>
            </ul>
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
