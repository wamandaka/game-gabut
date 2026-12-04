import { describe, expect, it } from 'vitest';
import { validateDisplayName } from './authService';

/**
 * Validasi nama tampilan untuk login tamu.
 * Nama dipakai di lobi dan meja permainan, jadi harus bersih dan berbatas.
 */
describe('validateDisplayName', () => {
  it('mengembalikan nama yang sudah dirapikan', () => {
    expect(validateDisplayName('  Budi  ')).toBe('Budi');
    expect(validateDisplayName('Sari Dewi')).toBe('Sari Dewi');
  });

  it('menolak nama kosong atau hanya spasi', () => {
    expect(() => validateDisplayName('')).toThrow(/kosong/i);
    expect(() => validateDisplayName('   ')).toThrow(/kosong/i);
    expect(() => validateDisplayName('\t\n')).toThrow(/kosong/i);
  });

  it('menolak nama lebih dari 24 karakter', () => {
    expect(() => validateDisplayName('a'.repeat(25))).toThrow(/24/i);
    expect(() => validateDisplayName('a'.repeat(200))).toThrow(/24/i);
  });

  it('menerima nama tepat 24 karakter', () => {
    expect(validateDisplayName('a'.repeat(24))).toHaveLength(24);
  });

  it('memotong spasi di awal/akhir sebelum menghitung panjang', () => {
    // "  24 karakter + spasi  " harus diterima karena hasil trim-nya 24.
    expect(validateDisplayName(`  ${'a'.repeat(24)}  `)).toHaveLength(24);
    // Sedangkan 25 karakter setelah trim tetap ditolak.
    expect(() => validateDisplayName(`  ${'a'.repeat(25)}  `)).toThrow(/24/i);
  });

  it('mendukung nama berbahasa Indonesia dan emoji', () => {
    expect(validateDisplayName('Kang Piscok')).toBe('Kang Piscok');
    expect(validateDisplayName('Ratu 👑')).toBe('Ratu 👑');
  });
});
