// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

/**
 * Regresi untuk bug: pemain hilang dari daftar pemain lobi ("PEMAIN (0)")
 * padahal dialah yang membuat ruangan.
 *
 * Penyebabnya `usePresence` menandai `active: false` pada cleanup efek, sementara
 * React StrictMode memicu mount -> cleanup -> mount. Pemain tidak pernah
 * diaktifkan kembali. Perbaikannya dua lapis: `touchPresence` mengaktifkan lagi
 * saat mount, dan penandaan offline DITUNDA agar mount ulang cepat tidak pernah
 * dianggap keluar.
 */

const mocks = vi.hoisted(() => ({
  touchPresence: vi.fn().mockResolvedValue(undefined),
  writePresence: vi.fn().mockResolvedValue(undefined),
  markPlayerOffline: vi.fn().mockResolvedValue(undefined),
  deletePresence: vi.fn().mockResolvedValue(undefined),
  subscribePresence: vi.fn(() => () => undefined),
}));

vi.mock('@/services/roomService', () => mocks);

beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  const mod = await import('./usePresence');
  mod.__resetPresenceScheduler();
});

afterEach(() => {
  vi.useRealTimers();
});

const OFFLINE_DELAY_MS = 2_500;

async function load() {
  return await import('./usePresence');
}

describe('usePresence — pasangan online/offline', () => {
  it('saat mount: mengaktifkan kembali pemain di roster', async () => {
    const { usePresence } = await load();
    renderHook(() => usePresence('room-1', 'u1'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(mocks.touchPresence).toHaveBeenCalledWith('room-1', 'u1');
    expect(mocks.writePresence).toHaveBeenCalledWith('room-1', 'u1', true);
    expect(mocks.markPlayerOffline).not.toHaveBeenCalled();
  });

  it('unmount TIDAK langsung menandai offline', async () => {
    const { usePresence } = await load();
    const { unmount } = renderHook(() => usePresence('room-1', 'u1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    unmount();

    expect(mocks.markPlayerOffline).not.toHaveBeenCalled();
    expect(mocks.deletePresence).not.toHaveBeenCalled();
  });

  it('setelah jeda, pemain ditandai offline', async () => {
    const { usePresence } = await load();
    const { unmount } = renderHook(() => usePresence('room-1', 'u1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFLINE_DELAY_MS);
    });

    expect(mocks.markPlayerOffline).toHaveBeenCalledWith('room-1', 'u1');
    expect(mocks.deletePresence).toHaveBeenCalledWith('room-1', 'u1');
  });

  it('mount ulang oleh INSTANCE berbeda tidak menandai offline (StrictMode / pindah halaman)', async () => {
    const { usePresence } = await load();

    const first = renderHook(() => usePresence('room-1', 'u1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // Cleanup lalu mount lagi — di StrictMode maupun saat pindah halaman lalu kembali.
    first.unmount();
    renderHook(() => usePresence('room-1', 'u1'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFLINE_DELAY_MS * 4);
    });

    expect(mocks.markPlayerOffline).not.toHaveBeenCalled();
    expect(mocks.deletePresence).not.toHaveBeenCalled();
    // Pemain diaktifkan kembali di roster oleh instance kedua.
    expect(mocks.touchPresence).toHaveBeenCalledTimes(2);
  });

  it('reconnect setelah putus sebentar tetap dianggap online', async () => {
    const { usePresence } = await load();

    const first = renderHook(() => usePresence('room-1', 'u1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    first.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    // Menyambung lagi sebelum jeda berakhir.
    renderHook(() => usePresence('room-1', 'u1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFLINE_DELAY_MS * 4);
    });

    expect(mocks.markPlayerOffline).not.toHaveBeenCalled();
    // Pemain diaktifkan kembali di roster.
    expect(mocks.touchPresence).toHaveBeenCalledTimes(2);
  });

  it('tanpa roomId/uid tidak memanggil apa pun', async () => {
    const { usePresence } = await load();
    renderHook(() => usePresence(null, null));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFLINE_DELAY_MS * 2);
    });

    expect(mocks.touchPresence).not.toHaveBeenCalled();
    expect(mocks.markPlayerOffline).not.toHaveBeenCalled();
  });

  it('heartbeat berkala menyentuh presence', async () => {
    const { usePresence } = await load();
    renderHook(() => usePresence('room-1', 'u1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(mocks.touchPresence).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });

    expect(mocks.touchPresence).toHaveBeenCalledTimes(2);
    expect(mocks.markPlayerOffline).not.toHaveBeenCalled();
  });
});
