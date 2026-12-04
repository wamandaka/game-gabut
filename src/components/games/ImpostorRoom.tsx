import { useMemo } from 'react';
import type { ImpostorState } from '@/games/impostor/engine';
import { aliveCivilians, aliveImpostors, alivePlayers } from '@/games/impostor/engine';
import { TurnIndicator } from './TurnIndicator';
import { Eyebrow, SurfaceCard, StatusPill } from '@/components/ui';

interface ImpostorRoomProps {
  state: ImpostorState;
  myUid: string | null;
  onStartVoting: () => void;
  onVote: (targetUid: string) => void;
  onResolveVotes: () => void;
  onResign: () => void;
  onExit: () => void;
}

/**
 * Ruang Find the Impostor: kartu kata pribadi, daftar pemain,
 * dan voting terbuka.
 */
export function ImpostorRoom({
  state,
  myUid,
  onStartVoting,
  onVote,
  onResolveVotes,
  onResign,
  onExit,
}: ImpostorRoomProps) {
  const me = state.players.find((p) => p.uid === myUid) ?? null;
  const alive = useMemo(() => alivePlayers(state), [state]);
  const myAlive = Boolean(me?.alive);
  const needsMyAction =
    state.status === 'playing' &&
    myAlive &&
    ((state.phase === 'discussion' && !me?.votedFor) ||
      (state.phase === 'voting' && !me?.votedFor));

  const impostorsLeft = aliveImpostors(state).length;
  const civiliansLeft = aliveCivilians(state).length;

  const activeName =
    state.phase === 'discussion'
      ? 'diskusi'
      : state.phase === 'voting'
        ? 'voting'
        : '—';

  const votedCount = state.players.filter((p) => p.alive && p.votedFor).length;
  const aliveCount = alive.length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <TurnIndicator
          activePlayerName={null}
          isMyTurn={needsMyAction}
          result={state.result}
          myUid={myUid}
          caption={`Ronde ${state.round} · fase ${activeName}`}
        />
        <div className="flex items-center gap-2">
          <StatusPill tone="neutral">{aliveCount} pemain hidup</StatusPill>
          {state.phase !== 'finished' ? (
            <StatusPill tone="danger">{impostorsLeft} impostor tersisa</StatusPill>
          ) : null}
          <button
            type="button"
            onClick={onResign}
            disabled={state.status !== 'playing'}
            className="btn-ember px-4 py-2 text-xs"
          >
            Keluar
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-6">
          {/* Kartu kata pribadi */}
          <SurfaceCard tone="brass" className="relative overflow-hidden p-7">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brass-500/20 blur-2xl"
            />
            <Eyebrow className="mb-3">Kartu Anda</Eyebrow>

            {me?.role === 'impostor' ? (
              <div className="animate-pop-in">
                <h2 className="title-display mb-2 text-3xl text-ember-400">Anda sang Impostor</h2>
                <p className="max-w-md text-sm leading-relaxed text-cream-200/85">
                  Anda <strong>tidak tahu</strong> kata rahasianya. Dengarkan diskusi, sebut kata
                  samar, dan jangan sampai ketahuan.
                </p>
              </div>
            ) : (
              <div className="animate-pop-in">
                <span className="mb-1 block text-[11px] uppercase tracking-[0.22em] text-cream-300/60">
                  Kata rahasia
                </span>
                <p className="title-display text-4xl text-cream-100">{state.secretWord ?? '—'}</p>
                {state.wordCategory ? (
                  <p className="mt-2 text-xs text-brass-400/85">Kategori: {state.wordCategory}</p>
                ) : null}
                <p className="mt-4 max-w-md text-sm leading-relaxed text-cream-200/80">
                  Semua warga memegang kata yang sama. Beri petunjuk yang cukup jelas untuk teman,
                  tapi tidak untuk impostor.
                </p>
              </div>
            )}
          </SurfaceCard>

          {/* Kendali fase */}
          <SurfaceCard className="p-6">
            <Eyebrow className="mb-4">Kendali permainan</Eyebrow>

            {state.phase === 'discussion' && state.status === 'playing' ? (
              <div className="flex flex-col gap-3">
                <p className="text-xs leading-relaxed text-cream-300/75">
                  Diskusikan petunjuk masing-masing. Setelah cukup, buka voting untuk menuduh
                  seseorang.
                </p>
                <button
                  type="button"
                  onClick={onStartVoting}
                  disabled={!myAlive}
                  className="btn-brass w-full py-3"
                >
                  Buka voting
                </button>
              </div>
            ) : null}

            {state.phase === 'voting' ? (
              <div className="flex flex-col gap-3">
                <p className="text-xs leading-relaxed text-cream-300/75">
                  Voting terbuka: {votedCount}/{aliveCount} suara masuk.
                </p>
                <button
                  type="button"
                  onClick={onResolveVotes}
                  disabled={votedCount === 0}
                  className="btn-brass w-full py-3"
                >
                  Hitung suara
                </button>
              </div>
            ) : null}

            {state.phase === 'finished' ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm leading-relaxed text-cream-200">
                  {state.result?.outcome === 'win'
                    ? state.result.reason === 'impostor-eliminated'
                      ? 'Warga menang — impostor berhasil dieliminasi!'
                      : state.result.reason === 'impostor-outnumbers-civilians'
                        ? 'Impostor menang — jumlah mereka sudah sebanding dengan warga.'
                        : 'Permainan selesai.'
                    : 'Permainan selesai.'}
                </p>
                <button
                  type="button"
                  onClick={onExit}
                  className="btn-ghost w-full py-3"
                >
                  Tutup permainan
                </button>
              </div>
            ) : null}

            {state.lastEvent ? (
              <p className="mt-5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-cream-300/75">
                {state.lastEvent.detail}
              </p>
            ) : null}
          </SurfaceCard>

          {/* Perolehan suara terakhir */}
          {state.votingResult ? (
            <SurfaceCard className="p-6">
              <Eyebrow className="mb-3">Hasil voting ronde {state.votingResult.round}</Eyebrow>
              {state.votingResult.tie ? (
                <p className="rounded-xl border border-brass-500/25 bg-brass-500/10 px-4 py-3 text-xs text-brass-300">
                  Voting berakhir seri — tidak ada yang tereliminasi. Fase baru dimulai.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {Object.entries(state.votingResult.tally)
                    .sort((a, b) => b[1] - a[1])
                    .map(([uid, count]) => {
                      const player = state.players.find((p) => p.uid === uid);
                      const eliminated = state.votingResult?.eliminatedUid === uid;
                      return (
                        <li
                          key={uid}
                          className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 ${
                            eliminated
                              ? 'border-ember-500/40 bg-ember-500/12'
                              : 'border-white/[0.07] bg-white/[0.02]'
                          }`}
                        >
                          <span className="flex-1 truncate text-sm text-cream-100">
                            {player?.displayName ?? uid}
                          </span>
                          <span className="font-mono text-sm text-brass-300">{count} suara</span>
                          {eliminated ? (
                            <StatusPill tone="danger">Tereliminasi</StatusPill>
                          ) : null}
                        </li>
                      );
                    })}
                </ul>
              )}
            </SurfaceCard>
          ) : null}
        </div>

        {/* Daftar pemain */}
        <SurfaceCard className="p-6">
          <Eyebrow className="mb-4">Pemain</Eyebrow>
          <ul className="flex flex-col gap-2">
            {state.players.map((player) => {
              const isMe = player.uid === myUid;
              const canVote =
                state.phase === 'voting' &&
                myAlive &&
                player.alive &&
                player.uid !== myUid &&
                !me?.votedFor;

              return (
                <li
                  key={player.uid}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
                    !player.alive
                      ? 'border-white/[0.05] bg-white/[0.01] opacity-55'
                      : isMe
                        ? 'border-brass-500/35 bg-brass-500/[0.08]'
                        : 'border-white/[0.07] bg-white/[0.02]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      player.alive ? 'bg-felt-400' : 'bg-cream-400/25'
                    }`}
                  />

                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold text-cream-100">
                      {player.displayName}
                      {isMe ? <span className="ml-2 text-[10px] text-brass-400">Anda</span> : null}
                    </span>
                    <span className="text-[10px] uppercase tracking-[0.16em] text-cream-400/60">
                      {!player.alive
                        ? 'tereliminasi'
                        : player.votedFor
                          ? `memilih ${
                              state.players.find((p) => p.uid === player.votedFor)?.displayName ??
                              player.votedFor
                            }`
                          : 'belum memilih'}
                    </span>
                  </div>

                  {player.votesReceived > 0 ? (
                    <span className="rounded-full border border-ember-500/35 bg-ember-500/12 px-2.5 py-1 font-mono text-[11px] text-ember-400">
                      {player.votesReceived}
                    </span>
                  ) : null}

                  {canVote ? (
                    <button
                      type="button"
                      onClick={() => onVote(player.uid)}
                      className="btn-brass px-3 py-1.5 text-xs"
                    >
                      Pilih
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <div className="mt-5 flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3">
            <span className="text-[11px] uppercase tracking-[0.16em] text-cream-400/65">
              Sisa warga
            </span>
            <span className="font-mono text-sm text-felt-400">{civiliansLeft}</span>
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
