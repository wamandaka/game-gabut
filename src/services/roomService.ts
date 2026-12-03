import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getDb, getFns } from '@/lib/firebase';
import { GAME_RULES } from '@/config/constants';
import type { GameType } from '@/types/game';
import type {
  JoinRoomInput,
  Room,
  RoomErrorCode,
  RoomPlayer,
  RoomResult,
  RoomStatus,
} from '@/types/room';
import { toMemberUids } from '@/types/room';
import { electNewHost, nextAvailableSeat, playerLimits, validatePlayerCount } from './roomRules';
import { describeFirebaseError } from './firebaseErrors';
import { startRoomLocally } from './localGameHost';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '@/utils/roomCode';

const ROOMS = 'rooms';

function nowIso(): string {
  return new Date().toISOString();
}

function toRoom(id: string, data: DocumentData): Room {
  const players = (data.players ?? []) as RoomPlayer[];
  return {
    id,
    code: data.code,
    gameType: data.gameType,
    status: data.status,
    hostUid: data.hostUid,
    maxPlayers: data.maxPlayers,
    minPlayers: data.minPlayers,
    players,
    // Fallback untuk dokumen lama yang belum punya field ini.
    memberUids: (data.memberUids as string[] | undefined) ?? toMemberUids(players),
    stateId: data.stateId ?? null,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
    version: data.version ?? 1,
  };
}

function toIso(value: unknown): string {
  if (typeof value === 'string') return value;
  const ts = value as { toDate?: () => Date } | null | undefined;
  if (ts && typeof ts.toDate === 'function') return ts.toDate().toISOString();
  return nowIso();
}

function ok<T>(data: T): RoomResult<T> {
  return { ok: true, data };
}

function err<T>(code: RoomErrorCode, message: string): RoomResult<T> {
  return { ok: false, error: { code, message } };
}

const CODE_COLLISION = 'CODE_COLLISION';

/**
 * Membuat ruangan baru.
 *
 * Kode ruangan dibuat unik secara atomik: transaksi memeriksa keberadaan
 * dokumen `roomCodes/{code}` lalu menuliskannya bersamaan dengan ruangan,
 * sehingga dua pembuatan bersamaan tidak menghasilkan kode sama.
 */
export async function createRoom(input: {
  gameType: GameType;
  hostUid: string;
  hostDisplayName: string;
}): Promise<RoomResult<Room>> {
  const limits = playerLimits(input.gameType);
  const host: RoomPlayer = {
    uid: input.hostUid,
    displayName: input.hostDisplayName,
    isHost: true,
    ready: false,
    active: true,
    seat: 0,
    joinedAt: nowIso(),
    lastSeenAt: nowIso(),
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const roomRef = await runTransaction(getDb(), async (transaction) => {
        const code = generateRoomCode();
        const codeRef = doc(getDb(), 'roomCodes', code);
        const codeSnapshot = await transaction.get(codeRef);
        if (codeSnapshot.exists()) {
          throw new Error(CODE_COLLISION);
        }

        const newRoomRef = doc(collection(getDb(), ROOMS));
        const payload = {
          code,
          gameType: input.gameType,
          status: 'waiting' as RoomStatus,
          hostUid: input.hostUid,
          minPlayers: limits.minPlayers,
          maxPlayers: limits.maxPlayers,
          players: [host],
          memberUids: [host.uid],
          stateId: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          version: 1,
        };

        transaction.set(codeRef, { roomId: newRoomRef.id, createdAt: serverTimestamp() });
        transaction.set(newRoomRef, payload);
        return newRoomRef;
      });

      const snapshot = await getDoc(roomRef);
      if (!snapshot.exists()) return err('room-not-found', 'Ruangan gagal dibuat.');
      return ok(toRoom(snapshot.id, snapshot.data()));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal membuat ruangan.';
      if (message === CODE_COLLISION) continue;
      return describeRoomFailure(error, 'Membuat ruangan');
    }
  }

  return err('permission-denied', 'Gagal menghasilkan kode ruangan unik. Silakan coba lagi.');
}

/** Menerjemahkan error Firebase ke hasil ruangan dengan pesan yang bisa ditindaklanjuti. */
function describeRoomFailure<T>(error: unknown, context: string): RoomResult<T> {
  const described = describeFirebaseError(error, context);
  return err(described.code as RoomErrorCode, described.message);
}

/**
 * Menjalankan operasi transaksi dengan percobaan ulang saat terjadi tabrakan.
 *
 * SDK Firestore hanya me-retry kode `ABORTED`. Tabrakan optimistis antar
 * transaksi sering muncul sebagai `FAILED_PRECONDITION` ("the stored version
 * does not match the required base version") — dan itu TIDAK di-retry, walau
 * sebenarnya aman dicoba lagi. Presence sangat rawan memicunya karena
 * `touchPresence` berjalan berbarengan saat mount (termasuk mount ganda
 * React StrictMode di mode dev).
 */
async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const code = (error as { code?: string }).code ?? '';
      const message = (error as Error)?.message ?? '';
      const retryable =
        code === 'aborted' ||
        code === 'unavailable' ||
        code === 'failed-precondition' ||
        /does not match the required base version/i.test(message);
      if (!retryable || attempt === attempts - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 80 * (attempt + 1)));
    }
  }
  throw lastError;
}

/** Mencari ruangan berdasarkan kode (6 karakter). */
export async function findRoomByCode(code: string): Promise<Room | null> {
  const normalized = normalizeRoomCode(code);
  if (!isValidRoomCode(normalized)) return null;

  const snapshot = await getDocs(
    query(collection(getDb(), ROOMS), where('code', '==', normalized), limit(1)),
  );
  const first = snapshot.docs[0];
  if (!first) return null;
  return toRoom(first.id, first.data());
}

/**
 * Bergabung ke ruangan berdasarkan kode.
 *
 * Mengembalikan error berkode:
 * - `room-not-found` bila kode tidak terdaftar
 * - `room-not-waiting` bila ruangan sudah berstatus playing/finished
 * - `room-full` bila kapasitas terlampaui
 * - `already-in-room` bila pemain sudah terdaftar
 */
export async function joinRoomByCode(input: JoinRoomInput): Promise<RoomResult<Room>> {
  const normalized = normalizeRoomCode(input.code);
  if (!isValidRoomCode(normalized)) {
    return err('room-not-found', 'Format kode ruangan tidak valid.');
  }

  try {
    const codeSnapshot = await getDoc(doc(getDb(), 'roomCodes', normalized));
    if (!codeSnapshot.exists()) {
      return err('room-not-found', 'Kode ruangan tidak ditemukan.');
    }
    const roomId = codeSnapshot.data().roomId as string;
    const roomRef = doc(getDb(), ROOMS, roomId);

    return await runTransaction(getDb(), async (transaction) => {
      const snapshot = await transaction.get(roomRef);
      if (!snapshot.exists()) return err('room-not-found', 'Kode ruangan tidak ditemukan.');

      const room = toRoom(snapshot.id, snapshot.data());
      if (room.status !== 'waiting') {
        return err('room-not-waiting', 'Ruangan sudah dimulai atau sudah selesai.');
      }
      if (room.players.some((p) => p.uid === input.uid && p.active)) {
        return err('already-in-room', 'Anda sudah berada di ruangan ini.');
      }

      const activePlayers = room.players.filter((p) => p.active);
      if (activePlayers.length >= room.maxPlayers) {
        return err('room-full', 'Ruangan sudah penuh.');
      }

      const seat = nextAvailableSeat(
        activePlayers.map((p) => p.seat),
        room.maxPlayers,
      );
      if (seat === null) return err('room-full', 'Ruangan sudah penuh.');

      const player: RoomPlayer = {
        uid: input.uid,
        displayName: input.displayName,
        isHost: false,
        ready: false,
        active: true,
        seat,
        joinedAt: nowIso(),
        lastSeenAt: nowIso(),
      };

      const players = [...room.players.filter((p) => p.active), player];
      transaction.update(roomRef, {
        players,
        memberUids: toMemberUids(players),
        updatedAt: serverTimestamp(),
        version: room.version + 1,
      });

      return ok({
        ...room,
        players,
        memberUids: toMemberUids(players),
        updatedAt: nowIso(),
        version: room.version + 1,
      });
    });
  } catch (error) {
    return describeRoomFailure(error, 'Bergabung ke ruangan');
  }
}

/**
 * Keluar dari ruangan.
 *
 * Saat host keluar pada ruangan berstatus `waiting`, host baru dipilih
 * dalam transaksi yang sama (host migration) berdasarkan waktu bergabung.
 */
export async function leaveRoom(roomId: string, uid: string): Promise<RoomResult<Room | null>> {
  const roomRef = doc(getDb(), ROOMS, roomId);
  try {
    return await runTransaction(getDb(), async (transaction) => {
      const snapshot = await transaction.get(roomRef);
      if (!snapshot.exists()) return err('room-not-found', 'Ruangan tidak ditemukan.');

      const room = toRoom(snapshot.id, snapshot.data());
      const remaining = room.players.filter((p) => p.uid !== uid && p.active);
      const leaver = room.players.find((p) => p.uid === uid);
      if (!leaver) return err('not-in-room', 'Anda tidak terdaftar di ruangan ini.');

      if (remaining.length === 0) {
        // Ruangan kosong: tutup dan hapus kode agar bisa dipakai ulang.
        transaction.delete(roomRef);
        transaction.delete(doc(getDb(), 'roomCodes', room.code));
        return ok(null);
      }

      let hostUid = room.hostUid;
      const players = remaining.map((p) => ({ ...p }));
      if (room.hostUid === uid && room.status === 'waiting') {
        const elected = electNewHost(
          players.map((p) => ({ uid: p.uid, joinedAt: p.joinedAt, active: p.active })),
        );
        hostUid = elected ?? players[0]!.uid;
        for (const player of players) {
          player.isHost = player.uid === hostUid;
        }
      }

      transaction.update(roomRef, {
        players,
        memberUids: toMemberUids(players),
        hostUid,
        updatedAt: serverTimestamp(),
        version: room.version + 1,
      });

      return ok({
        ...room,
        players,
        memberUids: toMemberUids(players),
        hostUid,
        updatedAt: nowIso(),
        version: room.version + 1,
      });
    });
  } catch (error) {
    return describeRoomFailure(error, 'Keluar dari ruangan');
  }
}

/** Menandai status siap/tidak siap seorang pemain di lobi. */
export async function setReady(
  roomId: string,
  uid: string,
  ready: boolean,
): Promise<RoomResult<Room>> {
  const roomRef = doc(getDb(), ROOMS, roomId);
  try {
    return await runTransaction(getDb(), async (transaction) => {
      const snapshot = await transaction.get(roomRef);
      if (!snapshot.exists()) return err('room-not-found', 'Ruangan tidak ditemukan.');

      const room = toRoom(snapshot.id, snapshot.data());
      if (room.status !== 'waiting') {
        return err('room-not-waiting', 'Ruangan sudah dimulai atau sudah selesai.');
      }

      const target = room.players.find((p) => p.uid === uid && p.active);
      if (!target) return err('not-in-room', 'Anda tidak terdaftar di ruangan ini.');

      const players = room.players.map((p) =>
        p.uid === uid ? { ...p, ready, lastSeenAt: nowIso() } : p,
      );

      transaction.update(roomRef, {
        players,
        updatedAt: serverTimestamp(),
        version: room.version + 1,
      });

      return ok({ ...room, players, updatedAt: nowIso(), version: room.version + 1 });
    });
  } catch (error) {
    return describeRoomFailure(error, 'Memperbarui status siap');
  }
}

/**
 * Apakah Cloud Functions tidak dapat dihubungi (belum ter-deploy / proyek belum
 * di paket Blaze). Pada kondisi itu klien beralih ke jalur lokal.
 */
function isFunctionsUnavailable(error: unknown): boolean {
  const code = (error as { code?: string }).code ?? '';
  const message = (error as Error)?.message ?? '';
  return (
    code === 'not-found' ||
    code === 'unavailable' ||
    code === 'functions/endpoint-not-found' ||
    /failed to fetch|networkerror|network request failed|err_failed|cors|load failed/i.test(message)
  );
}

/**
 * Memulai permainan.
 *
 * Mencoba Cloud Function `startRoom` lebih dulu (otoritatif, butuh paket Blaze).
 * Bila Cloud Functions tidak tersedia, memakai jalur lokal yang menjalankan
 * reducer yang sama dalam transaksi Firestore.
 */
export async function startRoom(roomId: string, actorUid: string): Promise<RoomResult<Room>> {
  try {
    const callable = httpsCallable<{ roomId: string }, { room: Room }>(getFns(), 'startRoom');
    const result = await callable({ roomId });
    return ok(result.data.room);
  } catch (error) {
    if (!isFunctionsUnavailable(error)) {
      return describeRoomFailure(error, 'Memulai permainan');
    }
    // Cloud Functions tidak tersedia — jalankan logika yang sama di klien.
    return startRoomLocally(roomId, actorUid);
  }
}

/** Mendengarkan perubahan dokumen ruangan secara real-time. */
export function subscribeToRoom(
  roomId: string,
  callback: (room: Room | null) => void,
  onError?: (error: Error) => void,
): () => void {
  return onSnapshot(
    doc(getDb(), ROOMS, roomId),
    (snapshot) => {
      callback(snapshot.exists() ? toRoom(snapshot.id, snapshot.data()) : null);
    },
    (error) => onError?.(error),
  );
}

/** Mencari ruangan berstatus `waiting` untuk sebuah game type. */
export async function listWaitingRooms(gameType: GameType, max = 12): Promise<Room[]> {
  const snapshot = await getDocs(
    query(
      collection(getDb(), ROOMS),
      where('status', '==', 'waiting'),
      where('gameType', '==', gameType),
      orderBy('createdAt', 'desc'),
      limit(max),
    ),
  );
  return snapshot.docs.map((d: QueryDocumentSnapshot<DocumentData>) => toRoom(d.id, d.data()));
}

/** Menyentuh `lastSeenAt` semua pemain aktif (presence ringan). */
/**
 * Menandai pemain ONLINE: mengaktifkan kembali `active` di roster dan
 * menyentuh `lastSeenAt`.
 *
 * Penting: ini pasangan dari `markPlayerOffline`. Tanpa jalur kembali ini,
 * pemain yang pernah ditandai offline (mis. oleh efek mount ganda React
 * StrictMode, atau saat menyambung ulang) tidak akan pernah muncul lagi di
 * daftar pemain.
 */
export async function touchPresence(roomId: string, uid: string): Promise<void> {
  const roomRef = doc(getDb(), ROOMS, roomId);
  await withRetry(() =>
    runTransaction(getDb(), async (transaction) => {
      const snapshot = await transaction.get(roomRef);
      if (!snapshot.exists()) return;
      const room = toRoom(snapshot.id, snapshot.data());

      const player = room.players.find((p) => p.uid === uid);
      // Kasus paling sering: pemain sudah aktif dan sudah anggota.
      // Lewati tulisan sepenuhnya supaya tidak memicu tabrakan transaksi
      // (heartbeat berjalan tiap 15 detik untuk setiap pemain).
      if (player?.active && room.memberUids.includes(uid)) return;

      const players = room.players.map((p) =>
        p.uid === uid ? { ...p, lastSeenAt: nowIso(), active: true } : p,
      );

      transaction.update(roomRef, {
        players,
        // Pulihkan keanggotaan bila sebelumnya sempat dikosongkan.
        ...(room.memberUids.includes(uid) ? {} : { memberUids: toMemberUids(players) }),
        updatedAt: serverTimestamp(),
        version: room.version + 1,
      });
    }),
  );
}

/**
 * Menandai pemain tidak aktif (dipanggil saat tab ditutup / koneksi putus).
 * Mengembalikan host baru bila host migration terjadi.
 */
export async function markPlayerOffline(
  roomId: string,
  uid: string,
): Promise<RoomResult<{ hostUid: string } | null>> {
  const roomRef = doc(getDb(), ROOMS, roomId);
  try {
    return await withRetry(() =>
      runTransaction(getDb(), async (transaction) => {
        const snapshot = await transaction.get(roomRef);
        if (!snapshot.exists()) return ok(null);

        const room = toRoom(snapshot.id, snapshot.data());
        const players = room.players.map((p) =>
          p.uid === uid ? { ...p, active: false, ready: false, lastSeenAt: nowIso() } : p,
        );

        let hostUid = room.hostUid;
        const host = players.find((p) => p.uid === hostUid);
        if (room.status === 'waiting' && (!host || !host.active)) {
          const elected = electNewHost(
            players.map((p) => ({ uid: p.uid, joinedAt: p.joinedAt, active: p.active })),
          );
          if (elected) {
            hostUid = elected;
            for (const player of players) player.isHost = player.uid === hostUid;
          }
        }

        transaction.update(roomRef, {
          players,
          memberUids: toMemberUids(players),
          hostUid,
          updatedAt: serverTimestamp(),
          version: room.version + 1,
        });

        return ok({ hostUid });
      }),
    );
  } catch (error) {
    return describeRoomFailure(error, 'Memperbarui presence');
  }
}

/** Membuat dokumen kehadiran terpisah (dipakai usePresence). */
export function presenceRef(roomId: string, uid: string) {
  return doc(getDb(), ROOMS, roomId, 'presence', uid);
}

export async function writePresence(
  roomId: string,
  uid: string,
  online: boolean,
): Promise<void> {
  await setDoc(presenceRef(roomId, uid), {
    uid,
    online,
    lastSeenAt: serverTimestamp(),
  });
}

export async function deletePresence(roomId: string, uid: string): Promise<void> {
  await deleteDoc(presenceRef(roomId, uid));
}

export function subscribePresence(
  roomId: string,
  callback: (entries: { uid: string; online: boolean }[]) => void,
): () => void {
  return onSnapshot(collection(getDb(), ROOMS, roomId, 'presence'), (snapshot) => {
    callback(
      snapshot.docs.map((d) => {
        const data = d.data();
        return { uid: data.uid as string, online: Boolean(data.online) };
      }),
    );
  });
}

/** Validasi jumlah pemain sebelum memulai — dipakai UI untuk menonaktifkan tombol. */
export function canStartRoom(room: Room): { ok: true } | { ok: false; message: string } {
  const active = room.players.filter((p) => p.active);
  const validation = validatePlayerCount(room.gameType, active.length);
  if (!validation.ok) return { ok: false, message: validation.message };

  const notReady = active.filter((p) => !p.ready);
  if (notReady.length > 0) {
    return {
      ok: false,
      message: `${notReady.length} pemain belum menyatakan siap.`,
    };
  }
  return { ok: true };
}

export { GAME_RULES };
