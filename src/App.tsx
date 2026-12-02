import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { AuthProvider } from '@/hooks/AuthProvider';
import { ProfileBadge } from '@/components/auth/ProfileBadge';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { MissingConfigScreen } from '@/components/MissingConfigScreen';
import { APP_NAME } from '@/config/constants';
import { validateFirebaseConfig } from '@/lib/firebase';
import { LoginPage } from '@/pages/LoginPage';

const HomePage = lazy(() => import('@/pages/HomePage'));
const LobbyPage = lazy(() => import('@/pages/LobbyPage'));
const GamePage = lazy(() => import('@/pages/GamePage'));
const PreviewPage = lazy(() => import('@/pages/PreviewPage'));

const configCheck = validateFirebaseConfig();
const isDev = import.meta.env.DEV;

export default function App() {
  // Verifikasi konfigurasi lebih dulu: aplikasi tidak boleh crash
  // hanya karena variabel lingkungan belum diisi.
  if (!configCheck.ok) {
    return (
      <div className="relative min-h-screen bg-ink-950 text-cream-200">
        <MissingConfigScreen message={configCheck.message} missing={configCheck.missing} />
      </div>
    );
  }

  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

function AppShell() {
  const auth = useAuth();
  const location = useLocation();

  return (
    <div className="relative min-h-screen overflow-hidden bg-ink-950 text-cream-200">
      {/* Cahaya lampu gantung di puncak halaman. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-lamplight"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-[radial-gradient(80%_100%_at_50%_100%,rgba(31,92,70,0.22),transparent_70%)]"
      />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-6">
        <Link to="/" className="group flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brass-500/30 bg-brass-500/10 font-display text-lg text-brass-300 transition-transform group-hover:-rotate-6">
            RP
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-display text-lg font-semibold tracking-tight text-cream-100">
              {APP_NAME}
            </span>
            <span className="text-[10px] uppercase tracking-[0.24em] text-cream-400/60">
              main bareng, kapan saja
            </span>
          </span>
        </Link>

        {auth.user && auth.profile ? (
          <ProfileBadge
            profile={auth.profile}
            isAnonymous={auth.user.isAnonymous}
            saving={auth.saving}
            onUpdateName={auth.updateDisplayName}
            onUpgrade={auth.upgradeToGoogle}
            onSignOut={auth.signOut}
          />
        ) : null}
      </header>

      {auth.profileWarning ? (
        <div className="relative z-10 mx-auto max-w-6xl px-6">
          <div className="flex items-start gap-3 rounded-xl border border-brass-500/25 bg-brass-500/[0.08] px-4 py-3">
            <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-brass-500" />
            <p className="flex-1 text-xs leading-relaxed text-brass-300/90">
              {auth.profileWarning} Anda tetap dapat bermain, tetapi perubahan nama mungkin tidak
              tersimpan. Pastikan Firestore sudah aktif dan <code className="font-mono">firestore.rules</code>{' '}
              sudah diterapkan dengan <code className="font-mono">firebase deploy --only firestore:rules</code>.
            </p>
          </div>
        </div>
      ) : null}

      <main className="relative z-10 mx-auto max-w-6xl px-6 pb-24">
        <ErrorBoundary key={location.pathname}>
          <Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-brass-500 border-t-transparent" />
              </div>
            }
          >
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/"
                element={
                  <RequireAuth>
                    <HomePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/room/:roomId"
                element={
                  <RequireAuth>
                    <LobbyPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/play/:roomId"
                element={
                  <RequireAuth>
                    <GamePage />
                  </RequireAuth>
                }
              />
              {isDev ? <Route path="/preview" element={<PreviewPage />} /> : null}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>

      <footer className="relative z-10 border-t border-white/[0.06] py-8">
        <p className="mx-auto max-w-6xl px-6 text-[11px] tracking-wide text-cream-400/50">
          Dibangun dengan React, Tailwind CSS, dan Firebase. Semua permainan berjalan di browser
          Anda.
        </p>
      </footer>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const auth = useAuth();

  if (auth.loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brass-500 border-t-transparent" />
      </div>
    );
  }

  if (!auth.user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
