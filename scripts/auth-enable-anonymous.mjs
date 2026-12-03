/**
 * Mencoba beberapa bentuk PATCH untuk mengaktifkan provider Anonymous,
 * memakai `updateMask` agar hanya field itu yang diubah (aman).
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PROJECT = process.env.GCLOUD_PROJECT || 'game-gabut-fd319';
const CLIENT_ID = '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com';
const CLIENT_SECRET = 'j9iVZfS8kkCEFUPaAeJV0sAi';

function readTokens() {
  const raw = JSON.parse(
    readFileSync(join(homedir(), '.config', 'configstore', 'firebase-tools.json'), 'utf8'),
  );
  return raw.tokens;
}

async function accessToken(tokens) {
  if (tokens.access_token && tokens.expires_at > Date.now() + 60_000) return tokens.access_token;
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
  if (!res.ok) throw new Error(`refresh gagal: HTTP ${res.status}`);
  return (await res.json()).access_token;
}

const ATTEMPTS = [
  {
    name: 'admin/v2/config + updateMask=signIn.anonymous',
    url: `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config?updateMask=signIn.anonymous`,
    body: { signIn: { anonymous: { enabled: true } } },
  },
  {
    name: 'admin/v2/config + updateMask=signIn.anonymous.enabled',
    url: `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config?updateMask=signIn.anonymous.enabled`,
    body: { signIn: { anonymous: { enabled: true } } },
  },
  {
    name: 'v2/identityPlatformConfig + updateMask=signIn.anonymous',
    url: `https://identitytoolkit.googleapis.com/v2/projects/${PROJECT}/identityPlatformConfig?updateMask=signIn.anonymous`,
    body: { signIn: { anonymous: { enabled: true } } },
  },
  {
    name: 'admin/v2/config + allowlistedProviders',
    url: `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config?updateMask=signIn.anonymous,signIn.allowlistedProviders`,
    body: {
      signIn: { anonymous: { enabled: true }, allowlistedProviders: ['anonymous.com'] },
    },
  },
];

async function main() {
  const token = await accessToken(readTokens());

  for (const attempt of ATTEMPTS) {
    process.stdout.write(`\n--- ${attempt.name}\n`);
    const res = await fetch(attempt.url, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(attempt.body),
    });
    const text = await res.text();
    console.log(`  HTTP ${res.status}`);
    console.log(`  ${text.slice(0, 400)}`);
    if (res.status === 200) {
      console.log('\nBERHASIL. Memeriksa konfigurasi akhir...');
      const after = await fetch(
        `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const data = await after.json();
      console.log('signIn.anonymous =', JSON.stringify(data?.signIn?.anonymous ?? null));
      process.exit(0);
    }
  }

  console.log('\nSemua percobaan gagal.');
  process.exit(1);
}

main().catch((e) => {
  console.error('FATAL', e.message);
  process.exit(1);
});
