import { describe, expect, it } from 'vitest';
import { describeFirebaseError } from './firebaseErrors';

describe('describeFirebaseError', () => {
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
});
