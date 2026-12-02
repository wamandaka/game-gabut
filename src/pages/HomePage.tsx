import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useRoom } from '@/hooks/useRoom';
import { GAME_META } from '@/components/lobby/gameMeta';
import { GameCard } from '@/components/lobby/GameCard';
import { Eyebrow, LampTitle, StatusPill, SurfaceCard } from '@/components/ui';
import { GAME_RULES } from '@/config/constants';
import type { GameType } from '@/types/game';

/**
 * Beranda: pilih salah satu dari empat permainan, lalu
 * buat ruangan baru atau gabung memakai kode 6 karakter.
 */
export default function HomePage() {
  const navigate = useNavigate();
  const { user, displayName } = useAuth();
  const { createRoom, joinRoom, loading, error, clearError } = useRoom(
    user?.uid ?? null,
    displayName,
  );

  const [selected, setSelected] = useState<GameType>('chess');
  const [joinCode, setJoinCode] = useState('');

  const meta = GAME_META[selected];
  const rules = GAME_RULES[selected];

  const handleCreate = async () => {
    clearError();
    const room = await createRoom(selected);
    if (room) navigate(`/room/${room.id}`);
  };

  const handleJoin = async () => {
    clearError();
    const room = await joinRoom(joinCode);
    if (room) navigate(`/room/${room.id}`);
  };

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col items-start gap-5 pt-6">
        <Eyebrow>Pilih meja permainan</Eyebrow>
        <LampTitle className="text-4xl sm:text-5xl">
          Mau main apa
          <br />
          malam ini?
        </LampTitle>
        <p className="max-w-xl text-sm leading-relaxed text-cream-300/75">
          Empat permainan klasik, satu ruangan untuk semuanya. Pilih permainan, buat ruangan,
          bagikan kodenya — lalu bermain.
        </p>
      </section>

      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(GAME_META) as GameType[]).map((type) => (
          <GameCard
            key={type}
            meta={GAME_META[type]}
            selected={selected === type}
            onSelect={() => {
              clearError();
              setSelected(type);
            }}
          />
        ))}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SurfaceCard tone="brass" className="flex flex-col gap-5 p-7">
          <div>
            <Eyebrow className="mb-2">Buat ruangan</Eyebrow>
            <h2 className="title-display text-2xl text-cream-100">{meta.title}</h2>
            <p className="mt-1 text-xs text-cream-300/70">
              {rules.minPlayers === rules.maxPlayers
                ? `Butuh tepat ${rules.minPlayers} pemain`
                : `Butuh ${rules.minPlayers}–${rules.maxPlayers} pemain`}
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-ink-950/50 p-4">
            <span className="text-3xl">{meta.emblem}</span>
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-cream-100">{meta.tagline}</span>
              <span className="text-[11px] text-cream-300/60">{meta.players}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCreate()}
            disabled={loading}
            className="btn-brass w-full py-3"
          >
            {loading ? 'Memproses…' : `Buat ruangan ${meta.title}`}
          </button>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col gap-5 p-7">
          <div>
            <Eyebrow className="mb-2">Gabung ruangan</Eyebrow>
            <h2 className="title-display text-2xl text-cream-100">Punya kode?</h2>
            <p className="mt-1 text-xs text-cream-300/70">
              Masukkan kode 6 karakter dari teman Anda untuk langsung masuk ke lobi.
            </p>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleJoin();
            }}
            className="flex flex-col gap-3"
          >
            <input
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              placeholder="ABCD23"
              maxLength={8}
              spellCheck={false}
              autoComplete="off"
              aria-label="Kode ruangan"
              className="field mono-code text-center text-xl tracking-[0.35em] uppercase"
            />
            <button
              type="submit"
              disabled={loading || joinCode.trim().length < 6}
              className="btn-ghost w-full py-3"
            >
              {loading ? 'Mencari…' : 'Gabung ruangan'}
            </button>
          </form>
        </SurfaceCard>
      </section>

      {error ? (
        <div className="animate-fade-up">
          <SurfaceCard className="border-ember-500/30 bg-ember-500/10 p-5">
            <div className="flex items-start gap-3">
              <StatusPill tone="danger">Error</StatusPill>
              <p className="flex-1 text-sm leading-relaxed text-ember-400">{error}</p>
              <button type="button" onClick={clearError} className="btn-ghost px-3 py-1.5 text-xs">
                Tutup
              </button>
            </div>
          </SurfaceCard>
        </div>
      ) : null}
    </div>
  );
}
