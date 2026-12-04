import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { usePresence } from '@/hooks/usePresence';
import { useRoom } from '@/hooks/useRoom';
import { GAME_META } from '@/components/lobby/gameMeta';
import { PlayerList } from '@/components/lobby/PlayerList';
import { RoomCodePanel } from '@/components/lobby/RoomCodePanel';
import { Eyebrow, LampTitle, StatusPill, SurfaceCard } from '@/components/ui';
import { GAME_RULES } from '@/config/constants';

/**
 * Lobi ruangan: daftar pemain, status siap, kode ruangan,
 * dan tombol mulai untuk host.
 */
export default function LobbyPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { user, displayName } = useAuth();
  const { room, loading, error, notFound, isHost, canStart, leaveRoom, setReady, startGame, clearError } =
    useRoom(user?.uid ?? null, displayName, roomId);

  const { onlineUids } = usePresence(roomId ?? null, user?.uid ?? null);
  const [copied, setCopied] = useState(false);

  /**
   * Ketika host menekan "Mulai permainan", status ruangan berubah menjadi
   * 'playing' dan SEMUA pemain harus ikut pindah ke meja permainan.
   *
   * Tanpa efek ini hanya host yang berpindah (dari tombolnya sendiri), sedangkan
   * pemain lain tertinggal di lobi karena tidak ada yang memberi tahu mereka.
   */
  useEffect(() => {
    if (room?.status === 'playing') {
      navigate(`/play/${room.id}`, { replace: true });
    }
  }, [room?.status, room?.id, navigate]);

  if (!room) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-5 text-center">
        <Eyebrow>
          {notFound ? 'Ruangan tidak ditemukan' : error ? 'Gagal memuat ruangan' : 'Menyiapkan lobi'}
        </Eyebrow>

        {error ? (
          <p className="max-w-md text-sm leading-relaxed text-ember-400">{error}</p>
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

  const meta = GAME_META[room.gameType];
  const rules = GAME_RULES[room.gameType];
  const activeCount = room.players.filter((p) => p.active).length;

  const handleStart = async () => {
    await startGame();
    navigate(`/play/${room.id}`);
  };

  /** Keluar ruangan lalu kembali ke beranda (jangan tinggalkan pengguna di lobi kosong). */
  const handleLeave = async () => {
    await leaveRoom();
    navigate('/', { replace: true });
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-col gap-8 pt-4">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow className="mb-3">Lobi · {meta.title}</Eyebrow>
          <LampTitle className="text-4xl">{meta.title}</LampTitle>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-cream-300/75">
            {meta.description}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <StatusPill tone="neutral">{room.status}</StatusPill>
          <StatusPill tone="active">
            {activeCount}/{rules.maxPlayers} pemain
          </StatusPill>
          <StatusPill tone={room.players.every((p) => p.ready || !p.active) ? 'success' : 'neutral'}>
            {room.players.filter((p) => p.ready && p.active).length} siap
          </StatusPill>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="flex flex-col gap-6">
          <PlayerList
            players={room.players}
            hostUid={room.hostUid}
            myUid={user?.uid ?? null}
            onlineUids={onlineUids}
            onToggleReady={(ready) => void setReady(ready)}
          />

          <SurfaceCard className="p-6">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleStart()}
                disabled={loading || !isHost || !canStart.ok}
                className="btn-brass px-7 py-3"
                title={canStart.ok ? undefined : canStart.message}
              >
                {loading ? 'Memulai…' : 'Mulai permainan'}
              </button>

              <button type="button" onClick={() => void handleLeave()} className="btn-ghost px-5 py-3">
                Keluar ruangan
              </button>

              <div className="ml-auto flex items-center gap-2">
                <StatusPill tone={isHost ? 'active' : 'neutral'}>
                  {isHost ? 'Anda host' : 'Menunggu host'}
                </StatusPill>
              </div>
            </div>

            {!canStart.ok ? (
              <p className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-cream-300/70">
                {canStart.message}
                {!isHost ? ' Hanya host yang dapat memulai permainan.' : ''}
              </p>
            ) : null}
          </SurfaceCard>
        </div>

        <div className="flex flex-col gap-6">
          <RoomCodePanel code={room.code} />

          <SurfaceCard className="p-6">
            <Eyebrow className="mb-3">Bagikan kode</Eyebrow>
            <div className="flex flex-col gap-3">
              <div className="rounded-xl border border-white/[0.07] bg-ink-950/50 px-5 py-4">
                <div className="mono-code text-2xl">{room.code}</div>
              </div>
              <button type="button" onClick={() => void copyCode()} className="btn-ghost w-full">
                {copied ? 'Kode tersalin' : 'Salin kode ruangan'}
              </button>
              <p className="text-[11px] leading-relaxed text-cream-300/65">
                Teman Anda cukup membuka situs ini, memilih permainan apa pun, lalu memasukkan kode
                di kolom &ldquo;Gabung ruangan&rdquo;.
              </p>
            </div>
          </SurfaceCard>

          <SurfaceCard tone="felt" className="p-6">
            <Eyebrow className="mb-3 text-felt-400">Aturan meja</Eyebrow>
            <ul className="flex flex-col gap-2 text-xs leading-relaxed text-cream-200/85">
              <li>· Minimal {rules.minPlayers} pemain untuk memulai.</li>
              <li>· Maksimal {rules.maxPlayers} pemain di satu ruangan.</li>
              <li>· Semua pemain harus menekan &ldquo;Saya siap&rdquo;.</li>
              <li>· Hanya host yang dapat menekan tombol mulai.</li>
              <li>· Bila host keluar, host baru dipilih otomatis.</li>
            </ul>
          </SurfaceCard>
        </div>
      </div>

      {error ? (
        <SurfaceCard className="border-ember-500/30 bg-ember-500/10 p-5">
          <div className="flex items-start gap-3">
            <StatusPill tone="danger">Error</StatusPill>
            <p className="flex-1 text-sm leading-relaxed text-ember-400">{error}</p>
            <button type="button" onClick={clearError} className="btn-ghost px-3 py-1.5 text-xs">
              Tutup
            </button>
          </div>
        </SurfaceCard>
      ) : null}
    </div>
  );
}
