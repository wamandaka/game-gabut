/**
 * Menguji firestore.rules dengan MEMAINKAN ULANG payload persis yang dikirim
 * klien, lewat REST API emulator Firestore.
 *
 * Emulator menerima JWT tanpa verifikasi tanda tangan dan membaca `user_id`
 * dari payload, sehingga kita bisa menyimulasikan pemain yang sudah login
 * tanpa Firebase Auth sungguhan.
 *
 * Jalankan:
 *   firebase emulators:exec --only firestore --project game-gabut-fd319 \
 *     "node scripts/rules-replay.mjs"
 */
const PROJECT = process.env.GCLOUD_PROJECT || 'game-gabut-fd319';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function tokenFor(uid, email = `${uid}@test.dev`) {
  const now = Math.floor(Date.now() / 1000);
  return (
    `${b64url({ alg: 'none', typ: 'JWT' })}.` +
    `${b64url({
      iss: `https://securetoken.google.com/${PROJECT}`,
      aud: PROJECT,
      auth_time: now,
      user_id: uid,
      sub: uid,
      iat: now,
      exp: now + 3600,
      email,
      firebase: { identities: {}, sign_in_provider: 'google.com' },
    })}.`
  );
}

function value(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number')
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } };
  return { mapValue: { fields: fields(v) } };
}

function fields(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = value(v);
  return out;
}

const docName = (path) => `projects/${PROJECT}/databases/(default)/documents/${path}`;

/** writes: [{ path, data?, createOnly? } | { delete: path }] */
async function commit(uid, writes) {
  const headers = { 'Content-Type': 'application/json' };
  // uid === null menyimulasikan klien yang belum login.
  if (uid) headers.Authorization = `Bearer ${tokenFor(uid)}`;

  const res = await fetch(`${BASE}:commit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      writes: writes.map((w) => {
        if (w.delete) return { delete: docName(w.delete) };
        return {
          update: { name: docName(w.path), fields: fields(w.data ?? {}) },
          ...(w.createOnly ? { currentDocument: { exists: false } } : {}),
          ...(w.updateOnly ? { currentDocument: { exists: true } } : {}),
        };
      }),
    }),
  });
  return { status: res.status, ok: res.ok, body: await res.text() };
}

const results = [];

async function kasus(name, uid, writes, expectOk) {
  const r = await commit(uid, writes);
  const pass = r.ok === expectOk;
  results.push({ name, pass, status: r.status, body: r.body.slice(0, 300) });
  console.log(
    `[${pass ? 'OK ' : 'GAGAL'}] ${name}\n        HTTP ${r.status} (diharapkan ${
      expectOk ? 'lolos' : 'ditolak'
    })`,
  );
  if (!r.ok) console.log(`        ${r.body.slice(0, 260)}`);
  return r;
}

const HOST_UID = 'host-google-uid-001';
const OTHER_UID = 'other-google-uid-002';
const INTRUDER_UID = 'intruder-uid-003';

const roomFields = (over = {}) => ({
  code: 'ABC234',
  gameType: 'snakes',
  status: 'waiting',
  hostUid: HOST_UID,
  minPlayers: 2,
  maxPlayers: 4,
  players: [
    {
      uid: HOST_UID,
      displayName: 'Sari',
      isHost: true,
      ready: false,
      active: true,
      seat: 0,
      joinedAt: '2026-01-01T00:00:00.000Z',
      lastSeenAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  memberUids: [HOST_UID],
  stateId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  version: 1,
  ...over,
});

async function main() {
  console.log(`Emulator : ${BASE}`);
  console.log(`Proyek   : ${PROJECT}\n`);

  // Bersihkan data emulator agar script dapat dijalankan berulang kali.
  await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
    method: 'DELETE',
  });

  console.log('--- HARUS LOLOS ---');

  await kasus(
    'ensureUserProfile: users/{uid} create',
    HOST_UID,
    [
      {
        path: `users/${HOST_UID}`,
        createOnly: true,
        data: {
          uid: HOST_UID,
          displayName: 'Sari',
          photoURL: null,
          isAnonymous: false,
          gamesPlayed: 0,
          wins: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          version: 1,
        },
      },
    ],
    true,
  );

  await kasus(
    'changeDisplayName: users/{uid} update (merge)',
    HOST_UID,
    [{ path: `users/${HOST_UID}`, updateOnly: true, data: { uid: HOST_UID, displayName: 'Sari D.', version: 1 } }],
    true,
  );

  await kasus(
    'createRoom: TRANSAKSI roomCodes/{code} + rooms/{id}',
    HOST_UID,
    [
      {
        path: 'roomCodes/ABC234',
        createOnly: true,
        data: { roomId: 'room-abc', createdAt: '2026-01-01T00:00:00.000Z' },
      },
      { path: 'rooms/room-abc', createOnly: true, data: roomFields() },
    ],
    true,
  );

  await kasus(
    'writePresence: rooms/{id}/presence/{uid} create',
    HOST_UID,
    [
      {
        path: `rooms/room-abc/presence/${HOST_UID}`,
        createOnly: true,
        data: { uid: HOST_UID, online: true, lastSeenAt: '2026-01-01T00:00:00.000Z' },
      },
    ],
    true,
  );

  await kasus(
    'writePresence: rooms/{id}/presence/{uid} update (heartbeat)',
    HOST_UID,
    [{ path: `rooms/room-abc/presence/${HOST_UID}`, updateOnly: true, data: { uid: HOST_UID, online: true } }],
    true,
  );

  await kasus(
    'setReady: rooms/{id} update oleh anggota',
    HOST_UID,
    [{ path: 'rooms/room-abc', updateOnly: true, data: roomFields({ version: 2 }) }],
    true,
  );

  // PENTING: pelakunya adalah PEMAIN BARU (bukan host). Inilah jalur
  // `joinRoomByCode` yang sesungguhnya — sebelumnya tidak teruji.
  await kasus(
    'joinRoom: pemain BARU menambahkan dirinya sendiri',
    OTHER_UID,
    [
      {
        path: 'rooms/room-abc',
        updateOnly: true,
        data: roomFields({
          version: 3,
          memberUids: [HOST_UID, OTHER_UID],
          players: [
            roomFields().players[0],
            {
              uid: OTHER_UID,
              displayName: 'Budi',
              isHost: false,
              ready: false,
              active: true,
              seat: 1,
              joinedAt: '2026-01-01T00:01:00.000Z',
              lastSeenAt: '2026-01-01T00:01:00.000Z',
            },
          ],
        }),
      },
    ],
    true,
  );

  // Pemain yang pernah offline lalu kembali: roster menyusut saat offline,
  // lalu `touchPresence` mengaktifkan kembali. Jangan sampai terkunci.
  await kasus(
    'langkah 1: tandai Budi offline (active false, tetap anggota)',
    OTHER_UID,
    [
      {
        path: 'rooms/room-abc',
        updateOnly: true,
        data: roomFields({
          version: 4,
          memberUids: [HOST_UID, OTHER_UID],
          players: [
            roomFields().players[0],
            {
              uid: OTHER_UID,
              displayName: 'Budi',
              isHost: false,
              ready: false,
              active: false,
              seat: 1,
              joinedAt: '2026-01-01T00:01:00.000Z',
              lastSeenAt: '2026-01-01T00:02:00.000Z',
            },
          ],
        }),
      },
    ],
    true,
  );

  await kasus(
    'touchPresence: Budi mengaktifkan kembali dirinya sendiri',
    OTHER_UID,
    [
      {
        path: 'rooms/room-abc',
        updateOnly: true,
        data: roomFields({
          version: 5,
          memberUids: [HOST_UID, OTHER_UID],
          players: [
            roomFields().players[0],
            {
              uid: OTHER_UID,
              displayName: 'Budi',
              isHost: false,
              ready: false,
              active: true,
              seat: 1,
              joinedAt: '2026-01-01T00:01:00.000Z',
              lastSeenAt: '2026-01-01T00:03:00.000Z',
            },
          ],
        }),
      },
    ],
    true,
  );

  await kasus(
    'host migration: rooms/{id} update (hostUid berubah)',
    HOST_UID,
    [
      {
        path: 'rooms/room-abc',
        updateOnly: true,
        data: roomFields({
          version: 4,
          hostUid: OTHER_UID,
          memberUids: [HOST_UID, OTHER_UID],
        }),
      },
    ],
    true,
  );

  await kasus(
    'deletePresence: rooms/{id}/presence/{uid} delete',
    HOST_UID,
    [{ delete: `rooms/room-abc/presence/${HOST_UID}` }],
    true,
  );

  // Situasi yang memicu bug: pemain TERAKHIR (juga host) menutup tab.
  // memberUids menjadi kosong, hostUid tetap menunjuk dia.
  // Dua commit terpisah, sama seperti createRoom lalu markPlayerOffline.
  await kasus(
    'langkah 1: rooms/{id} create untuk uji pemain terakhir',
    HOST_UID,
    [{ path: 'rooms/room-solo', createOnly: true, data: roomFields({ code: 'SOL001' }) }],
    true,
  );

  await kasus(
    'markPlayerOffline: pemain terakhir/host jadi offline (memberUids kosong)',
    HOST_UID,
    [
      {
        path: 'rooms/room-solo',
        updateOnly: true,
        data: roomFields({
          code: 'SOL001',
          version: 2,
          memberUids: [],
          players: [
            {
              uid: HOST_UID,
              displayName: 'Sari',
              isHost: true,
              ready: false,
              active: false,
              seat: 0,
              joinedAt: '2026-01-01T00:00:00.000Z',
              lastSeenAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        }),
      },
    ],
    true,
  );

  await kasus(
    'langkah 1: rooms/{id} + roomCodes/{code} create untuk uji leaveRoom',
    HOST_UID,
    [
      {
        path: 'roomCodes/DEL234',
        createOnly: true,
        data: { roomId: 'room-del', createdAt: '2026-01-01T00:00:00.000Z' },
      },
      { path: 'rooms/room-del', createOnly: true, data: roomFields({ code: 'DEL234' }) },
    ],
    true,
  );

  await kasus(
    'leaveRoom: TRANSAKSI delete rooms/{id} + roomCodes/{code} oleh host',
    HOST_UID,
    [{ delete: 'rooms/room-del' }, { delete: 'roomCodes/DEL234' }],
    true,
  );

  await kasus(
    'rooms/{id} delete oleh NON-host',
    INTRUDER_UID,
    [{ delete: 'rooms/room-abc' }],
    false,
  );

  console.log('\n--- JALUR FALLBACK (tanpa Cloud Functions) ---');

  await kasus(
    'startRoom fallback: HOST mengubah status waiting -> playing',
    HOST_UID,
    [
      {
        path: 'rooms/room-abc',
        updateOnly: true,
        data: roomFields({ version: 10, status: 'playing' }),
      },
    ],
    true,
  );

  await kasus(
    'state/current CREATE oleh anggota (version 1, updatedBy dirinya)',
    HOST_UID,
    [
      {
        path: 'rooms/room-abc/state/current',
        createOnly: true,
        data: { gameType: 'snakes', status: 'playing', version: 1, updatedBy: HOST_UID },
      },
    ],
    true,
  );

  await kasus(
    'state/current UPDATE oleh anggota (version naik tepat 1)',
    HOST_UID,
    [
      {
        path: 'rooms/room-abc/state/current',
        updateOnly: true,
        data: { gameType: 'snakes', status: 'playing', version: 2, updatedBy: HOST_UID },
      },
    ],
    true,
  );

  await kasus(
    'actions/{id} CREATE oleh anggota (log idempotensi)',
    HOST_UID,
    [
      {
        path: 'rooms/room-abc/actions/host-1',
        createOnly: true,
        data: { clientId: 'host', seq: 1, uid: HOST_UID, actionType: 'move' },
      },
    ],
    true,
  );

  await kasus(
    'endRoom fallback: HOST mengubah status playing -> finished',
    HOST_UID,
    [
      {
        path: 'rooms/room-abc',
        updateOnly: true,
        data: roomFields({ version: 11, status: 'finished' }),
      },
    ],
    true,
  );

  console.log('\n--- HARUS DITOLAK ---');

  await kasus(
    'startRoom oleh NON-host',
    INTRUDER_UID,
    [
      {
        path: 'rooms/room-abc',
        updateOnly: true,
        data: roomFields({ version: 12, status: 'playing' }),
      },
    ],
    false,
  );

  await kasus(
    'state/current UPDATE dengan version TIDAK naik tepat 1',
    HOST_UID,
    [
      {
        path: 'rooms/room-abc/state/current',
        updateOnly: true,
        data: { gameType: 'snakes', status: 'playing', version: 5, updatedBy: HOST_UID },
      },
    ],
    false,
  );

  await kasus(
    'state/current UPDATE mengatasnamakan orang lain',
    HOST_UID,
    [
      {
        path: 'rooms/room-abc/state/current',
        updateOnly: true,
        data: { gameType: 'snakes', status: 'playing', version: 3, updatedBy: OTHER_UID },
      },
    ],
    false,
  );

  await kasus(
    'state/current UPDATE oleh NON-anggota',
    INTRUDER_UID,
    [
      {
        path: 'rooms/room-abc/state/current',
        updateOnly: true,
        data: { gameType: 'snakes', status: 'playing', version: 3, updatedBy: INTRUDER_UID },
      },
    ],
    false,
  );

  await kasus(
    'rooms/{id}/private/{uid} write oleh klien',
    HOST_UID,
    [{ path: `rooms/room-abc/private/${HOST_UID}`, data: { hand: [] } }],
    false,
  );

  await kasus(
    'rooms/{id}/actions/{id} UPDATE (log tidak boleh diubah)',
    HOST_UID,
    [{ path: 'rooms/room-abc/actions/host-1', updateOnly: true, data: { seq: 999 } }],
    false,
  );

  await kasus(
    'rooms/{id} update oleh NON-anggota (belum pernah bergabung)',
    INTRUDER_UID,
    [{ path: 'rooms/room-abc', updateOnly: true, data: roomFields({ version: 9 }) }],
    false,
  );

  await kasus(
    'roomCodes/{code} update (mengambil alih kode)',
    HOST_UID,
    [{ path: 'roomCodes/ABC234', updateOnly: true, data: { roomId: 'hijacked' } }],
    false,
  );

  await kasus(
    'roomCodes/{code} create dengan kode tidak valid',
    HOST_UID,
    [{ path: 'roomCodes/abc123', createOnly: true, data: { roomId: 'x', createdAt: 'y' } }],
    false,
  );

  await kasus(
    'users/{uid} create milik orang lain',
    OTHER_UID,
    [{ path: `users/${HOST_UID}`, createOnly: true, data: { uid: HOST_UID, displayName: 'Hacked', version: 1 } }],
    false,
  );

  await kasus(
    'rooms/{id}/presence/{uid} milik orang lain',
    OTHER_UID,
    [{ path: `rooms/room-abc/presence/${HOST_UID}`, data: { uid: HOST_UID, online: false } }],
    false,
  );

  await kasus(
    'TANPA login: users/{uid} create',
    null,
    [{ path: 'users/anon-x', createOnly: true, data: { uid: 'anon-x', version: 1 } }],
    false,
  );

  console.log('\n=== RINGKASAN ===');
  const gagal = results.filter((r) => !r.pass);
  console.log(`Lulus : ${results.length - gagal.length}/${results.length}`);
  for (const g of gagal) console.log(`  X ${g.name} (HTTP ${g.status})\n     ${g.body}`);
  process.exit(gagal.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
