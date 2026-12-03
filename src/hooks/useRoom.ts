import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { describeFirebaseError } from '@/services/firebaseErrors';

export interface UseRoomResult {
  room: Room | null;
  loading: boolean;
  error: string | null;
  /** True bila ruangan memang tidak ada (kode salah / sudah ditutup). */
  notFound: boolean;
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
 *
 * `roomIdFromRoute` adalah ID ruangan dari URL. Penting: state ruangan harus
 * bisa dipulihkan dari URL, bukan hanya dari hasil `createRoom`/`joinRoom`
 * pada sesi yang sama — jika tidak, me-reload halaman atau membuka tautan
 * langsung akan membuat lobi berputar selamanya.
 *
 * `displayName` bersifat opsional — bila kosong, nama bawaan dipakai agar
 * aksi ruangan tidak terblokir hanya karena profil Firestore belum termuat.
 */
export function useRoom(
  uid: string | null,
  displayName: string | null,
  roomIdFromRoute?: string | null,
): UseRoomResult {
  const [room, setRoom] = useState<Room | null>(null);
  const [targetRoomId, setTargetRoomId] = useState<string | null>(roomIdFromRoute ?? null);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Ruangan yang baru saja sengaja kita tinggalkan.
   *
   * Diperlukan karena setelah `leaveRoom`, parameter rute masih memuat ID yang
   * sama untuk sesaat — tanpa penanda ini, efek di bawah akan menempel kembali
   * ke ruangan yang sudah kita tinggalkan (bahkan sudah dihapus) dan menampilkan
   * "Ruangan tidak ditemukan".
   */
  const leftRoomIdRef = useRef<string | null>(null);

  /** Nama yang selalu tersedia untuk dikirim ke server. */
  const resolvedName = displayName?.trim() || 'Tamu';

  // Ikuti perubahan rute (mis. pindah antar ruangan).
  useEffect(() => {
    if (roomIdFromRoute && roomIdFromRoute !== targetRoomId) {
      if (leftRoomIdRef.current === roomIdFromRoute) {
        // Baru saja keluar dari ruangan ini — jangan tempel kembali.
        leftRoomIdRef.current = null;
        return;
      }
      // Ruangan lain: lupakan penanda "baru saja keluar" agar navigasi
      // balik ke ruangan sebelumnya tetap bekerja di kemudian hari.
      leftRoomIdRef.current = null;
      setTargetRoomId(roomIdFromRoute);
      setNotFound(false);
    }
  }, [roomIdFromRoute, targetRoomId]);

  // Berlangganan ke ruangan: dari URL ATAU dari hasil aksi buat/gabung.
  useEffect(() => {
    if (!targetRoomId) return;

    setLoading(true);
    setNotFound(false);

    return subscribeToRoom(
      targetRoomId,
      (next) => {
        setRoom(next);
        setLoading(false);
        if (!next) {
          setNotFound(true);
          setError('Ruangan tidak ditemukan atau sudah ditutup.');
        }
      },
      (err) => {
        // Listener gagal (mis. sesi berakhir, izin ditolak) — jangan biarkan
        // UI berputar tanpa keterangan.
        const described = describeFirebaseError(err, 'Memuat ruangan');
        setError(described.message);
        setLoading(false);
      },
    );
  }, [targetRoomId]);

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
        if (created) {
          setRoom(created);
          setTargetRoomId(created.id);
        }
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
        if (joined) {
          setRoom(joined);
          setTargetRoomId(joined.id);
        }
        return joined;
      } finally {
        setLoading(false);
      }
    },
    [uid, resolvedName, unwrap],
  );

  const leaveRoomAction = useCallback(async () => {
    if (!targetRoomId || !uid) return;
    setLoading(true);
    try {
      await leaveRoom(targetRoomId, uid);
      leftRoomIdRef.current = targetRoomId;
      setRoom(null);
      setTargetRoomId(null);
      setNotFound(false);
      setError(null);
    } finally {
      setLoading(false);
    }
  }, [targetRoomId, uid]);

  const setReadyAction = useCallback(
    async (ready: boolean) => {
      if (!targetRoomId || !uid) return;
      const result = await setReadyService(targetRoomId, uid, ready);
      const next = unwrap(result, 'Gagal memperbarui status siap.');
      if (next) setRoom(next);
    },
    [targetRoomId, uid, unwrap],
  );

  const startGameAction = useCallback(async () => {
    if (!targetRoomId || !uid) return;
    setLoading(true);
    try {
      const result = await startRoomService(targetRoomId, uid);
      const next = unwrap(result, 'Gagal memulai permainan.');
      if (next) setRoom(next);
    } finally {
      setLoading(false);
    }
  }, [targetRoomId, uid, unwrap]);

  const clearError = useCallback(() => setError(null), []);

  const isHost = useMemo(() => Boolean(room && uid && room.hostUid === uid), [room, uid]);
  const canStart = useMemo(
    () => (room ? canStartRoom(room) : ({ ok: false, message: 'Belum ada ruangan.' } as const)),
    [room],
  );

  return {
    room,
    loading,
    error,
    notFound,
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
