import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  httpsCallable: vi.fn(),
  getFns: vi.fn(() => ({ name: 'mock-fns' })),
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: mocks.httpsCallable,
}));

vi.mock('@/lib/firebase', () => ({
  getFns: mocks.getFns,
}));

import {
  callWithFallback,
  isFunctionsUnavailable,
  markCloudFunctionsUnavailable,
  resetCloudFunctionsState,
  shouldAttemptCloudFunctions,
} from './cloudFunctions';

beforeEach(() => {
  vi.unstubAllEnvs();
  // Pastikan kita menguji perilaku BAWAAN, bukan yang dipengaruhi .env lokal.
  vi.stubEnv('VITE_USE_CLOUD_FUNCTIONS', '');
  vi.stubEnv('VITE_USE_EMULATORS', '');
  vi.clearAllMocks();
  resetCloudFunctionsState();
});

describe('isFunctionsUnavailable', () => {
  it('mengenali functions/internal dengan pesan "internal" (error CORS / status 0 dari SDK)', () => {
    expect(isFunctionsUnavailable({ code: 'functions/internal', message: 'internal' })).toBe(true);
    expect(isFunctionsUnavailable({ code: 'internal', message: 'Firebase: internal' })).toBe(true);
  });

  it('mengenali error endpoint tidak tersedia / jaringan / CORS', () => {
    expect(isFunctionsUnavailable({ code: 'functions/not-found', message: 'not-found' })).toBe(
      true,
    );
    expect(isFunctionsUnavailable({ code: 'functions/unavailable', message: 'unavailable' })).toBe(
      true,
    );
    expect(
      isFunctionsUnavailable({ code: 'functions/unimplemented', message: 'unimplemented' }),
    ).toBe(true);
    expect(
      isFunctionsUnavailable({ code: 'functions/deadline-exceeded', message: 'deadline-exceeded' }),
    ).toBe(true);
    expect(isFunctionsUnavailable({ code: 'functions/endpoint-not-found', message: '' })).toBe(
      true,
    );
    expect(isFunctionsUnavailable(new TypeError('Failed to fetch'))).toBe(true);
    expect(
      isFunctionsUnavailable(new Error('Response is not valid JSON object.')),
    ).toBe(true);
  });

  it('TIDAK salah menganggap error domain dari server sebagai layanan mati', () => {
    expect(
      isFunctionsUnavailable({
        code: 'functions/permission-denied',
        message: 'Hanya host yang dapat memulai permainan.',
      }),
    ).toBe(false);
    expect(
      isFunctionsUnavailable({
        code: 'functions/failed-precondition',
        message: 'Semua pemain harus menyatakan siap terlebih dahulu.',
      }),
    ).toBe(false);
    expect(
      isFunctionsUnavailable({
        code: 'functions/not-found',
        message: 'Ruangan tidak ditemukan.',
      }),
    ).toBe(false);
    expect(
      isFunctionsUnavailable({
        code: 'functions/internal',
        message: 'Gagal membuat ruangan.',
      }),
    ).toBe(false);
  });
});

describe('shouldAttemptCloudFunctions', () => {
  it('false secara bawaan agar tidak memicu request CORS pada paket Spark', () => {
    expect(shouldAttemptCloudFunctions()).toBe(false);
  });

  it('true bila VITE_USE_CLOUD_FUNCTIONS=true atau VITE_USE_EMULATORS=true', () => {
    vi.stubEnv('VITE_USE_CLOUD_FUNCTIONS', 'true');
    expect(shouldAttemptCloudFunctions()).toBe(true);

    vi.unstubAllEnvs();
    vi.stubEnv('VITE_USE_EMULATORS', 'true');
    expect(shouldAttemptCloudFunctions()).toBe(true);
  });

  it('tetap false setelah markCloudFunctionsUnavailable() dipanggil pada sesi ini', () => {
    vi.stubEnv('VITE_USE_CLOUD_FUNCTIONS', 'true');
    expect(shouldAttemptCloudFunctions()).toBe(true);
    markCloudFunctionsUnavailable();
    expect(shouldAttemptCloudFunctions()).toBe(false);
  });
});

describe('callWithFallback', () => {
  it('langsung memakai fallback saat Cloud Functions tidak diaktifkan', async () => {
    const fallback = vi.fn(async () => 'local-ok');
    const onSuccess = vi.fn(() => 'remote-ok');
    const onError = vi.fn(() => 'err');

    const result = await callWithFallback({
      name: 'startRoom',
      payload: { roomId: 'r1' },
      onSuccess,
      fallback,
      onError,
    });

    expect(result).toBe('local-ok');
    expect(mocks.httpsCallable).not.toHaveBeenCalled();
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('memakai hasil Cloud Function saat diaktifkan dan berhasil', async () => {
    vi.stubEnv('VITE_USE_CLOUD_FUNCTIONS', 'true');
    const callable = vi.fn(async () => ({ data: { room: { id: 'r1' } } }));
    mocks.httpsCallable.mockReturnValue(callable);

    const fallback = vi.fn(async () => 'local-ok');
    const result = await callWithFallback<{ roomId: string }, { room: { id: string } }, string>({
      name: 'startRoom',
      payload: { roomId: 'r1' },
      onSuccess: (data) => `remote-${data.room.id}`,
      fallback,
      onError: () => 'err',
    });

    expect(result).toBe('remote-r1');
    expect(mocks.httpsCallable).toHaveBeenCalledWith({ name: 'mock-fns' }, 'startRoom');
    expect(fallback).not.toHaveBeenCalled();
  });

  it('beralih ke fallback saat terkena error CORS (functions/internal) dan mengingatnya sepanjang sesi', async () => {
    vi.stubEnv('VITE_USE_CLOUD_FUNCTIONS', 'true');
    const callable = vi.fn(async () => {
      throw { code: 'functions/internal', message: 'internal' };
    });
    mocks.httpsCallable.mockReturnValue(callable);

    const fallback = vi.fn(async () => 'local-ok');
    const onError = vi.fn(() => 'err');

    const first = await callWithFallback({
      name: 'startRoom',
      payload: { roomId: 'r1' },
      onSuccess: () => 'remote-ok',
      fallback,
      onError,
    });
    const second = await callWithFallback({
      name: 'submitGameAction',
      payload: { roomId: 'r1' },
      onSuccess: () => 'remote-ok',
      fallback,
      onError,
    });

    expect(first).toBe('local-ok');
    expect(second).toBe('local-ok');
    expect(callable).toHaveBeenCalledTimes(1);
    expect(fallback).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();
  });

  it('meneruskan error bisnis dari Cloud Function ke onError tanpa fallback', async () => {
    vi.stubEnv('VITE_USE_CLOUD_FUNCTIONS', 'true');
    const serverError = {
      code: 'functions/permission-denied',
      message: 'Hanya host yang dapat memulai permainan.',
    };
    mocks.httpsCallable.mockReturnValue(
      vi.fn(async () => {
        throw serverError;
      }),
    );

    const fallback = vi.fn(async () => 'local-ok');
    const onError = vi.fn((err) => (err as { message: string }).message);

    const result = await callWithFallback({
      name: 'startRoom',
      payload: { roomId: 'r1' },
      onSuccess: () => 'remote-ok',
      fallback,
      onError,
    });

    expect(result).toBe('Hanya host yang dapat memulai permainan.');
    expect(fallback).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(serverError);
  });
});
