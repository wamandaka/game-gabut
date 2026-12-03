/**
 * Penjaga build: pastikan variabel `VITE_FIREBASE_*` tersedia SEBELUM vite build.
 *
 * Kalau tidak, aplikasi ter-build tetapi menampilkan layar "Firebase belum
 * diatur" di produksi — persis kejadian yang tidak terlihat di log deploy.
 * Lebih baik build gagal dengan pesan yang jelas.
 *
 * Nilai diambil dari `process.env` (dipakai CI / Cloudflare Workers Builds)
 * lalu dilengkapi dari berkas `.env` bila ada.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const REQUIRED = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
];

function loadDotEnv() {
  const path = resolve(process.cwd(), '.env');
  if (!existsSync(path)) return {};
  const out = {};
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const fileEnv = loadDotEnv();
const missing = REQUIRED.filter((key) => {
  const fromProcess = process.env[key];
  if (typeof fromProcess === 'string' && fromProcess.trim() !== '') return false;
  const fromFile = fileEnv[key];
  return !(typeof fromFile === 'string' && fromFile.trim() !== '');
});

if (missing.length > 0) {
  console.error('\nBuild dibatalkan: konfigurasi Firebase belum lengkap.\n');
  console.error('Variabel yang belum terisi:');
  for (const key of missing) console.error(`  - ${key}`);
  console.error('\nCara memperbaiki:');
  console.error('  • Lokal      : salin .env.example menjadi .env lalu isi nilainya.');
  console.error('  • Cloudflare : set variabel di Workers & Pages -> Settings -> Variables');
  console.error('    (tandai sebagai "Build variable", bukan runtime secret).');
  console.error('  • Nilai ada di Firebase Console -> Project settings -> Your apps -> Web app.\n');
  process.exit(1);
}

console.log(`[check-env] Konfigurasi Firebase lengkap (${REQUIRED.length} variabel).`);

// VITE_USE_EMULATORS=true menunjuk SDK ke emulator lokal (localhost:8080/9099).
// Bila ikut ter-build ke produksi, situs live akan mencari emulator dan gagal.
const emulators = process.env.VITE_USE_EMULATORS ?? fileEnv.VITE_USE_EMULATORS ?? '';
if (String(emulators).trim().toLowerCase() === 'true') {
  console.warn('');
  console.warn('[check-env] PERHATIAN: VITE_USE_EMULATORS=true.');
  console.warn('[check-env] Build ini menunjuk ke emulator lokal, BUKAN Firebase produksi.');
  console.warn('[check-env] Jangan deploy build ini. Untuk produksi, kosongkan atau isi "false".');
  console.warn('');
}
