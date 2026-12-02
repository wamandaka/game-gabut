import type { RoomPlayer } from '@/types/room';
import { Eyebrow, SurfaceCard } from '@/components/ui';

interface PlayerListProps {
  players: RoomPlayer[];
  hostUid: string;
  myUid: string | null;
  onlineUids: string[];
  onToggleReady?: (ready: boolean) => void;
  readOnly?: boolean;
}

/** Daftar pemain di lobi beserta status siap, host, dan koneksi. */
export function PlayerList({
  players,
  hostUid,
  myUid,
  onlineUids,
  onToggleReady,
  readOnly = false,
}: PlayerListProps) {
  const sorted = [...players].filter((p) => p.active).sort((a, b) => a.seat - b.seat);

  return (
    <SurfaceCard className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <Eyebrow>Pemain ({sorted.length})</Eyebrow>
        {!readOnly && onToggleReady && myUid ? (
          <ReadyToggle
            players={players}
            myUid={myUid}
            onToggleReady={onToggleReady}
          />
        ) : null}
      </div>

      <ul className="flex flex-col gap-2">
        {sorted.map((player) => {
          const isHost = player.uid === hostUid;
          const isMe = player.uid === myUid;
          const online = onlineUids.includes(player.uid);

          return (
            <li
              key={player.uid}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                isMe
                  ? 'border-brass-500/35 bg-brass-500/[0.08]'
                  : 'border-white/[0.07] bg-white/[0.02]'
              }`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  online ? 'bg-felt-400 shadow-[0_0_10px_rgba(62,155,117,0.9)]' : 'bg-cream-400/30'
                }`}
              />

              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold text-cream-100">
                  {player.displayName}
                  {isMe ? <span className="ml-2 text-[10px] text-brass-400">Anda</span> : null}
                </span>
                <span className="text-[10px] uppercase tracking-[0.16em] text-cream-400/60">
                  {online ? 'online' : 'offline'} · kursi {player.seat + 1}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {isHost ? (
                  <span className="rounded-full border border-brass-500/40 bg-brass-500/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-brass-300">
                    Host
                  </span>
                ) : null}
                <span
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${
                    player.ready
                      ? 'border-felt-400/45 bg-felt-500/15 text-felt-400'
                      : 'border-white/10 bg-white/[0.03] text-cream-400/70'
                  }`}
                >
                  {player.ready ? 'Siap' : 'Belum'}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </SurfaceCard>
  );
}

function ReadyToggle({
  players,
  myUid,
  onToggleReady,
}: {
  players: RoomPlayer[];
  myUid: string;
  onToggleReady: (ready: boolean) => void;
}) {
  const me = players.find((p) => p.uid === myUid);
  const ready = Boolean(me?.ready);

  return (
    <button
      type="button"
      onClick={() => onToggleReady(!ready)}
      className={ready ? 'btn-ghost px-4 py-2 text-xs' : 'btn-brass px-4 py-2 text-xs'}
    >
      {ready ? 'Batalkan siap' : 'Saya siap'}
    </button>
  );
}
