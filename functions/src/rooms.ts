import { getFirestore, FieldValue, type Transaction } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import {
  allPlayersReady,
  assertStartable,
  electNewHost,
  requireString,
  requireUid,
} from './validation';
import {
  applyGameAction,
  createInitialState,
  normalizeAction,
  redactState,
  type AnyGameState,
} from './games';
import { GAME_RULES } from '../../src/config/constants';
import type { GameType } from '../../src/types/game';
import { generateRoomCode } from '../../src/utils/roomCode';

const db = getFirestore();

interface RoomPlayerRow {
  uid: string;
  displayName: string;
  isHost: boolean;
  ready: boolean;
  active: boolean;
  seat: number;
  joinedAt: string;
  lastSeenAt: string;
}

interface RoomRow {
  code: string;
  gameType: GameType;
  status: 'waiting' | 'playing' | 'finished' | 'cancelled';
  hostUid: string;
  minPlayers: number;
  maxPlayers: number;
  players: RoomPlayerRow[];
  /** Keanggotaan untuk dicek oleh security rules (rules tidak punya list.map). */
  memberUids: string[];
  stateId: string | null;
  createdAt: unknown;
  updatedAt: unknown;
  version: number;
}

/**
 * Keanggotaan ruangan = pernah bergabung dan belum keluar (bukan "sedang aktif").
 * Lihat `toMemberUids` di src/types/room.ts untuk alasannya.
 */
function memberUidsOf(players: RoomPlayerRow[]): string[] {
  return players.map((p) => p.uid);
}

function nowIso(): string {
  return new Date().toISOString();
}

function activePlayers(room: RoomRow): RoomPlayerRow[] {
  return room.players.filter((p) => p.active);
}

function fail(code: string, message: string): never {
  throw new HttpsError(code as never, message);
}

function assertAuth(uid: unknown): string {
  if (typeof uid !== 'string' || uid.length === 0) {
    fail('unauthenticated', 'Anda harus masuk terlebih dahulu.');
  }
  return uid as string;
}

async function readRoom(
  transaction: Transaction,
  roomId: string,
): Promise<{ ref: FirebaseFirestore.DocumentReference; room: RoomRow }> {
  const ref = db.collection('rooms').doc(roomId);
  const snapshot = await transaction.get(ref);
  if (!snapshot.exists) fail('not-found', 'Ruangan tidak ditemukan.');
  return { ref, room: snapshot.data() as RoomRow };
}

/**
 * Membuat ruangan baru dengan kode unik 6 karakter.
 *
 * Keunikan kode dijamin oleh transaksi pada koleksi `roomCodes/{code}`:
 * kode baru hanya ditulis bila dokumennya belum ada, sehingga dua
 * permintaan simultan tidak pernah menghasilkan kode yang sama.
 */
export const createRoom = onCall(async (request) => {
  const hostUid = assertAuth(request.auth?.uid ?? request.data?.hostUid);
  const gameType = requireString(request.data?.gameType, 'gameType') as GameType;
  const hostDisplayName = requireString(request.data?.hostDisplayName, 'hostDisplayName');

  if (!(gameType in GAME_RULES)) {
    fail('invalid-argument', 'Jenis permainan tidak dikenal.');
  }
  const limits = GAME_RULES[gameType];

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateRoomCode();
    const codeRef = db.collection('roomCodes').doc(code);

    try {
      const roomId = await db.runTransaction(async (transaction) => {
        const codeSnapshot = await transaction.get(codeRef);
        if (codeSnapshot.exists) {
          throw new Error('CODE_COLLISION');
        }

        const roomRef = db.collection('rooms').doc();
        const player: RoomPlayerRow = {
          uid: hostUid,
          displayName: hostDisplayName,
          isHost: true,
          ready: false,
          active: true,
          seat: 0,
          joinedAt: nowIso(),
          lastSeenAt: nowIso(),
        };

        transaction.set(codeRef, { roomId: roomRef.id, createdAt: FieldValue.serverTimestamp() });
        transaction.set(roomRef, {
          code,
          gameType,
          status: 'waiting',
          hostUid,
          minPlayers: limits.minPlayers,
          maxPlayers: limits.maxPlayers,
          players: [player],
          memberUids: [player.uid],
          stateId: null,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          version: 1,
        } satisfies Partial<RoomRow> & Record<string, unknown>);

        return roomRef.id;
      });

      const snapshot = await db.collection('rooms').doc(roomId).get();
      return { room: { id: roomId, ...(snapshot.data() as RoomRow) } };
    } catch (error) {
      if (error instanceof Error && error.message === 'CODE_COLLISION') continue;
      logger.error('createRoom gagal', error);
      fail('internal', 'Gagal membuat ruangan.');
    }
  }

  fail('resource-exhausted', 'Gagal menghasilkan kode ruangan unik.');
});

/**
 * Memulai permainan.
 *
 * - Menolak panggilan bila jumlah pemain di bawah minimum game
 *   (chess:2, snakes:2-4, uno:2-6, impostor:4-10).
 * - Memakai transaksi sehingga dua panggilan simultan tidak
 *   menghasilkan dua state permainan awal.
 */
export const startRoom = onCall(async (request) => {
  const uid = assertAuth(request.auth?.uid ?? request.data?.uid);
  const roomId = requireString(request.data?.roomId, 'roomId');

  const { ref, room } = await db.runTransaction(async (transaction) => {
    const result = await readRoom(transaction, roomId);
    const { room: current } = result;

    if (current.status !== 'waiting') {
      fail('failed-precondition', 'Ruangan sudah dimulai atau sudah selesai.');
    }
    if (current.hostUid !== uid) {
      fail('permission-denied', 'Hanya host yang dapat memulai permainan.');
    }

    const players = activePlayers(current);
    const validation = assertStartable(current.gameType, players.length);
    if (!validation.ok) {
      fail('failed-precondition', validation.message);
    }
    if (!allPlayersReady(players.map((p) => ({ active: p.active, ready: p.ready })))) {
      fail('failed-precondition', 'Semua pemain harus menyatakan siap terlebih dahulu.');
    }

    // Guard atomik: state dibuat hanya sekali.
    const stateRef = result.ref.collection('state').doc('current');
    const stateSnapshot = await transaction.get(stateRef);
    if (stateSnapshot.exists) {
      fail('already-exists', 'State permainan sudah dibuat sebelumnya.');
    }

    const initial = createInitialState({
      gameType: current.gameType,
      players: players.map((p) => ({ uid: p.uid, displayName: p.displayName, seat: p.seat })),
      now: nowIso(),
      actorUid: uid,
    });

    transaction.set(stateRef, serializeState(initial));
    transaction.update(result.ref, {
      status: 'playing',
      stateId: 'current',
      updatedAt: FieldValue.serverTimestamp(),
      version: current.version + 1,
    });

    return result;
  });

  const snapshot = await ref.get();
  return { room: { id: snapshot.id, ...(snapshot.data() as RoomRow) }, state: room.stateId };
});

/**
 * Mengakhiri ruangan.
 * Hanya host yang boleh mengakhiri; status menjadi `finished`.
 */
export const endRoom = onCall(async (request) => {
  const uid = assertAuth(request.auth?.uid ?? request.data?.uid);
  const roomId = requireString(request.data?.roomId, 'roomId');

  await db.runTransaction(async (transaction) => {
    const { ref, room } = await readRoom(transaction, roomId);
    if (room.hostUid !== uid) {
      fail('permission-denied', 'Hanya host yang dapat mengakhiri ruangan.');
    }
    transaction.update(ref, {
      status: 'finished',
      updatedAt: FieldValue.serverTimestamp(),
      version: room.version + 1,
    });
  });

  return { ok: true };
});

/**
 * Keluar dari ruangan dengan host migration.
 *
 * Saat host keluar pada ruangan berstatus `waiting`, host baru dipilih
 * dalam transaksi yang sama berdasarkan waktu bergabung paling awal.
 */
export const leaveRoom = onCall(async (request) => {
  const uid = assertAuth(request.auth?.uid ?? request.data?.uid);
  const roomId = requireString(request.data?.roomId, 'roomId');

  await db.runTransaction(async (transaction) => {
    const { ref, room } = await readRoom(transaction, roomId);
    const remaining = room.players.filter((p) => p.uid !== uid && p.active);
    const leaver = room.players.find((p) => p.uid === uid);
    if (!leaver) fail('failed-precondition', 'Anda tidak terdaftar di ruangan ini.');

    if (remaining.length === 0) {
      transaction.delete(ref);
      transaction.delete(db.collection('roomCodes').doc(room.code));
      return;
    }

    let hostUid = room.hostUid;
    const players = remaining.map((p) => ({ ...p }));
    if (room.hostUid === uid && room.status === 'waiting') {
      const elected = electNewHost(
        players.map((p) => ({ uid: p.uid, joinedAt: p.joinedAt, active: p.active })),
      );
      hostUid = elected ?? players[0]!.uid;
      for (const player of players) player.isHost = player.uid === hostUid;
    }

    transaction.update(ref, {
      players,
      memberUids: memberUidsOf(players),
      hostUid,
      updatedAt: FieldValue.serverTimestamp(),
      version: room.version + 1,
    });
  });

  return { ok: true };
});

/**
 * Mengirim aksi permainan.
 *
 * Reducer permainan dijalankan di dalam transaksi Firestore sehingga
 * dua aksi simultan pada giliran yang sama tidak menghasilkan state korup.
 * Aksi duplikat (clientId + seq yang sama) diabaikan secara idempoten.
 */
export const submitGameAction = onCall(async (request) => {
  const uid = assertAuth(request.auth?.uid ?? request.data?.uid);
  const roomId = requireString(request.data?.roomId, 'roomId');
  const clientId = requireString(request.data?.clientId, 'clientId');
  const seq = Number(request.data?.seq);
  if (!Number.isInteger(seq) || seq < 1) {
    fail('invalid-argument', 'Field "seq" harus bilangan bulat positif.');
  }
  const action = normalizeAction(request.data?.action ?? {});

  const result = await db.runTransaction(async (transaction) => {
    const { ref, room } = await readRoom(transaction, roomId);
    if (room.status !== 'playing') {
      fail('failed-precondition', 'Permainan belum berlangsung.');
    }

    const stateRef = ref.collection('state').doc('current');
    const stateSnapshot = await transaction.get(stateRef);
    if (!stateSnapshot.exists) {
      fail('failed-precondition', 'State permainan belum tersedia.');
    }

    const state = deserializeState(stateSnapshot.data() as Record<string, unknown>);
    const actor = room.players.find((p) => p.uid === uid && p.active);
    if (!actor) fail('permission-denied', 'Anda tidak terdaftar di ruangan ini.');

    // Idempotensi: abaikan aksi yang sudah pernah diproses.
    const logRef = ref.collection('actions').doc(`${clientId}:${seq}`);
    const logSnapshot = await transaction.get(logRef);
    if (logSnapshot.exists) {
      return { state, duplicated: true };
    }

    const applied = applyGameAction(state, { ...action, uid }, { now: nowIso() });
    if (!applied.ok) {
      fail('failed-precondition', applied.message);
    }

    transaction.set(stateRef, serializeState(applied.state));
    transaction.set(logRef, {
      clientId,
      seq,
      uid,
      actionType: action.type,
      processedAt: FieldValue.serverTimestamp(),
    });

    if (applied.state.status === 'finished') {
      transaction.update(ref, {
        status: 'finished',
        updatedAt: FieldValue.serverTimestamp(),
        version: room.version + 1,
      });
    }

    return { state: applied.state, duplicated: false };
  });

  return {
    state: redactState(result.state, uid),
    duplicated: result.duplicated,
    version: result.state.version,
  };
});

/**
 * Menandai pemain tidak aktif dan memigrasikan host bila perlu.
 * Dipanggil dari client saat tab ditutup.
 */
export const markPlayerOffline = onCall(async (request) => {
  const uid = assertAuth(request.auth?.uid ?? request.data?.uid);
  const roomId = requireString(request.data?.roomId, 'roomId');

  const hostUid = await db.runTransaction(async (transaction) => {
    const { ref, room } = await readRoom(transaction, roomId);
    const players = room.players.map((p) =>
      p.uid === uid ? { ...p, active: false, ready: false, lastSeenAt: nowIso() } : p,
    );

    let nextHostUid = room.hostUid;
    const currentHost = players.find((p) => p.uid === nextHostUid);
    if (room.status === 'waiting' && (!currentHost || !currentHost.active)) {
      const elected = electNewHost(
        players.map((p) => ({ uid: p.uid, joinedAt: p.joinedAt, active: p.active })),
      );
      if (elected) {
        nextHostUid = elected;
        for (const player of players) player.isHost = player.uid === elected;
      }
    }

    transaction.update(ref, {
      players,
      memberUids: memberUidsOf(players),
      hostUid: nextHostUid,
      updatedAt: FieldValue.serverTimestamp(),
      version: room.version + 1,
    });

    return nextHostUid;
  });

  return { ok: true, hostUid };
});

// ---- Serialisasi state ----

function serializeState(state: AnyGameState): Record<string, unknown> {
  return JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
}

function deserializeState(data: Record<string, unknown>): AnyGameState {
  return data as unknown as AnyGameState;
}

export { requireUid };
