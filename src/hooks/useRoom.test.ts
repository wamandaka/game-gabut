// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Room } from '@/types/room';

/**
 * Regresi untuk bug: lobi berputar selamanya setelah reload / membuka tautan
 * langsung.
 *
 * Penyebabnya `useRoom` hanya berlangganan bila `room.id` sudah terisi — padahal
 * `room` dimulai dari `null`. Jadi state ruangan tidak pernah bisa dipulihkan
 * dari ID di URL. Kini ID rute menjadi sumber kebenaran untuk berlangganan.
 */

const mocks = vi.hoisted(() => ({
  subscribeToRoom: vi.fn(),
  createRoom: vi.fn(),
  joinRoomByCode: vi.fn(),
  leaveRoom: vi.fn(),
  setReady: vi.fn(),
  startRoom: vi.fn(),
  canStartRoom: vi.fn(() => ({ ok: false, message: 'belum siap' })),
}));

vi.mock('@/services/roomService', () => mocks);

const ROOM: Room = {
  id: 'room-1',
  code: 'ABC234',
  gameType: 'snakes',
  status: 'waiting',
  hostUid: 'u1',
  maxPlayers: 4,
  minPlayers: 2,
  players: [
    {
      uid: 'u1',
      displayName: 'Sari',
      isHost: true,
      ready: false,
      active: true,
      seat: 0,
      joinedAt: '2026-01-01T00:00:00.000Z',
      lastSeenAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  memberUids: ['u1'],
  stateId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  version: 1,
};

let emit: ((room: Room | null) => void) | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  emit = null;
  mocks.subscribeToRoom.mockImplementation((_id: string, cb: (r: Room | null) => void) => {
    emit = cb;
    return () => {
      emit = null;
    };
  });
});

async function load() {
  return await import('./useRoom');
}

describe('useRoom — pemulihan state dari URL', () => {
  it('berlangganan memakai roomId dari rute', async () => {
    const { useRoom } = await load();
    renderHook(() => useRoom('u1', 'Sari', 'room-1'));

    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalled());
    expect(mocks.subscribeToRoom.mock.calls[0]![0]).toBe('room-1');
  });

  it('mengisi room ketika snapshot datang dari listener', async () => {
    const { useRoom } = await load();
    const { result } = renderHook(() => useRoom('u1', 'Sari', 'room-1'));

    await waitFor(() => expect(emit).toBeTruthy());
    act(() => emit!(ROOM));

    await waitFor(() => expect(result.current.room).not.toBeNull());
    expect(result.current.room?.code).toBe('ABC234');
    expect(result.current.isHost).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(result.current.notFound).toBe(false);
  });

  it('menandai notFound bila ruangan tidak ada, bukan berputar selamanya', async () => {
    const { useRoom } = await load();
    const { result } = renderHook(() => useRoom('u1', 'Sari', 'room-hilang'));

    await waitFor(() => expect(emit).toBeTruthy());
    act(() => emit!(null));

    await waitFor(() => expect(result.current.notFound).toBe(true));
    expect(result.current.room).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toContain('tidak ditemukan');
  });

  it('berlangganan ulang saat roomId berubah antar rute', async () => {
    const { useRoom } = await load();
    const { rerender } = renderHook(({ id }: { id: string }) => useRoom('u1', 'Sari', id), {
      initialProps: { id: 'room-1' },
    });

    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalledTimes(1));

    rerender({ id: 'room-2' });
    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalledTimes(2));
    expect(mocks.subscribeToRoom.mock.calls[1]![0]).toBe('room-2');
  });

  it('berhenti berlangganan saat komponen dilepas', async () => {
    const { useRoom } = await load();
    const { unmount } = renderHook(() => useRoom('u1', 'Sari', 'room-1'));
    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalled());

    const unsubscribe = mocks.subscribeToRoom.mock.results[0]!.value as () => void;
    unmount();
    expect(emit).toBeNull();
    expect(typeof unsubscribe).toBe('function');
  });

  it('error listener tidak membuat UI berputar tanpa keterangan', async () => {
    let emitError: ((err: Error) => void) | null = null;
    mocks.subscribeToRoom.mockImplementation(
      (_id: string, _cb: unknown, onErr: (e: Error) => void) => {
        emitError = onErr;
        return () => {
          emitError = null;
        };
      },
    );

    const { useRoom } = await load();
    const { result } = renderHook(() => useRoom('u1', 'Sari', 'room-1'));

    await waitFor(() => expect(emitError).toBeTruthy());
    act(() => emitError!(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })));

    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.loading).toBe(false);
    // Pesan sudah diterjemahkan, bukan mentah dari SDK.
    expect(result.current.error).toContain('izin ditolak');
  });

  it('tanpa roomId dari rute dan tanpa aksi: tidak berlangganan, tidak dianggap notFound', async () => {
    const { useRoom } = await load();
    const { result } = renderHook(() => useRoom('u1', 'Sari', null));

    expect(mocks.subscribeToRoom).not.toHaveBeenCalled();
    expect(result.current.room).toBeNull();
    expect(result.current.notFound).toBe(false);
    expect(result.current.loading).toBe(false);
  });

  it('createRoom memindahkan target langganan ke ruangan yang baru dibuat', async () => {
    mocks.createRoom.mockResolvedValue({ ok: true, data: ROOM });

    const { useRoom } = await load();
    const { result } = renderHook(() => useRoom('u1', 'Sari', null));

    expect(mocks.subscribeToRoom).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.createRoom('snakes');
    });

    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalled());
    expect(mocks.subscribeToRoom.mock.calls[0]![0]).toBe('room-1');
    expect(result.current.room?.id).toBe('room-1');
  });

  it('joinRoom juga memicu langganan ke ruangan tujuan', async () => {
    mocks.joinRoomByCode.mockResolvedValue({ ok: true, data: { ...ROOM, id: 'room-9' } });

    const { useRoom } = await load();
    const { result } = renderHook(() => useRoom('u1', 'Sari', null));

    await act(async () => {
      await result.current.joinRoom('ABC234');
    });

    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalled());
    expect(mocks.subscribeToRoom.mock.calls[0]![0]).toBe('room-9');
  });

  it('setelah leaveRoom tidak menempel kembali ke ruangan yang sama', async () => {
    mocks.leaveRoom.mockResolvedValue({ ok: true, data: null });

    const { useRoom } = await load();
    const { result } = renderHook(({ id }: { id: string }) => useRoom('u1', 'Sari', id), {
      initialProps: { id: 'room-1' },
    });

    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalledTimes(1));
    act(() => emit!(ROOM));
    await waitFor(() => expect(result.current.room).not.toBeNull());

    await act(async () => {
      await result.current.leaveRoom();
    });

    expect(result.current.room).toBeNull();
    expect(result.current.notFound).toBe(false);
    expect(result.current.error).toBeNull();
    // Parameter rute masih 'room-1', tetapi jangan berlangganan ulang ke sana.
    expect(mocks.subscribeToRoom).toHaveBeenCalledTimes(1);
  });

  it('setelah leaveRoom, pindah ke ruangan LAIN tetap berlangganan', async () => {
    mocks.leaveRoom.mockResolvedValue({ ok: true, data: null });

    const { useRoom } = await load();
    const { result, rerender } = renderHook(({ id }: { id: string }) => useRoom('u1', 'Sari', id), {
      initialProps: { id: 'room-1' },
    });

    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalledTimes(1));
    act(() => emit!(ROOM));
    await waitFor(() => expect(result.current.room).not.toBeNull());

    await act(async () => {
      await result.current.leaveRoom();
    });

    rerender({ id: 'room-2' });
    await waitFor(() => expect(mocks.subscribeToRoom).toHaveBeenCalledTimes(2));
    expect(mocks.subscribeToRoom.mock.calls[1]![0]).toBe('room-2');
  });

  it('leaveRoom membersihkan room dan target langganan', async () => {
    mocks.leaveRoom.mockResolvedValue({ ok: true, data: null });

    const { useRoom } = await load();
    const { result } = renderHook(() => useRoom('u1', 'Sari', 'room-1'));

    await waitFor(() => expect(emit).toBeTruthy());
    act(() => emit!(ROOM));
    await waitFor(() => expect(result.current.room).not.toBeNull());

    await act(async () => {
      await result.current.leaveRoom();
    });

    expect(result.current.room).toBeNull();
    expect(result.current.notFound).toBe(false);
  });

  it('tanpa uid: createRoom menolak dengan pesan yang jelas', async () => {
    const { useRoom } = await load();
    const { result } = renderHook(() => useRoom(null, 'Sari', null));

    await act(async () => {
      const created = await result.current.createRoom('snakes');
      expect(created).toBeNull();
    });

    expect(result.current.error).toBe('Anda harus masuk terlebih dahulu.');
    expect(mocks.createRoom).not.toHaveBeenCalled();
  });
});
