/**
 * Menguji firestore.rules dengan MEMAINKAN ULANG payload klien ke emulator.
 *
 * DUA aturan penting tentang cara Firestore mengevaluasi rules, yang membuat
 * versi sebelumnya dari skrip ini memberi sinyal menyesatkan:
 *
 *  1. Satu kasus = satu ruangan sendiri. Jangan bergantung pada urutan.
 *  2. `get()` / `exists()` TIDAK melihat tulisan dalam commit yang sama.
 *     Karena itu create dan update pada dokumen yang sama tidak boleh digabung,
 *     dan ruangan tidak boleh dibuat dalam commit yang sama dengan state-nya.
 *     Alur nyata memang terpisah: createRoom dulu, startRoom belakangan.
 *
 * Jalankan: npm run test:rules
 */
const PROJECT = process.env.GCLOUD_PROJECT || 'game-gabut-fd319';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

const HOST_UID = 'host-uid-001';
const GUEST_UID = 'guest-uid-002';
const INTRUDER_UID = 'intruder-uid-003';

const results = [];
let roomSeq = 0;

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function tokenFor(uid) {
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
      email: `${uid}@test.dev`,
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

async function commit(uid, writes) {
  const headers = { 'Content-Type': 'application/json' };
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
  return { ok: res.ok, status: res.status, body: await res.text() };
}

/** Commit persiapan — harus lolos, kalau tidak pengujian tidak valid. */
async function setup(label, uid, writes) {
  const r = await commit(uid, writes);
  if (!r.ok) {
    console.log(`[GAGAL SETUP] ${label} (HTTP ${r.status})\n        ${r.body.slice(0, 220)}`);
    results.push({ name: `setup: ${label}`, pass: false, status: r.status, body: r.body });
  }
  return r.ok;
}

async function expect(name, uid, writes, shouldPass) {
  const r = await commit(uid, writes);
  const pass = r.ok === shouldPass;
  results.push({ name, pass, status: r.status, body: r.body.slice(0, 240) });
  console.log(`[${pass ? 'OK ' : 'GAGAL'}] ${name}  (HTTP ${r.status})`);
  if (!r.ok) console.log(`        ${r.body.slice(0, 200)}`);
}

const GUEST_PLAYER = {
  uid: GUEST_UID,
  displayName: 'Tamu',
  isHost: false,
  ready: false,
  active: true,
  seat: 1,
  joinedAt: '2026-01-01T00:01:00.000Z',
  lastSeenAt: '2026-01-01T00:01:00.000Z',
};

/** Ruangan segar per kasus, dengan kode yang sah menurut aturan. */
function freshRoom(label) {
  roomSeq += 1;
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  let n = roomSeq;
  for (let i = 0; i < 6; i += 1) {
    code = ALPHABET[n % ALPHABET.length] + code;
    n = Math.floor(n / ALPHABET.length);
  }
  return {
    label,
    code,
    roomId: `room-${roomSeq}-${label}`,
    data: {
      code,
      gameType: 'snakes',
      status: 'waiting',
      hostUid: HOST_UID,
      minPlayers: 2,
      maxPlayers: 4,
      players: [
        {
          uid: HOST_UID,
          displayName: 'Host',
          isHost: true,
          ready: true,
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
    },
  };
}

function roomCreateWrites(room, overrides = {}) {
  const data = { ...room.data, ...overrides };
  return [
    {
      path: `roomCodes/${room.code}`,
      createOnly: true,
      data: { roomId: room.roomId, createdAt: '2026-01-01T00:00:00.000Z' },
    },
    { path: `rooms/${room.roomId}`, createOnly: true, data },
  ];
}

function roomUpdate(room, overrides = {}) {
  return {
    path: `rooms/${room.roomId}`,
    updateOnly: true,
    data: { ...room.data, ...overrides },
  };
}

function stateCreate(room, uid, version = 1) {
  return {
    path: `rooms/${room.roomId}/state/current`,
    createOnly: true,
    data: { gameType: 'snakes', status: 'playing', version, updatedBy: uid },
  };
}

function stateUpdate(room, uid, version) {
  return {
    path: `rooms/${room.roomId}/state/current`,
    updateOnly: true,
    data: { gameType: 'snakes', status: 'playing', version, updatedBy: uid },
  };
}

async function main() {
  await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
    method: 'DELETE',
  });
  console.log(`Emulator: ${BASE}`);
  console.log(`Proyek  : ${PROJECT}\n`);

  // ===================== Pembuatan ruangan =====================
  console.log('--- Ruangan & kode ---');
  let room = freshRoom('A1');
  await expect('createRoom: host membuat ruangan + memesan kode', HOST_UID, roomCreateWrites(room), true);

  room = freshRoom('A2');
  await expect(
    'createRoom dengan hostUid orang lain',
    HOST_UID,
    roomCreateWrites(room, { hostUid: GUEST_UID }),
    false,
  );

  await expect(
    'roomCodes: kode tidak valid (huruf kecil / angka 0-1)',
    HOST_UID,
    [{ path: 'roomCodes/abc123', createOnly: true, data: { roomId: 'x', createdAt: 'y' } }],
    false,
  );

  room = freshRoom('A4');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'roomCodes: UPDATE (mengambil alih kode)',
    HOST_UID,
    [{ path: `roomCodes/${room.code}`, updateOnly: true, data: { roomId: 'hijacked' } }],
    false,
  );

  // ===================== Keanggotaan =====================
  console.log('\n--- Keanggotaan ruangan ---');
  room = freshRoom('B1');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'joinRoom: pemain BARU menambahkan dirinya sendiri',
    GUEST_UID,
    [
      roomUpdate(room, {
        players: [room.data.players[0], GUEST_PLAYER],
        memberUids: [HOST_UID, GUEST_UID],
        version: 2,
      }),
    ],
    true,
  );

  room = freshRoom('B2');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'joinRoom oleh orang asing TANPA menambahkan dirinya',
    INTRUDER_UID,
    [roomUpdate(room, { version: 2 })],
    false,
  );

  room = freshRoom('B3');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'room update: mengubah code/gameType',
    HOST_UID,
    [roomUpdate(room, { code: 'ZZZZZZ', gameType: 'uno', version: 2 })],
    false,
  );

  room = freshRoom('B4');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'host migration: hostUid pindah ke anggota lain',
    HOST_UID,
    [
      roomUpdate(room, {
        hostUid: GUEST_UID,
        players: [room.data.players[0], GUEST_PLAYER],
        memberUids: [HOST_UID, GUEST_UID],
        version: 2,
      }),
    ],
    true,
  );

  room = freshRoom('B5');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'hostUid ditunjuk ke orang DI LUAR keanggotaan',
    HOST_UID,
    [roomUpdate(room, { hostUid: INTRUDER_UID, version: 2 })],
    false,
  );

  // ===================== Presence =====================
  console.log('\n--- Presence ---');
  room = freshRoom('C1');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'presence: menulis dokumen sendiri',
    HOST_UID,
    [
      {
        path: `rooms/${room.roomId}/presence/${HOST_UID}`,
        createOnly: true,
        data: { uid: HOST_UID, online: true },
      },
    ],
    true,
  );

  room = freshRoom('C2');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'presence: menulis dokumen orang lain',
    INTRUDER_UID,
    [
      {
        path: `rooms/${room.roomId}/presence/${HOST_UID}`,
        createOnly: true,
        data: { uid: HOST_UID, online: false },
      },
    ],
    false,
  );

  // ===================== Jalur fallback tanpa Cloud Functions =====================
  console.log('\n--- Mulai & main tanpa Cloud Functions ---');

  room = freshRoom('D1');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'startRoom fallback: HOST -> status playing',
    HOST_UID,
    [roomUpdate(room, { status: 'playing', stateId: 'current', version: 2 })],
    true,
  );

  room = freshRoom('D2');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'startRoom oleh NON-host',
    GUEST_UID,
    [roomUpdate(room, { status: 'playing', version: 2 })],
    false,
  );

  // Inilah transaksi startRoomLocalityang sesungguhnya:
  // membuat state + mengubah status ruangan dalam SATU commit.
  room = freshRoom('D3');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'TRANSAKSI startRoom: state/current dibuat + ruangan jadi playing',
    HOST_UID,
    [stateCreate(room, HOST_UID), roomUpdate(room, { status: 'playing', stateId: 'current', version: 2 })],
    true,
  );

  room = freshRoom('D4');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'state/current CREATE dengan updatedBy orang lain',
    HOST_UID,
    [stateCreate(room, GUEST_UID)],
    false,
  );

  room = freshRoom('D5');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'state/current CREATE oleh NON-anggota',
    INTRUDER_UID,
    [stateCreate(room, INTRUDER_UID)],
    false,
  );

  room = freshRoom('D6');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await setup('state awal D6', HOST_UID, [stateCreate(room, HOST_UID)]);
  await expect(
    'state/current UPDATE: versi naik tepat 1',
    HOST_UID,
    [stateUpdate(room, HOST_UID, 2)],
    true,
  );

  room = freshRoom('D7');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await setup('state awal D7', HOST_UID, [stateCreate(room, HOST_UID)]);
  await expect(
    'state/current UPDATE: versi tidak naik (replay state lama)',
    HOST_UID,
    [stateUpdate(room, HOST_UID, 1)],
    false,
  );

  room = freshRoom('D8');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await setup('log aksi D8', HOST_UID, [
    {
      path: `rooms/${room.roomId}/actions/host-1`,
      createOnly: true,
      data: { clientId: 'c1', seq: 1, uid: HOST_UID, actionType: 'move' },
    },
  ]);
  await expect(
    'actions log: tidak boleh diubah setelah dibuat',
    HOST_UID,
    [{ path: `rooms/${room.roomId}/actions/host-1`, updateOnly: true, data: { seq: 999 } }],
    false,
  );

  room = freshRoom('D9');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'endRoom fallback: waiting -> playing',
    HOST_UID,
    [roomUpdate(room, { status: 'playing', version: 2 })],
    true,
  );
  await expect(
    'endRoom fallback: playing -> finished',
    HOST_UID,
    [roomUpdate(room, { status: 'finished', version: 3 })],
    true,
  );

  // ===================== Selalu ditolak =====================
  console.log('\n--- Selalu ditolak ---');

  room = freshRoom('E1');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await setup('state awal E1', HOST_UID, [stateCreate(room, HOST_UID)]);
  await expect(
    'state/current DELETE oleh siapa pun',
    HOST_UID,
    [{ delete: `rooms/${room.roomId}/state/current` }],
    false,
  );

  room = freshRoom('E2');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect(
    'private/{uid} ditulis klien',
    HOST_UID,
    [{ path: `rooms/${room.roomId}/private/${HOST_UID}`, createOnly: true, data: { hand: [] } }],
    false,
  );

  await expect(
    'users/{uid} milik orang lain',
    INTRUDER_UID,
    [{ path: `users/${HOST_UID}`, createOnly: true, data: { uid: HOST_UID, displayName: 'Hacked', version: 1 } }],
    false,
  );

  room = freshRoom('E4');
  await expect('TANPA login: membuat ruangan', null, roomCreateWrites(room), false);

  room = freshRoom('E5');
  await setup(`ruangan ${room.label}`, HOST_UID, roomCreateWrites(room));
  await expect('TANPA login: menulis state permainan', null, [stateCreate(room, HOST_UID)], false);

  console.log('\n=== RINGKASAN ===');
  const gagal = results.filter((r) => !r.pass);
  console.log(`Lulus : ${results.length - gagal.length}/${results.length}`);
  for (const g of gagal) console.log(`  X ${g.name} (HTTP ${g.status})\n     ${g.body.slice(0, 200)}`);
  process.exit(gagal.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
