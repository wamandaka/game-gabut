import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Room, RoomResult } from '@/types/room';
import type { GameType } from '@/types/game';
import {
  canStartRoom,
  createRoom,
  joinRoomByCode,
  leaveRoom,
  setReady as setReadyService,
  startRoom as startRoomService,
  subscribeToRoom,
} from '@/services/roomService';
import { describeRoomError } from '@/services/roomRules';

export interface UseRoomResult {
  room: Room | null;
  loading: boolean;
  error: string | null;
  isHost: boolean;
  canStart: ReturnType<typeof canStartRoom>;
  createRoom: (gameType: GameType) => Promise<Room | null>;
  joinRoom: (code: string) => Promise<Room | null>;
  leaveRoom: () => Promise<void>;
  setReady: (ready: boolean) => Promise<void>;
  startGame: () => Promise<void>;
  clearError: () => void;
}

/**
 * State lobi ruangan: buat/gabung/keluar, status siap, dan tombol mulai.
 * Semua perubahan dari pemain lain datang via `subscribeToRoom`.
 *
 * `displayName` bersifat opsional — bila kosong, nama bawaan dipakai agar
 * pembuatan ruangan tidak terblokir hanya karena profil Firestore belum termuat.
 */
export function useRoom(uid: string | null, displayName: string | null): UseRoomResult {
  const [room, setRoom] = useState<Room | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Nama yang selalu tersedia untuk dikirim ke server. */
  const resolvedName = displayName?.trim() || 'Tamu';

  useEffect(() => {
    if (!room?.id) return;
    return subscribeToRoom(
      room.id,
      (next) => {
        setRoom(next);
        if (!next) setError('Ruangan sudah ditutup.');
      },
      (err) => setError(err.message),
    );
  }, [room?.id]);

  const unwrap = useCallback(<T,>(result: RoomResult<T>, fallback: string): T | null => {
    if (result.ok) {
      setError(null);
      return result.data;
    }
    const message = result.error.message || describeRoomError(result.error.code);
    setError(message || fallback);
    return null;
  }, []);

  const createRoomAction = useCallback(
    async (gameType: GameType) => {
      if (!uid) {
        setError('Anda harus masuk terlebih dahulu.');
        return null;
      }
      setLoading(true);
      try {
        const result = await createRoom({ gameType, hostUid: uid, hostDisplayName: resolvedName });
        const created = unwrap(result, 'Gagal membuat ruangan.');
        setRoom(created);
        return created;
      } finally {
        setLoading(false);
      }
    },
    [uid, resolvedName, unwrap],
  );

  const joinRoomAction = useCallback(
    async (code: string) => {
      if (!uid) {
        setError('Anda harus masuk terlebih dahulu.');
        return null;
      }
      setLoading(true);
      try {
        const result = await joinRoomByCode({ code, uid, displayName: resolvedName });
        const joined = unwrap(result, 'Gagal bergabung ke ruangan.');
        setRoom(joined);
        return joined;
      } finally {
        setLoading(false);
      }
    },
    [uid, resolvedName, unwrap],
  );

  const leaveRoomAction = useCallback(async () => {
    if (!room || !uid) return;
    setLoading(true);
    try {
      await leaveRoom(room.id, uid);
      setRoom(null);
    } finally {
      setLoading(false);
    }
  }, [room, uid]);

  const setReadyAction = useCallback(
    async (ready: boolean) => {
      if (!room || !uid) return;
      const result = await setReadyService(room.id, uid, ready);
      const next = unwrap(result, 'Gagal memperbarui status siap.');
      if (next) setRoom(next);
    },
    [room, uid, unwrap],
  );

  const startGameAction = useCallback(async () => {
    if (!room) return;
    setLoading(true);
    try {
      const result = await startRoomService(room.id);
      const next = unwrap(result, 'Gagal memulai permainan.');
      if (next) setRoom(next);
    } finally {
      setLoading(false);
    }
  }, [room, unwrap]);

  const clearError = useCallback(() => setError(null), []);

  const isHost = useMemo(() => Boolean(room && uid && room.hostUid === uid), [room, uid]);
  const canStart = useMemo(
    () =>
      room
        ? canStartRoom(room)
        : ({ ok: false, message: 'Belum ada ruangan.' } as const),
    [room],
  );

  return {
    room,
    loading,
    error,
    isHost,
    canStart,
    createRoom: createRoomAction,
    joinRoom: joinRoomAction,
    leaveRoom: leaveRoomAction,
    setReady: setReadyAction,
    startGame: startGameAction,
    clearError,
  };
}
