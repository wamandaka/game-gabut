import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { GoogleGlyph, LoginButton } from '@/components/auth/LoginButton';
import { Eyebrow, LampTitle, SurfaceCard } from '@/components/ui';
import { APP_NAME } from '@/config/constants';

const MAX_NAME_LENGTH = 24;

/**
 * Halaman masuk.
 *
 * - **Masuk sebagai Tamu** meminta nama tampilan lebih dulu, lalu membuat sesi
 *   anonim dengan nama tersebut.
 * - **Masuk dengan Google** memakai nama dari akun Google.
 */
export function LoginPage() {
  const { user, loading, error, signInAnonymously, signInWithGoogle, clearError } = useAuth();
  const [busy, setBusy] = useState<'anon' | 'google' | null>(null);
  const [askName, setAskName] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (askName) nameInputRef.current?.focus();
  }, [askName]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brass-500 border-t-transparent" />
      </div>
    );
  }

  if (user) return <Navigate to="/" replace />;

  const run = async (kind: 'anon' | 'google', action: () => Promise<void>) => {
    clearError();
    setBusy(kind);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };

  const submitGuest = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = guestName.trim();
    if (name.length === 0) {
      setNameError('Isi nama tampilan Anda terlebih dahulu.');
      return;
    }
    if (name.length > MAX_NAME_LENGTH) {
      setNameError(`Nama tampilan maksimal ${MAX_NAME_LENGTH} karakter.`);
      return;
    }
    setNameError(null);
    await run('anon', () => signInAnonymously(name));
  };

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <Eyebrow className="mb-4">Selamat datang di</Eyebrow>
      <LampTitle className="mb-4 text-5xl sm:text-6xl">{APP_NAME}</LampTitle>
      <p className="mb-10 max-w-md text-sm leading-relaxed text-cream-300/80">
        Catur, Ular Tangga, UNO, dan Find the Impostor — main bareng langsung dari browser,
        tanpa perlu pasang apa pun.
      </p>

      <SurfaceCard className="w-full p-8">
        {askName ? (
          <form onSubmit={(e) => void submitGuest(e)} className="flex flex-col gap-4">
            <div className="text-left">
              <Eyebrow className="mb-2">Masuk sebagai tamu</Eyebrow>
              <h2 className="title-display mb-1 text-2xl text-cream-100">Siapa nama Anda?</h2>
              <p className="text-xs leading-relaxed text-cream-300/70">
                Nama ini yang dilihat teman-teman di lobi dan di meja permainan.
              </p>
            </div>

            <label className="text-left">
              <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.16em] text-cream-400/70">
                Nama tampilan
              </span>
              <input
                ref={nameInputRef}
                value={guestName}
                onChange={(e) => {
                  setGuestName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="mis. Budi"
                maxLength={MAX_NAME_LENGTH}
                autoComplete="nickname"
                aria-label="Nama tampilan"
                className="field text-base"
              />
            </label>

            <div className="flex items-center justify-between text-[11px] text-cream-400/60">
              <span>{nameError ?? ''}</span>
              <span>{guestName.trim().length}/{MAX_NAME_LENGTH}</span>
            </div>

            <button
              type="submit"
              disabled={busy === 'anon' || guestName.trim().length === 0}
              className="btn-brass w-full py-3"
            >
              {busy === 'anon' ? 'Memproses…' : 'Mulai bermain'}
            </button>

            <button type="button" onClick={() => setAskName(false)} className="btn-ghost w-full">
              Kembali
            </button>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <LoginButton
              onClick={() => setAskName(true)}
              loading={busy === 'anon'}
              variant="brass"
            >
              Masuk sebagai Tamu
            </LoginButton>

            <div className="flex items-center gap-3 py-2">
              <span className="h-px flex-1 bg-white/10" />
              <span className="text-[10px] uppercase tracking-[0.22em] text-cream-400/60">atau</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <LoginButton
              onClick={() => void run('google', signInWithGoogle)}
              loading={busy === 'google'}
              variant="ghost"
            >
              <GoogleGlyph />
              Masuk dengan Google
            </LoginButton>
          </div>
        )}

        {error ? (
          <p className="mt-5 rounded-xl border border-ember-500/30 bg-ember-500/10 px-4 py-3 text-left text-xs leading-relaxed text-ember-400">
            {error}
          </p>
        ) : null}

        {!askName ? (
          <p className="mt-6 text-[11px] leading-relaxed text-cream-400/60">
            Sesi tamu tersimpan di perangkat ini. Tautkan Google kapan saja agar progres Anda ikut
            terbawa.
          </p>
        ) : null}
      </SurfaceCard>
    </div>
  );
}