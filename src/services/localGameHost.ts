import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { getDb } from '@/lib/firebase';
import {
  applyGameAction,
  createInitialState,
  normalizeAction,
  redactState,
  type AnyGameState,
} from '@/services/gameLifecycle';
import { allPlayersReady, validatePlayerCount } from '@/services/roomRules';
import type { GameType } from '@/types/game';
import type { Room, RoomPlayer, RoomResult } from '@/types/room';

/**
 * Jalur fallback saat Cloud Functions tidak tersedia.
 *
 * Cloud Functions v2 membutuhkan paket berbayar (Blaze). Bila belum diaktifkan,
 * `startRoom` dan `submitGameAction` akan mengembalikan 404 dan seluruh permainan
 * tidak bisa dimulai. Modul ini menjalankan logika yang SAMA memakai transaksi
 * Firestore dari sisi klien, sehingga aplikasi tetap bisa dipakai.
 *
 * Keamanan: rules hanya mengizinkan tulisan oleh anggota ruangan dengan `version`
 * yang naik tepat satu dan `updatedBy` == pelaku. Itu menolak state lama dan
 * pemalsuan identitas, tetapi TIDAK mencegah pemain yang berniat curang menulis
 * state apa pun. Untuk permainan yang butuh anti-cheat, aktifkan Blaze dan pakai
 * jalur Cloud Functions — klien otomatis memilihnya bila tersedia.
 */

const ROOMS = 'rooms';
const STATE_DOC = 'current';

function nowIso(): string {
  return new Date().toISOString();
}

function ok<T>(data: T): RoomResult<T> {
  return { ok: true, data };
}

function fail<T>(message: string): RoomResult<T> {
  return { ok: false, error: { code: 'permission-denied', message } };
}

function toRoomRow(data: Record<string, unknown>): {
  code: string;
  gameType: GameType;
  status: string;
  hostUid: string;
  minPlayers: number;
  maxPlayers: number;
  players: RoomPlayer[];
  memberUids: string[];
  version: number;
} {
  return {
    code: data.code as string,
    gameType: data.gameType as GameType,
    status: data.status as string,
    hostUid: data.hostUid as string,
    minPlayers: (data.minPlayers as number) ?? 1,
    maxPlayers: (data.maxPlayers as number) ?? 4,
    players: (data.players as RoomPlayer[]) ?? [],
    memberUids: (data.memberUids as string[]) ?? [],
    version: (data.version as number) ?? 1,
  };
}

/**
 * Memulai permainan dari sisi klien: membuat state awal lalu mengubah status
 * ruangan menjadi `playing`. Membatalkan semuanya bila ada yang gagal.
 */
export async function startRoomLocally(
  roomId: string,
  actorUid: string,
): Promise<RoomResult<Room>> {
  const db = getDb();
  const roomRef = doc(db, ROOMS, roomId);
  const stateRef = doc(db, ROOMS, roomId, 'state', STATE_DOC);

  try {
    const started = await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(roomRef);
      if (!snapshot.exists()) {
        return { ok: false as const, message: 'Ruangan tidak ditemukan.' };
      }

      const room = toRoomRow(snapshot.data() as Record<string, unknown>);

      if (room.status !== 'waiting') {
        return { ok: false as const, message: 'Ruangan sudah dimulai atau sudah selesai.' };
      }
      if (room.hostUid !== actorUid) {
        return { ok: false as const, message: 'Hanya host yang dapat memulai permainan.' };
      }

      const players = room.players.filter((p) => p.active);
      const validation = validatePlayerCount(room.gameType, players.length);
      if (!validation.ok) {
        return { ok: false as const, message: validation.message };
      }

      if (!allPlayersReady(players.map((p) => ({ active: p.active, ready: p.ready })))) {
        return { ok: false as const, message: 'Semua pemain harus menyatakan siap terlebih dahulu.' };
      }

      const stateSnapshot = await transaction.get(stateRef);
      if (stateSnapshot.exists()) {
        return { ok: false as const, message: 'State permainan sudah dibuat sebelumnya.' };
      }

      const initial = createInitialState({
        gameType: room.gameType,
        players: players.map((p) => ({ uid: p.uid, displayName: p.displayName, seat: p.seat })),
        now: nowIso(),
        actorUid,
      });

      transaction.set(stateRef, JSON.parse(JSON.stringify(initial)));
      transaction.update(roomRef, {
        status: 'playing',
        stateId: STATE_DOC,
        updatedAt: serverTimestamp(),
        version: room.version + 1,
      });

      return { ok: true as const };
    });

    if (!started.ok) return fail<Room>(started.message);

    const after = await getDoc(roomRef);
    if (!after.exists()) return fail<Room>('Ruangan tidak ditemukan setelah dimulai.');
    const data = after.data() as unknown as Room;
    return ok<Room>({ ...data, id: after.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memulai permainan.';
    return fail<Room>(`Memulai permainan gagal: ${message}`);
  }
}

export interface LocalSubmitInput {
  roomId: string;
  uid: string;
  action: Record<string, unknown>;
  clientId: string;
  seq: number;
}

export interface LocalSubmitResult {
  ok: boolean;
  message?: string;
  state?: AnyGameState;
}

/**
 * Menerapkan aksi permainan dari sisi klien dalam satu transaksi.
 * Aksi duplikat (clientId:seq yang sama) diabaikan secara idempoten.
 */
export async function submitGameActionLocally(
  input: LocalSubmitInput,
): Promise<LocalSubmitResult> {
  const db = getDb();
  const roomRef = doc(db, ROOMS, input.roomId);
  const stateRef = doc(db, ROOMS, input.roomId, 'state', STATE_DOC);
  const logRef = doc(db, ROOMS, input.roomId, 'actions', `${input.clientId}:${input.seq}`);

  try {
    return await runTransaction(db, async (transaction) => {
      const [roomSnapshot, stateSnapshot, logSnapshot] = await Promise.all([
        transaction.get(roomRef),
        transaction.get(stateRef),
        transaction.get(logRef),
      ]);

      if (!roomSnapshot.exists()) return { ok: false, message: 'Ruangan tidak ditemukan.' };
      if (logSnapshot.exists()) {
        const current = stateSnapshot.data() as unknown as AnyGameState | undefined;
        return { ok: true, ...(current ? { state: current } : {}), message: 'Aksi sudah pernah diproses.' };
      }

      const room = toRoomRow(roomSnapshot.data() as Record<string, unknown>);
      if (room.status !== 'playing') {
        return { ok: false, message: 'Permainan belum berlangsung.' };
      }
      if (!stateSnapshot.exists()) {
        return { ok: false, message: 'State permainan belum tersedia.' };
      }
      if (!room.players.some((p) => p.uid === input.uid && p.active)) {
        return { ok: false, message: 'Anda tidak terdaftar di ruangan ini.' };
      }

      const state = stateSnapshot.data() as unknown as AnyGameState;
      const action = normalizeAction({ ...input.action, uid: input.uid });
      const applied = applyGameAction(state, action, { now: nowIso() });
      if (!applied.ok) return { ok: false, message: applied.message };

      transaction.set(stateRef, JSON.parse(JSON.stringify(applied.state)));
      transaction.set(logRef, {
        clientId: input.clientId,
        seq: input.seq,
        uid: input.uid,
        actionType: action.type,
        processedAt: serverTimestamp(),
      });

      if (applied.state.status === 'finished') {
        transaction.update(roomRef, {
          status: 'finished',
          updatedAt: serverTimestamp(),
          version: room.version + 1,
        });
      }

      return { ok: true, state: applied.state };
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Aksi gagal diproses.';
    return { ok: false, message };
  }
}

/** State yang sudah diredaksi untuk dikirim ke seorang klien. */
export function redactForViewer(state: AnyGameState, viewerUid: string): AnyGameState {
  return redactState(state, viewerUid);
}
