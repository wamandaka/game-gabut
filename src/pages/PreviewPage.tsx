import { useMemo, useState } from 'react';
import { ChessBoard } from '@/components/games/ChessBoard';
import { ImpostorRoom } from '@/components/games/ImpostorRoom';
import { SnakesBoard } from '@/components/games/SnakesBoard';
import { UnoTable } from '@/components/games/UnoTable';
import { Eyebrow, LampTitle, SurfaceCard } from '@/components/ui';
import { createChessState, chessReducer } from '@/games/chess/engine';
import type { ChessState } from '@/games/chess/types';
import { createSnakesState, snakesReducer } from '@/games/snakes/engine';
import type { SnakesState } from '@/games/snakes/engine';
import { createUnoState, unoReducer } from '@/games/uno/engine';
import type { UnoState } from '@/games/uno/engine';
import { createImpostorState, impostorReducer } from '@/games/impostor/engine';
import type { ImpostorState } from '@/games/impostor/engine';
import type { GameType } from '@/types/game';

const NOW = '2026-01-01T00:00:00.000Z';

function seededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function chessDemo(): ChessState {
  const players = [
    { uid: 'p0', displayName: 'Sari', color: 'w' as const, seat: 0 },
    { uid: 'p1', displayName: 'Budi', color: 'b' as const, seat: 1 },
  ];
  let state = createChessState({ players, now: NOW, actorUid: 'p0' });
  for (const [uid, from, to] of [
    ['p0', 'e2', 'e4'],
    ['p1', 'e7', 'e5'],
    ['p0', 'g1', 'f3'],
    ['p1', 'b8', 'c6'],
    ['p0', 'f1', 'b5'],
  ] as const) {
    const result = chessReducer(
      state,
      { type: 'move', uid, from, to },
      { players, now: NOW },
    );
    if (result.ok) state = result.state;
  }
  return state;
}

function snakesDemo(): SnakesState {
  const players = [
    { uid: 'p0', displayName: 'Sari', seat: 0 },
    { uid: 'p1', displayName: 'Budi', seat: 1 },
    { uid: 'p2', displayName: 'Citra', seat: 2 },
    { uid: 'p3', displayName: 'Dodi', seat: 3 },
  ];
  let state = createSnakesState({ players, now: NOW, actorUid: 'p0' });
  for (const [uid, dice] of [
    ['p0', 4],
    ['p1', 2],
    ['p2', 6],
    ['p3', 1],
    ['p0', 3],
  ] as const) {
    const result = snakesReducer(state, { type: 'move', uid, dice }, { now: NOW });
    if (result.ok) state = result.state;
  }
  return state;
}

function unoDemo(): UnoState {
  const players = [
    { uid: 'p0', displayName: 'Sari', seat: 0 },
    { uid: 'p1', displayName: 'Budi', seat: 1 },
    { uid: 'p2', displayName: 'Citra', seat: 2 },
    { uid: 'p3', displayName: 'Dodi', seat: 3 },
  ];
  let state = createUnoState({ players, now: NOW, actorUid: 'p0', rng: seededRng(11) });
  for (let i = 0; i < 3; i += 1) {
    const uid = state.currentTurnUid;
    if (!uid) break;
    const result = unoReducer(state, { type: 'draw', uid }, { now: NOW, rng: seededRng(11 + i) });
    if (result.ok) state = result.state;
  }
  return state;
}

function impostorDemo(): ImpostorState {
  const players = Array.from({ length: 6 }, (_, i) => ({
    uid: `p${i}`,
    displayName: ['Sari', 'Budi', 'Citra', 'Dodi', 'Eka', 'Fajar'][i]!,
    seat: i,
  }));
  let state = createImpostorState({ players, now: NOW, actorUid: 'p0', rng: seededRng(5) });
  const opened = impostorReducer(state, { type: 'startVoting', uid: 'p0' }, { now: NOW });
  if (opened.ok) state = opened.state;
  const voted = impostorReducer(
    state,
    { type: 'castVote', uid: 'p0', targetUid: 'p3' },
    { now: NOW },
  );
  if (voted.ok) state = voted.state;
  return state;
}

const TABS: Array<{ id: GameType; label: string }> = [
  { id: 'chess', label: 'Catur' },
  { id: 'snakes', label: 'Ular Tangga' },
  { id: 'uno', label: 'UNO' },
  { id: 'impostor', label: 'Find the Impostor' },
];

/**
 * Galeri pratinjau UI — hanya tersedia di mode pengembangan.
 * Menampilkan keempat papan dengan state hasil engine sungguhan
 * agar tata letak dapat diperiksa tanpa Firebase.
 */
export default function PreviewPage() {
  const [tab, setTab] = useState<GameType>('snakes');
  const [done] = useState(() => ({
    chess: chessDemo(),
    snakes: snakesDemo(),
    uno: unoDemo(),
    impostor: impostorDemo(),
  }));

  const noop = useMemo(() => () => undefined, []);

  return (
    <div className="flex flex-col gap-8 pt-4">
      <div>
        <Eyebrow className="mb-3">Pratinjau UI · hanya mode dev</Eyebrow>
        <LampTitle className="text-4xl">Galeri papan permainan</LampTitle>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-cream-300/75">
          Semua papan di bawah ini dirender dari state yang dihasilkan engine sungguhan —
          bukan gambar statis. Gunakan untuk memeriksa tata letak pada lebar 360px dan 1280px.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={tab === item.id ? 'btn-brass px-5 py-2.5 text-xs' : 'btn-ghost px-5 py-2.5 text-xs'}
          >
            {item.label}
          </button>
        ))}
      </div>

      <SurfaceCard className="p-5 sm:p-8">
        {tab === 'chess' ? (
          <ChessBoard state={done.chess} myUid="p0" onMove={noop} onResign={noop} />
        ) : null}
        {tab === 'snakes' ? (
          <SnakesBoard state={done.snakes} myUid="p0" onRoll={noop} onResign={noop} />
        ) : null}
        {tab === 'uno' ? (
          <UnoTable
            state={done.uno}
            myUid={done.uno.currentTurnUid}
            onPlay={noop}
            onDraw={noop}
            onSayUno={noop}
            onPenalizeUno={noop}
            onResign={noop}
          />
        ) : null}
        {tab === 'impostor' ? (
          <ImpostorRoom
            state={done.impostor}
            myUid="p0"
            onStartVoting={noop}
            onVote={noop}
            onResolveVotes={noop}
            onResign={noop}
            onExit={noop}
          />
        ) : null}
      </SurfaceCard>
    </div>
  );
}
