import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deletePresence,
  markPlayerOffline,
  subscribePresence,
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
 * Menangani status online/offline pemain di dalam ruangan.
 *
 * - Menulis dokumen presence saat mount dan menghapusnya saat unmount.
 * - Menangani `beforeunload`/`pagehide` agar pemain yang menutup tab
 *   langsung ditandai offline, sehingga host migration dapat berjalan.
 * - Saat host keluar pada ruangan `waiting`, host baru dipilih otomatis
 *   oleh `markPlayerOffline` dalam satu transaksi.
 */
export function usePresence(roomId: string | null, uid: string | null): UsePresenceResult {
  const [entries, setEntries] = useState<PresenceEntry[]>([]);
  const setEntriesStable = useCallback((next: PresenceEntry[]) => setEntries(next), []);
  const disposedRef = useRef(false);

  useEffect(() => {
    if (!roomId || !uid) return;

    disposedRef.current = false;

    void writePresence(roomId, uid, true).catch(() => undefined);

    const handleUnload = () => {
      // Fire-and-forget: browser menutup koneksi sesudahnya.
      void markPlayerOffline(roomId, uid).catch(() => undefined);
      void deletePresence(roomId, uid).catch(() => undefined);
    };

    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    const interval = window.setInterval(() => {
      if (!disposedRef.current) {
        void writePresence(roomId, uid, true).catch(() => undefined);
      }
    }, 15_000);

    return () => {
      disposedRef.current = true;
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      void markPlayerOffline(roomId, uid).catch(() => undefined);
      void deletePresence(roomId, uid).catch(() => undefined);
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
