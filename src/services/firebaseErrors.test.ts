import { describe, expect, it } from 'vitest';
import { describeFirebaseError, shouldFallbackToRedirect } from './firebaseErrors';

describe('error Firebase Auth — pesan yang bisa ditindaklanjuti', () => {
  it('unauthorized-domain menyebut langkah Authorized domains', () => {
    const result = describeFirebaseError(
      { code: 'auth/unauthorized-domain', message: 'Firebase: domain not allowed.' },
      'Login Google',
    );
    expect(result.message).toContain('Authorized domains');
    expect(result.message).toContain('workers.dev');
  });

  it('ADMIN_ONLY_OPERATION dijelaskan sebagai Anonymous yang belum aktif', () => {
    const result = describeFirebaseError(
      { code: 'ADMIN_ONLY_OPERATION', message: 'ADMIN_ONLY_OPERATION' },
      'Masuk sebagai Tamu',
    );
    expect(result.message).toMatch(/anonim/i);
    expect(result.message).toContain('Sign-in method');
  });

  it('auth/admin-restricted-operation juga dipetakan ke Anonymous', () => {
    const result = describeFirebaseError({
      code: 'auth/admin-restricted-operation',
      message: 'Firebase: Error (auth/admin-restricted-operation).',
    });
    expect(result.message).toMatch(/anonim/i);
  });

  it('operation-not-allowed menyebut pengaktifan provider', () => {
    const result = describeFirebaseError({ code: 'auth/operation-not-allowed' });
    expect(result.message).toContain('Sign-in method');
  });

  it('popup-blocked menyarankan izin pop-up dan alih halaman', () => {
    const result = describeFirebaseError({ code: 'auth/popup-blocked' });
    expect(result.message).toMatch(/pop-up/i);
  });

  it('gagalnya jaringan disebut sebagai masalah koneksi', () => {
    const result = describeFirebaseError({ code: 'auth/network-request-failed' });
    expect(result.message).toMatch(/koneksi/i);
  });

  it('kode auth selalu membawa konteks operasi', () => {
    const result = describeFirebaseError({ code: 'auth/popup-blocked' }, 'Login Google');
    expect(result.message.startsWith('Login Google gagal:')).toBe(true);
  });

  it('error yang bukan auth tetap diproses sebagai error umum', () => {
    const result = describeFirebaseError({ code: 'permission-denied', message: 'x' }, 'Membuat ruangan');
    expect(result.message).toContain('firestore:rules');
    expect(result.message).not.toContain('Sign-in method');
  });
});

describe('shouldFallbackToRedirect', () => {
  it('true untuk kegagalan pop-up', () => {
    expect(shouldFallbackToRedirect('auth/popup-blocked')).toBe(true);
    expect(shouldFallbackToRedirect('auth/popup-closed-by-user')).toBe(true);
    expect(shouldFallbackToRedirect('auth/cancelled-popup-request')).toBe(true);
  });

  it('false untuk kegagalan lain', () => {
    expect(shouldFallbackToRedirect('auth/unauthorized-domain')).toBe(false);
    expect(shouldFallbackToRedirect('auth/network-request-failed')).toBe(false);
    expect(shouldFallbackToRedirect('permission-denied')).toBe(false);
    expect(shouldFallbackToRedirect('')).toBe(false);
  });
});

describe('describeFirebaseError — error non-auth', () => {
  it('permission-denied menunjuk ke penerapan firestore.rules', () => {
    const result = describeFirebaseError(
      { code: 'permission-denied', message: 'Missing or insufficient permissions.' },
      'Membuat ruangan',
    );
    expect(result.code).toBe('permission-denied');
    expect(result.message).toContain('Membuat ruangan gagal');
    expect(result.message).toContain('firebase deploy --only firestore:rules');
  });

  it('unauthenticated meminta login ulang', () => {
    const result = describeFirebaseError({ code: 'unauthenticated', message: 'not signed in' });
    expect(result.code).toBe('unauthenticated');
    expect(result.message).toMatch(/masuk kembali/i);
  });

  it('auth token kadaluarsa dipetakan ke unauthenticated', () => {
    const result = describeFirebaseError({
      code: 'auth/user-token-expired',
      message: 'token expired',
    });
    expect(result.code).toBe('unauthenticated');
  });

  it('unavailable menunjukkan masalah koneksi', () => {
    const result = describeFirebaseError({ code: 'unavailable', message: 'network down' });
    expect(result.code).toBe('unavailable');
    expect(result.message).toMatch(/koneksi/i);
  });

  it('failed-precondition meneruskan detail pesan', () => {
    const result = describeFirebaseError({
      code: 'failed-precondition',
      message: 'Catur membutuhkan tepat 2 pemain.',
    });
    expect(result.message).toContain('Catur membutuhkan tepat 2 pemain');
  });

  it('not-found dipetakan ke room-not-found', () => {
    const result = describeFirebaseError({ code: 'not-found', message: 'no such doc' });
    expect(result.code).toBe('room-not-found');
  });

  it('resource-exhausted menyebut kuota', () => {
    const result = describeFirebaseError({ code: 'resource-exhausted', message: 'quota' });
    expect(result.message).toMatch(/kuota/i);
  });

  it('error tanpa code tetap menghasilkan pesan yang terbaca', () => {
    const result = describeFirebaseError(new Error('sesuatu yang spesifik'));
    expect(result.message).toContain('sesuatu yang spesifik');
  });

  it('error null/undefined tidak melempar', () => {
    expect(describeFirebaseError(null).message).toBeTruthy();
    expect(describeFirebaseError(undefined).message).toBeTruthy();
  });

  it('menanggalkan prefix "Firebase:" dari detail', () => {
    const result = describeFirebaseError({
      code: 'failed-precondition',
      message: 'Firebase: pesan penting.',
    });
    expect(result.message).not.toContain('Firebase:');
    expect(result.message).toContain('pesan penting');
  });

  it('memotong detail yang sangat panjang', () => {
    const result = describeFirebaseError({
      code: 'unknown-x',
      message: 'x'.repeat(500),
    });
    expect(result.message.length).toBeLessThan(260);
  });

  it('menormalisasi prefix functions/ pada error callable', () => {
    const result = describeFirebaseError(
      { code: 'functions/permission-denied', message: 'Hanya host.' },
      'Memulai permainan',
    );
    expect(result.code).toBe('permission-denied');
    expect(result.message).toContain('Memulai permainan gagal');
  });
});
