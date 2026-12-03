import { useCallback, useEffect, useState } from 'react';
import {
  deletePresence,
  markPlayerOffline,
  subscribePresence,
  touchPresence,
  writePresence,
} from '@/services/roomService';

export interface PresenceEntry {
  uid: string;
  online: boolean;
}

export interface UsePresenceResult {
  onlineUids: string[];
  offlineUids: string[];
}

/**
 * Berapa lama penandaan offline DITUNDA setelah komponen dilepas.
 *
 * React StrictMode di mode dev memicu mount -> cleanup -> mount, dan pemain
 * bisa benar-benar berpindah halaman lalu kembali. Tanpa penundaan ini,
 * cleanup pertama langsung menandai `active: false` sehingga pemain hilang dari
 * daftar lobi dan tidak pernah kembali.
 */
const OFFLINE_DELAY_MS = 2_500;

/**
 * Penandaan offline tertunda, disimpan per `roomId:uid`.
 *
 * Sengaja di tingkat modul — bukan `useRef` — karena pemanggilan pembatal
 * harus bisa dilakukan oleh INSTANCE komponen yang berbeda (kasus pemain
 * berpindah halaman lalu kembali).
 */
const pendingOffline = new Map<string, number>();

function keyOf(roomId: string, uid: string): string {
  return `${roomId}:${uid}`;
}

function cancelPendingOffline(roomId: string, uid: string): void {
  const key = keyOf(roomId, uid);
  const timer = pendingOffline.get(key);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    pendingOffline.delete(key);
  }
}

function scheduleOffline(roomId: string, uid: string, run: () => void): void {
  cancelPendingOffline(roomId, uid);
  const key = keyOf(roomId, uid);
  pendingOffline.set(
    key,
    window.setTimeout(() => {
      pendingOffline.delete(key);
      run();
    }, OFFLINE_DELAY_MS),
  );
}

/** Untuk unit test: membatalkan semua penandaan offline yang tertunda. */
export function __resetPresenceScheduler(): void {
  for (const timer of pendingOffline.values()) window.clearTimeout(timer);
  pendingOffline.clear();
}

/**
 * Menangani status online/offline pemain di dalam ruangan.
 *
 * - Saat mount: `touchPresence` mengaktifkan kembali pemain di roster
 *   (jalur balik dari `markPlayerOffline`).
 * - Saat unmount: penandaan offline DITUNDA `OFFLINE_DELAY_MS` dan dibatalkan
 *   bila ada instance lain yang kembali lebih dulu.
 * - `beforeunload`/`pagehide`: tandai offline seketika (tab memang ditutup).
 */
export function usePresence(roomId: string | null, uid: string | null): UsePresenceResult {
  const [entries, setEntries] = useState<PresenceEntry[]>([]);
  const setEntriesStable = useCallback((next: PresenceEntry[]) => setEntries(next), []);

  useEffect(() => {
    if (!roomId || !uid) return;

    // Batalkan penandaan offline yang masih tertunda (dari instance mana pun).
    cancelPendingOffline(roomId, uid);

    const beat = () => {
      void touchPresence(roomId, uid).catch(() => undefined);
      void writePresence(roomId, uid, true).catch(() => undefined);
    };

    beat();

    const goOfflineNow = () => {
      cancelPendingOffline(roomId, uid);
      void markPlayerOffline(roomId, uid).catch(() => undefined);
      void deletePresence(roomId, uid).catch(() => undefined);
    };

    const handleUnload = () => goOfflineNow();
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    const interval = window.setInterval(beat, 15_000);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      scheduleOffline(roomId, uid, goOfflineNow);
    };
  }, [roomId, uid]);

  useEffect(() => {
    if (!roomId) {
      setEntriesStable([]);
      return;
    }
    return subscribePresence(roomId, setEntriesStable);
  }, [roomId, setEntriesStable]);

  return {
    onlineUids: entries.filter((e) => e.online).map((e) => e.uid),
    offlineUids: entries.filter((e) => !e.online).map((e) => e.uid),
  };
}
