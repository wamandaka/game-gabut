import { useCallback, useEffect, useRef, useState } from 'react';
import type { BaseGameState } from '@/types/game';
import {
  submitGameAction,
  subscribeToGameState,
  type SubmitActionInput,
} from '@/services/gameStateService';
import {
  isDuplicateAction,
  pruneActionLog,
  recordAction,
  type PendingAction,
  type SyncWarning,
} from '@/services/stateSync';

export interface UseGameStateResult<T extends BaseGameState> {
  state: T | null;
  loading: boolean;
  error: string | null;
  warnings: SyncWarning[];
  /** True bila state belum diperbarui terlalu lama. */
  stale: boolean;
  sendAction: (action: Record<string, unknown>) => Promise<void>;
  clearError: () => void;
}

/**
 * Hook sinkronisasi state permainan real-time berbasis `onSnapshot`.
 *
 * - Perubahan dari klien lain muncul melalui listener Firestore.
 * - Reconnect tidak menghasilkan aksi ganda: setiap aksi membawa
 *   `clientId` + `seq` dan diduplikasi dulu terhadap log lokal.
 * - State versi lebih rendah dari versi lokal diabaikan dan dicatat
 *   sebagai warning (lihat `stateSync.shouldAcceptState`).
 */
export function useGameState<T extends BaseGameState>(
  roomId: string | null,
  gameType: T['gameType'],
  uid: string | null,
): UseGameStateResult<T> {
  const [state, setState] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<SyncWarning[]>([]);
  const [stale, setStale] = useState(false);

  const actionLogRef = useRef<PendingAction[]>([]);
  const seqRef = useRef(0);
  const clientIdRef = useRef(`c-${Math.random().toString(36).slice(2, 10)}`);

  useEffect(() => {
    if (!roomId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = subscribeToGameState<T>(
      roomId,
      (next) => {
        setState(next);
        setLoading(false);
      },
      {
        ...(uid ? { viewerUid: uid } : {}),
        onWarning: (warning) => {
          setWarnings((prev) => [...prev.slice(-19), warning]);
          console.warn('[state-sync]', warning.message);
        },
        onError: (err) => {
          setError(err.message);
          setLoading(false);
        },
      },
    );

    return () => {
      unsubscribe();
    };
  }, [roomId, uid]);

  // Deteksi state basi untuk indikator UI.
  useEffect(() => {
    if (!state) return;
    const timer = window.setInterval(() => {
      const age = Date.now() - Date.parse(state.updatedAt);
      setStale(!Number.isFinite(age) || age > 30_000);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [state]);

  const sendAction = useCallback(
    async (action: Record<string, unknown>) => {
      if (!roomId || !uid) {
        setError('Anda belum terhubung ke ruangan.');
        return;
      }

      actionLogRef.current = pruneActionLog(actionLogRef.current, Date.now());
      const pending: PendingAction = {
        clientId: clientIdRef.current,
        seq: ++seqRef.current,
        submittedAt: Date.now(),
      };

      if (isDuplicateAction(actionLogRef.current, pending)) {
        return;
      }
      actionLogRef.current = recordAction(actionLogRef.current, pending);

      const payload: SubmitActionInput = {
        roomId,
        gameType,
        uid,
        action,
        clientId: pending.clientId,
        seq: pending.seq,
      };

      const result = await submitGameAction(payload);
      if (!result.ok) {
        setError(result.message ?? 'Aksi gagal diproses.');
      }
    },
    [roomId, uid, gameType],
  );

  const clearError = useCallback(() => setError(null), []);

  return { state, loading, error, warnings, stale, sendAction, clearError };
}
