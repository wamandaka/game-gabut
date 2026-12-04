import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useGameState } from '@/hooks/useGameState';
import { usePresence } from '@/hooks/usePresence';
import { useRoom } from '@/hooks/useRoom';
import { ChessBoard } from '@/components/games/ChessBoard';
import { ImpostorRoom } from '@/components/games/ImpostorRoom';
import { SnakesBoard } from '@/components/games/SnakesBoard';
import { UnoTable } from '@/components/games/UnoTable';
import { GAME_META } from '@/components/lobby/gameMeta';
import { Eyebrow, LampTitle, SurfaceCard, StatusPill } from '@/components/ui';
import type { BaseGameState, GameType } from '@/types/game';
import type { ChessState } from '@/games/chess/types';
import type { SnakesState } from '@/games/snakes/engine';
import type { UnoState } from '@/games/uno/engine';
import type { ImpostorState } from '@/games/impostor/engine';

/**
 * Halaman permainan: memuat state real-time dari Firestore lalu
 * merender papan yang sesuai dengan jenis permainan ruangan.
 */
export default function GamePage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { user, displayName } = useAuth();
  const uid = user?.uid ?? null;

  const { room, error: roomError, notFound, leaveRoom } = useRoom(uid, displayName, roomId);
  const { onlineUids } = usePresence(roomId ?? null, uid);

  const gameType: GameType | null = room?.gameType ?? null;

  const { state, loading, error, stale, warnings, sendAction, clearError } =
    useGameState<BaseGameState>(roomId ?? null, gameType ?? 'chess', uid);

  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (room && room.status === 'waiting') {
      navigate(`/room/${room.id}`, { replace: true });
    }
  }, [room, navigate]);

  useEffect(() => {
    if (!localError) return;
    const timer = window.setTimeout(() => setLocalError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [localError]);

  const act = useCallback(
    (action: Record<string, unknown>) => {
      void sendAction(action).catch((err: unknown) => {
        setLocalError(err instanceof Error ? err.message : 'Aksi gagal dikirim.');
      });
    },
    [sendAction],
  );

  /** Tutup permainan yang sudah selesai: keluar ruangan lalu kembali ke beranda. */
  const handleExit = useCallback(async () => {
    await leaveRoom();
    navigate('/', { replace: true });
  }, [leaveRoom, navigate]);

  const meta = gameType ? GAME_META[gameType] : null;

  if (!room || !gameType) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-5 text-center">
        <Eyebrow>
          {notFound
            ? 'Ruangan tidak ditemukan'
            : roomError
              ? 'Gagal memuat meja permainan'
              : 'Menyiapkan meja'}
        </Eyebrow>

        {roomError ? (
          <p className="max-w-md text-sm leading-relaxed text-ember-400">{roomError}</p>
        ) : notFound ? (
          <p className="max-w-md text-sm leading-relaxed text-cream-300/80">
            Ruangan ini sudah ditutup atau kodenya tidak valid.
          </p>
        ) : (
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-brass-500 border-t-transparent" />
        )}

        <Link to="/" className="btn-ghost">
          Kembali ke beranda
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 pt-4">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow className="mb-3">Meja permainan · kode {room.code}</Eyebrow>
          <LampTitle className="text-4xl">{meta?.title ?? gameType}</LampTitle>
        </div>

        <div className="flex items-center gap-2">
          {stale ? <StatusPill tone="danger">Koneksi lambat</StatusPill> : null}
          <StatusPill tone={onlineUids.length > 1 ? 'success' : 'neutral'}>
            {onlineUids.length} online
          </StatusPill>
          <Link to={`/room/${room.id}`} className="btn-ghost px-4 py-2 text-xs">
            Kembali ke lobi
          </Link>
        </div>
      </div>

      {warnings.length > 0 ? (
        <SurfaceCard className="border-brass-500/25 bg-brass-500/[0.08] p-4">
          <p className="text-[11px] leading-relaxed text-brass-300/90">
            {warnings[warnings.length - 1]?.message}
          </p>
        </SurfaceCard>
      ) : null}

      {(error || localError) && (
        <SurfaceCard className="border-ember-500/30 bg-ember-500/10 p-4">
          <div className="flex items-start gap-3">
            <StatusPill tone="danger">Error</StatusPill>
            <p className="flex-1 text-sm text-ember-400">{localError ?? error}</p>
            <button type="button" onClick={clearError} className="btn-ghost px-3 py-1.5 text-xs">
              Tutup
            </button>
          </div>
        </SurfaceCard>
      )}

      {loading || !state ? (
        <SurfaceCard className="flex min-h-[40vh] items-center justify-center p-10">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-brass-500 border-t-transparent" />
        </SurfaceCard>
      ) : (
        <GameBoardSwitch
          gameType={gameType}
          state={state}
          myUid={uid}
          act={act}
          onExit={() => void handleExit()}
        />
      )}
    </div>
  );
}

function GameBoardSwitch({
  gameType,
  state,
  myUid,
  act,
  onExit,
}: {
  gameType: GameType;
  state: BaseGameState;
  myUid: string | null;
  act: (action: Record<string, unknown>) => void;
  onExit: () => void;
}) {
  switch (gameType) {
    case 'chess':
      return (
        <ChessBoard
          state={state as ChessState}
          myUid={myUid}
          onMove={(move) => act({ type: 'move', ...move })}
          onResign={() => act({ type: 'resign' })}
        />
      );
    case 'snakes':
      return (
        <SnakesBoard
          state={state as SnakesState}
          myUid={myUid}
          onRoll={(dice) => act({ type: 'move', dice })}
          onResign={() => act({ type: 'resign' })}
        />
      );
    case 'uno':
      return (
        <UnoTable
          state={state as UnoState}
          myUid={myUid}
          onPlay={(cardIndex, chosenColor) =>
            act({ type: 'play', cardIndex, ...(chosenColor ? { chosenColor } : {}) })
          }
          onDraw={() => act({ type: 'draw' })}
          onSayUno={() => act({ type: 'sayUno' })}
          onPenalizeUno={(targetUid) => act({ type: 'penalizeUno', targetUid })}
          onResign={() => act({ type: 'resign' })}
        />
      );
    case 'impostor':
      return (
        <ImpostorRoom
          state={state as ImpostorState}
          myUid={myUid}
          onStartVoting={() => act({ type: 'startVoting' })}
          onVote={(targetUid) => act({ type: 'castVote', targetUid })}
          onResolveVotes={() => act({ type: 'resolveVotes' })}
          onResign={() => act({ type: 'resign' })}
          onExit={onExit}
        />
      );
  }
}
