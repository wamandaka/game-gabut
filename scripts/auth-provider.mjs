/**
 * Membaca / mengubah konfigurasi provider Firebase Auth lewat Identity Toolkit API.
 *
 * Token diambil dari sesi `firebase login` yang tersimpan di configstore,
 * lalu di-refresh memakai OAuth client yang sama dengan firebase-tools.
 *
 * Pemakaian:
 *   node scripts/auth-provider.mjs            # baca (read-only)
 *   node scripts/auth-provider.mjs --enable-anonymous
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PROJECT = process.env.GCLOUD_PROJECT || 'game-gabut-fd319';

const CLIENT_ID = '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com';
const CLIENT_SECRET = 'j9iVZfS8kkCEFUPaAeJV0sAi';

function readTokens() {
  const path = join(homedir(), '.config', 'configstore', 'firebase-tools.json');
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  if (!raw.tokens?.refresh_token) {
    throw new Error('refresh_token tidak ditemukan. Jalankan `firebase login` lebih dulu.');
  }
  return raw.tokens;
}

async function freshAccessToken(tokens) {
  const now = Date.now();
  if (tokens.access_token && tokens.expires_at && tokens.expires_at > now + 60_000) {
    return tokens.access_token;
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: tokens.refresh_token,
      grant_type: 'refresh_token',
    }),
  });

  if (!res.ok) {
    throw new Error(`Gagal refresh token: HTTP ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return data.access_token;
}

const ENDPOINTS = [
  `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`,
  `https://identitytoolkit.googleapis.com/v2/projects/${PROJECT}/identityPlatformConfig`,
  `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/identityPlatformConfig`,
];

async function tryGet(token, url) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const text = await res.text();
  return { url, status: res.status, text };
}

async function main() {
  const tokens = readTokens();
  const token = await freshAccessToken(tokens);
  console.log('Access token segar diperoleh.\n');

  let found = null;
  for (const url of ENDPOINTS) {
    const r = await tryGet(token, url);
    console.log(`GET ${url}\n  -> HTTP ${r.status}`);
    if (r.status === 200) {
      found = r;
      break;
    }
  }

  if (!found) {
    console.log('\nTidak ada endpoint yang merespons 200. Coba periksa izin OAuth.');
    process.exit(1);
  }

  console.log('\n=== Konfigurasi saat ini ===');
  console.log(found.text.slice(0, 2000));

  if (!process.argv.includes('--enable-anonymous')) {
    console.log('\n(Read-only. Jalankan dengan --enable-anonymous untuk mengubah.)');
    process.exit(0);
  }

  console.log('\n=== Mengaktifkan Anonymous ===');
  const patchRes = await fetch(found.url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ signIn: { anonymous: { enabled: true } } }),
  });
  const patchText = await patchRes.text();
  console.log(`PATCH -> HTTP ${patchRes.status}`);
  console.log(patchText.slice(0, 1200));

  const after = await tryGet(token, found.url);
  console.log('\n=== Konfigurasi setelah perubahan ===');
  console.log(after.text.slice(0, 2000));
}

main().catch((e) => {
  console.error('FATAL', e.message);
  process.exit(1);
});
