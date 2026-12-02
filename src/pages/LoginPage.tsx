import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { GoogleGlyph, LoginButton } from '@/components/auth/LoginButton';
import { Eyebrow, LampTitle, SurfaceCard } from '@/components/ui';
import { APP_NAME } from '@/config/constants';

/**
 * Halaman masuk.
 *
 * Pengguna baru otomatis mendapat sesi anonim dengan tombol
 * "Masuk sebagai Tamu"; tersedia pula opsi masuk dengan Google.
 */
export function LoginPage() {
  const { user, loading, error, signInAnonymously, signInWithGoogle, clearError } = useAuth();
  const [busy, setBusy] = useState<'anon' | 'google' | null>(null);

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

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <Eyebrow className="mb-4">Selamat datang di</Eyebrow>
      <LampTitle className="mb-4 text-5xl sm:text-6xl">{APP_NAME}</LampTitle>
      <p className="mb-10 max-w-md text-sm leading-relaxed text-cream-300/80">
        Catur, Ular Tangga, UNO, dan Find the Impostor — main bareng langsung dari browser,
        tanpa perlu pasang apa pun.
      </p>

      <SurfaceCard className="w-full p-8">
        <div className="flex flex-col gap-3">
          <LoginButton
            onClick={() => void run('anon', signInAnonymously)}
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

        {error ? (
          <p className="mt-5 rounded-xl border border-ember-500/30 bg-ember-500/10 px-4 py-3 text-left text-xs leading-relaxed text-ember-400">
            {error}
          </p>
        ) : null}

        <p className="mt-6 text-[11px] leading-relaxed text-cream-400/60">
          Sesi tamu tersimpan di perangkat ini. Tautkan Google kapan saja agar progres Anda ikut
          terbawa.
        </p>
      </SurfaceCard>
    </div>
  );
}
