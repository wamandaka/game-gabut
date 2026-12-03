/**
 * Utilitas admin Firebase Auth memakai sesi `firebase login` yang sudah ada.
 *
 * Kredensial OAuth client TIDAK disimpan di sini — dibaca dari paket
 * firebase-tools yang terpasang, sehingga tidak ada rahasia di repo.
 *
 * Pemakaian:
 *   node scripts/auth-admin.mjs status            # lihat provider + authorized domains
 *   node scripts/auth-admin.mjs domains           # hanya daftar domain
 *   node scripts/auth-admin.mjs enable-anonymous  # aktifkan login Tamu (anonim)
 *
 * Catatan: PATCH ke konfigurasi HARUS memakai `updateMask`. Tanpa itu, API
 * menganggap seluruh konfigurasi diganti dan gagal dengan
 * EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED.
 */
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';

const PROJECT = process.env.GCLOUD_PROJECT || 'game-gabut-fd319';
const require = createRequire(import.meta.url);

/** Membaca OAuth client dari instalasi firebase-tools. */
function readOAuthClient() {
  const candidates = [
    // Instalasi global (npm root -g)/firebase-tools
    join(
      dirname(require.resolve('firebase-tools/package.json')),
      'lib',
      'api.js',
    ),
    join(homedir(), 'AppData', 'Roaming', 'npm', 'node_modules', 'firebase-tools', 'lib', 'api.js'),
    join(homedir(), '.npm-global', 'lib', 'node_modules', 'firebase-tools', 'lib', 'api.js'),
    '/usr/local/lib/node_modules/firebase-tools/lib/api.js',
    '/usr/lib/node_modules/firebase-tools/lib/api.js',
  ];

  for (const path of candidates) {
    if (!existsSync(path)) continue;
    const src = readFileSync(path, 'utf8');
    const id = src.match(/FIREBASE_CLIENT_ID",\s*"([^"]+)"/);
    const secret = src.match(/FIREBASE_CLIENT_SECRET",\s*"([^"]+)"/);
    if (id && secret) return { clientId: id[1], clientSecret: secret[1], source: path };
  }

  throw new Error(
    'Tidak menemukan OAuth client firebase-tools. Pastikan firebase-tools terpasang ' +
      '(npm i -g firebase-tools) lalu jalankan ulang.',
  );
}

function readTokens() {
  const path = join(homedir(), '.config', 'configstore', 'firebase-tools.json');
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  if (!raw.tokens?.refresh_token) {
    throw new Error('refresh_token tidak ditemukan. Jalankan `firebase login` lebih dulu.');
  }
  return raw.tokens;
}

async function accessToken(tokens) {
  if (tokens.access_token && tokens.expires_at > Date.now() + 60_000) return tokens.access_token;
  const { clientId, clientSecret } = readOAuthClient();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: tokens.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error(`Gagal refresh token: HTTP ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

const CONFIG_URL = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`;

async function getConfig(token) {
  const res = await fetch(CONFIG_URL, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.status.toString().startsWith('2')) {
    throw new Error(`Gagal membaca konfigurasi: HTTP ${res.status} ${await res.text()}`);
  }
  return res.json();
}

async function main() {
  const command = process.argv[2] ?? 'status';
  const token = await accessToken(readTokens());

  if (command === 'enable-anonymous') {
    const res = await fetch(`${CONFIG_URL}?updateMask=signIn.anonymous`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ signIn: { anonymous: { enabled: true } } }),
    });
    const text = await res.text();
    console.log(`PATCH -> HTTP ${res.status}`);
    if (!res.ok) {
      console.log(text.slice(0, 600));
      process.exit(1);
    }
    const after = await getConfig(token);
    console.log('signIn.anonymous =', JSON.stringify(after?.signIn?.anonymous ?? null));
    return;
  }

  const data = await getConfig(token);

  if (command === 'domains') {
    console.log(JSON.stringify(data.authorizedDomains ?? [], null, 2));
    return;
  }

  // status (default)
  console.log(`Proyek          : ${PROJECT}`);
  console.log(`signIn.anonymous: ${JSON.stringify(data?.signIn?.anonymous ?? null)}`);
  console.log('\nAuthorized domains:');
  for (const d of data.authorizedDomains ?? []) console.log(`  - ${d}`);

  const providers = Object.keys(data.signIn ?? {}).filter((k) => k !== 'hashConfig');
  console.log(`\nKunci signIn    : ${providers.join(', ') || '(tidak ada)'}`);
}

main().catch((e) => {
  console.error('FATAL', e.message);
  process.exit(1);
});
