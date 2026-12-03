import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { electNewHost, requireString } from './validation';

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
  status: 'waiting' | 'playing' | 'finished' | 'cancelled';
  hostUid: string;
  players: RoomPlayerRow[];
  /** Keanggotaan untuk dicek oleh security rules (rules tidak punya list.map). */
  memberUids: string[];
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

/**
 * Menandai pemain online/offline pada subcollection `presence`.
 *
 * Dipanggil client saat mount/unmount dan sebelum tab ditutup.
 */
export const setPresence = onCall(async (request) => {
  const uid = requireString(request.auth?.uid ?? request.data?.uid, 'uid');
  const roomId = requireString(request.data?.roomId, 'roomId');
  const online = Boolean(request.data?.online);

  await db
    .collection('rooms')
    .doc(roomId)
    .collection('presence')
    .doc(uid)
    .set({
      uid,
      online,
      lastSeenAt: FieldValue.serverTimestamp(),
    });

  return { ok: true, online };
});

/**
 * Host migration otomatis.
 *
 * Ketika dokumen presence pemain berubah menjadi `online: false`,
 * periksa apakah pemain tersebut adalah host pada ruangan `waiting`.
 * Jika ya, pilih host baru (aktif, bergabung paling awal) dalam satu transaksi.
 */
export const onPresenceLost = onDocumentWritten(
  'rooms/{roomId}/presence/{uid}',
  async (event) => {
    const after = event.data?.after;
    const before = event.data?.before;
    if (!after?.exists) return;

    const data = after.data();
    const online = Boolean(data?.online);
    const previousOnline = before?.exists ? Boolean(before.data()?.online) : true;

    // Hanya proses saat transisi online -> offline.
    if (online || previousOnline === online) return;

    const uid = event.params.uid!;
    const roomId = event.params.roomId!;

    try {
      await db.runTransaction(async (transaction) => {
        const roomRef = db.collection('rooms').doc(roomId);
        const snapshot = await transaction.get(roomRef);
        if (!snapshot.exists) return;

        const room = snapshot.data() as RoomRow;
        if (room.status !== 'waiting') return;

        const players = room.players.map((p) =>
          p.uid === uid ? { ...p, active: false, ready: false, lastSeenAt: nowIso() } : p,
        );

        const host = players.find((p) => p.uid === room.hostUid);
        if (host && host.active) return;

        const elected = electNewHost(
          players.map((p) => ({ uid: p.uid, joinedAt: p.joinedAt, active: p.active })),
        );
        if (!elected) return;

        for (const player of players) player.isHost = player.uid === elected;

        transaction.update(roomRef, {
          players,
          memberUids: memberUidsOf(players),
          hostUid: elected,
          updatedAt: FieldValue.serverTimestamp(),
          version: room.version + 1,
        });

        logger.info(`Host migration di ruangan ${roomId}: ${room.hostUid} -> ${elected}`);
      });
    } catch (error) {
      logger.error('Host migration gagal', error);
      throw new HttpsError('internal', 'Gagal memperbarui host ruangan.');
    }
  },
);
