import { useMemo, useState } from 'react';
import type { UnoState } from '@/games/uno/engine';
import { canPlayCard, canPlayDrawFour, cardPoints, handPoints } from '@/games/uno/engine';
import type { UnoCard, UnoColor } from '@/games/uno/cards';
import { describeCard, isWild } from '@/games/uno/cards';
import { TurnIndicator } from './TurnIndicator';
import { Eyebrow, SurfaceCard, StatusPill } from '@/components/ui';

const COLOR_TOKENS: Record<UnoColor, { bg: string; text: string; label: string }> = {
  red: { bg: 'bg-[#C8412F]', text: 'text-white', label: 'Merah' },
  yellow: { bg: 'bg-[#E0A64B]', text: 'text-ink-950', label: 'Kuning' },
  green: { bg: 'bg-[#2F8F5B]', text: 'text-white', label: 'Hijau' },
  blue: { bg: 'bg-[#3C6E9E]', text: 'text-white', label: 'Biru' },
};

const WILD_COLOR: { bg: string; text: string } = {
  bg: 'bg-gradient-to-br from-[#C8412F] via-[#E0A64B] to-[#3C6E9E]',
  text: 'text-white',
};

interface UnoTableProps {
  state: UnoState;
  myUid: string | null;
  onPlay: (cardIndex: number, chosenColor?: UnoColor) => void;
  onDraw: () => void;
  onSayUno: () => void;
  onPenalizeUno: (targetUid: string) => void;
  onResign: () => void;
}

/**
 * Meja UNO.
 * Hanya tangan milik pemain yang ditampilkan; kontrol dinonaktifkan
 * di luar giliran.
 */
export function UnoTable({
  state,
  myUid,
  onPlay,
  onDraw,
  onSayUno,
  onPenalizeUno,
  onResign,
}: UnoTableProps) {
  const [pendingWild, setPendingWild] = useState<number | null>(null);

  const me = state.players.find((p) => p.uid === myUid) ?? null;
  const isMyTurn = Boolean(myUid) && state.currentTurnUid === myUid;
  const canInteract = isMyTurn && state.status === 'playing';

  const top = state.discardPile[state.discardPile.length - 1] ?? null;
  const activeName =
    state.players.find((p) => p.uid === state.currentTurnUid)?.displayName ?? null;

  const myHand = useMemo(() => me?.hand ?? [], [me]);
  const playableIndexes = useMemo(
    () =>
      myHand
        .map((_, index) => index)
        .filter((index) => canPlayCard(state, myUid ?? '', index)),
    [myHand, state, myUid],
  );

  const drawFourVerdict = me ? canPlayDrawFour(state, me.uid) : null;

  const handleCard = (index: number) => {
    if (!canInteract) return;
    const card = myHand[index];
    if (!card) return;
    if (isWild(card)) {
      setPendingWild(index);
      return;
    }
    onPlay(index);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <TurnIndicator
          activePlayerName={activeName}
          isMyTurn={isMyTurn}
          result={state.result}
          myUid={myUid}
          caption={`Arah: ${state.direction === 1 ? 'searah jarum jam' : 'berlawanan jarum jam'} · dek: ${state.drawPile.length} kartu`}
        />
        <div className="flex items-center gap-2">
          <StatusPill tone="active">Warna aktif: {COLOR_TOKENS[state.activeColor].label}</StatusPill>
          <button
            type="button"
            onClick={onResign}
            disabled={state.status !== 'playing'}
            className="btn-ember px-4 py-2 text-xs"
          >
            Menyerah
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.25fr_1fr]">
        {/* Meja */}
        <SurfaceCard tone="felt" className="relative overflow-hidden p-6">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_40%,rgba(255,255,255,0.10),transparent_70%)]"
          />

          <div className="relative flex flex-col items-center gap-6">
            <Eyebrow className="text-felt-400">Buangan</Eyebrow>

            <div className="flex items-center gap-6">
              {/* Tumpukan tarik */}
              <button
                type="button"
                onClick={onDraw}
                disabled={!canInteract}
                className="group relative h-28 w-20 rounded-xl border-2 border-white/15 bg-gradient-to-br from-ink-700 to-ink-900 shadow-chip transition-transform enabled:hover:-translate-y-1 disabled:opacity-45"
                title="Ambil satu kartu"
              >
                <span className="absolute inset-2 rounded-lg border border-white/10" />
                <span className="absolute inset-0 flex items-center justify-center font-display text-xs text-cream-300/70">
                  {state.drawPile.length}
                </span>
              </button>

              {/* Kartu teratas */}
              <div className="relative">
                <div
                  aria-hidden
                  className="absolute -inset-4 rounded-full blur-xl"
                  style={{
                    background: `radial-gradient(circle, ${
                      isWild(top ?? { id: '', kind: 'wild' })
                        ? 'rgba(232,188,107,0.5)'
                        : COLOR_TOKENS[state.activeColor].bg.replace('bg-[', 'rgba(')
                    }, transparent 70%)`,
                    opacity: 0.35,
                  }}
                />
                {top ? <UnoCardView card={top} /> : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <StatusPill tone="neutral">
                {state.players.reduce((sum, p) => sum + p.hand.length, 0)} kartu di tangan
              </StatusPill>
              <StatusPill tone="neutral">Buangan: {state.discardPile.length}</StatusPill>
              {state.pendingUnoUid ? (
                <StatusPill tone="danger">
                  {state.players.find((p) => p.uid === state.pendingUnoUid)?.displayName} harus
                  teriak UNO
                </StatusPill>
              ) : null}
            </div>
          </div>

          {/* Kursi pemain lain */}
          <div className="relative mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {state.players
              .filter((p) => p.uid !== myUid)
              .map((player) => {
                const isTurn = player.uid === state.currentTurnUid;
                return (
                  <div
                    key={player.uid}
                    className={`rounded-xl border px-4 py-3 ${
                      isTurn
                        ? 'border-brass-500/50 bg-brass-500/[0.12]'
                        : 'border-white/[0.07] bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-cream-100">
                        {player.displayName}
                      </span>
                      <span className="font-mono text-xs text-brass-300">
                        {player.hand.length} kartu
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-cream-300/60">
                        {handPoints(state, player.uid)} poin
                      </span>
                      {player.hand.length === 1 && !player.unoCalled ? (
                        <button
                          type="button"
                          onClick={() => onPenalizeUno(player.uid)}
                          disabled={state.status !== 'playing'}
                          className="ml-auto rounded-full border border-ember-500/40 bg-ember-500/15 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-ember-400"
                        >
                          Tegur UNO
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
          </div>
        </SurfaceCard>

        {/* Tangan pemain */}
        <SurfaceCard className="flex flex-col gap-5 p-6">
          <div className="flex items-center justify-between">
            <Eyebrow>Kartu Anda ({myHand.length})</Eyebrow>
            <div className="flex items-center gap-2">
              {me && me.hand.length === 1 && !me.unoCalled ? (
                <button type="button" onClick={onSayUno} className="btn-brass px-4 py-2 text-xs">
                  Teriak UNO!
                </button>
              ) : null}
              <button
                type="button"
                onClick={onDraw}
                disabled={!canInteract}
                className="btn-ghost px-4 py-2 text-xs"
              >
                Ambil kartu
              </button>
            </div>
          </div>

          {me && drawFourVerdict && !drawFourVerdict.legal ? (
            <p className="rounded-xl border border-ember-500/30 bg-ember-500/10 px-4 py-3 text-[11px] leading-relaxed text-ember-400">
              Anda masih memegang kartu berwarna{' '}
              <strong>{COLOR_TOKENS[state.activeColor].label}</strong>, sehingga Wild Draw Four
              tidak sah dan akan dikenai penalti 4 kartu.
            </p>
          ) : null}

          {myHand.length === 0 ? (
            <p className="text-xs text-cream-300/60">
              Tangan kosong — Anda sudah membuang semua kartu.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {myHand.map((card, index) => {
                const playable = playableIndexes.includes(index);
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleCard(index)}
                    disabled={!canInteract || !playable}
                    title={`${describeCard(card)} · ${cardPoints(card)} poin`}
                    className={`transition-transform ${
                      playable && canInteract ? 'hover:-translate-y-1.5' : 'opacity-55'
                    }`}
                  >
                    <UnoCardView card={card} compact />
                  </button>
                );
              })}
            </div>
          )}

          {state.log.length > 0 ? (
            <div>
              <Eyebrow className="mb-2">Catatan permainan</Eyebrow>
              <ol className="flex max-h-36 flex-col gap-1 overflow-y-auto text-[11px] text-cream-300/70">
                {state.log
                  .slice(-12)
                  .reverse()
                  .map((event, index) => (
                    <li key={`${event.type}-${index}`} className="flex gap-2">
                      <span className="text-brass-400/70">·</span>
                      <span>{event.detail}</span>
                    </li>
                  ))}
              </ol>
            </div>
          ) : null}
        </SurfaceCard>
      </div>

      {/* Dialog pilih warna untuk Wild */}
      {pendingWild !== null ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-950/80 px-6">
          <SurfaceCard className="w-full max-w-sm p-6">
            <Eyebrow className="mb-2">Kartu Wild</Eyebrow>
            <h3 className="title-display mb-4 text-xl text-cream-100">Pilih warna aktif</h3>
            <div className="grid grid-cols-2 gap-3">
              {(Object.keys(COLOR_TOKENS) as UnoColor[]).map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => {
                    onPlay(pendingWild, color);
                    setPendingWild(null);
                  }}
                  className={`btn ${COLOR_TOKENS[color].bg} ${COLOR_TOKENS[color].text} py-4`}
                >
                  {COLOR_TOKENS[color].label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingWild(null)}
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

function UnoCardView({ card, compact = false }: { card: UnoCard; compact?: boolean }) {
  const wild = isWild(card);
  const style = wild ? WILD_COLOR : COLOR_TOKENS[card.color];
  const size = compact ? 'h-24 w-full' : 'h-32 w-24';

  return (
    <div
      className={`relative flex ${size} flex-col items-center justify-center rounded-xl border-2 border-white/25 ${style.bg} ${style.text} shadow-chip`}
    >
      <div className="absolute inset-1.5 rounded-lg border border-white/20" />
      <span className={wild ? 'font-display text-2xl leading-none' : 'font-sans text-[26px] font-bold leading-none tracking-tight'}>
        {wild ? '★' : card.kind === 'number' ? card.value : symbolFor(card.kind)}
      </span>
      <span className="mt-1 text-[8px] font-semibold uppercase tracking-[0.14em] opacity-80">
        {wild ? (card.kind === 'wild' ? 'Wild' : '+4') : card.kind === 'number' ? '' : card.kind}
      </span>
    </div>
  );
}

function symbolFor(kind: UnoCard['kind']): string {
  switch (kind) {
    case 'skip':
      return '∅';
    case 'reverse':
      return '⇄';
    case 'draw-two':
      return '+2';
    default:
      return '';
  }
}
