import { Eyebrow, LampTitle, SurfaceCard } from '@/components/ui';

/**
 * Layar penyiapan: ditampilkan saat variabel `VITE_FIREBASE_*` belum lengkap.
 * Memberikan pesan error yang jelas beserta langkah perbaikannya.
 */
export function MissingConfigScreen({
  message,
  missing,
}: {
  message: string;
  missing: readonly string[];
}) {
  return (
    <div className="mx-auto flex min-h-[80vh] max-w-2xl flex-col items-center justify-center px-6 py-16">
      <Eyebrow className="mb-4">Konfigurasi diperlukan</Eyebrow>
      <LampTitle className="mb-4 text-center text-4xl sm:text-5xl">
        Firebase belum diatur
      </LampTitle>
      <p className="mb-8 max-w-lg text-center text-sm leading-relaxed text-cream-300/80">
        {message}
      </p>

      <SurfaceCard className="w-full p-7">
        <Eyebrow className="mb-3">Variabel yang belum terisi</Eyebrow>
        <ul className="mb-6 flex flex-col gap-2">
          {missing.length > 0 ? (
            missing.map((key) => (
              <li
                key={key}
                className="flex items-center gap-3 rounded-xl border border-ember-500/25 bg-ember-500/[0.08] px-4 py-2.5"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-ember-500" />
                <code className="font-mono text-xs text-ember-400">{key}</code>
              </li>
            ))
          ) : (
            <li className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-2.5 text-xs text-cream-300/70">
              Tidak ada detail tambahan.
            </li>
          )}
        </ul>

        <Eyebrow className="mb-3">Langkah memperbaiki</Eyebrow>
        <ol className="flex flex-col gap-2.5 text-xs leading-relaxed text-cream-200/85">
          <li>
            <span className="mr-2 font-mono text-brass-400">1.</span>
            Salin berkas contoh:{' '}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-brass-300">
              cp .env.example .env
            </code>
          </li>
          <li>
            <span className="mr-2 font-mono text-brass-400">2.</span>
            Buka Firebase Console → Project settings → Your apps → Web app, lalu salin
            konfigurasi <code className="font-mono text-[11px] text-brass-300">firebaseConfig</code>.
          </li>
          <li>
            <span className="mr-2 font-mono text-brass-400">3.</span>
            Isi nilai tersebut ke dalam <code className="font-mono text-[11px] text-brass-300">.env</code>.
          </li>
          <li>
            <span className="mr-2 font-mono text-brass-400">4.</span>
            Muat ulang halaman ini.
          </li>
        </ol>

        <p className="mt-6 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-[11px] leading-relaxed text-cream-300/70">
          Ingin mencoba tanpa Firebase asli? Jalankan{' '}
          <code className="font-mono text-brass-300">firebase emulators:start</code> lalu set{' '}
          <code className="font-mono text-brass-300">VITE_USE_EMULATORS=true</code>.
        </p>
      </SurfaceCard>

      <button
        type="button"
        onClick={() => window.location.reload()}
        className="btn-brass mt-8 px-8 py-3"
      >
        Muat ulang halaman
      </button>
    </div>
  );
}
