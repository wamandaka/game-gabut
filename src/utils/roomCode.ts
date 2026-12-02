import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../config/constants';

/**
 * Generator & validator kode ruangan.
 * Murni dan deterministik bila RNG disuntik — mudah diuji.
 */

/** Menormalisasi input pengguna: trim + huruf besar + buang spasi/tanda hubung. */
export function normalizeRoomCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}

export function isValidRoomCode(code: string): boolean {
  const normalized = normalizeRoomCode(code);
  if (normalized.length !== ROOM_CODE_LENGTH) return false;
  for (const char of normalized) {
    if (!ROOM_CODE_ALPHABET.includes(char)) return false;
  }
  return true;
}

/**
 * Menghasilkan kode ruangan acak sepanjang 6 karakter.
 * `taken` dipakai untuk memastikan keunikan; pemanggil wajib memverifikasi
 * ulang secara atomik di Firestore (transaksi) untuk mencegah tabrakan.
 */
export function generateRoomCode(
  rng: () => number = Math.random,
  taken: ReadonlySet<string> = new Set(),
  maxAttempts = 100,
): string {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
      const index = Math.floor(rng() * ROOM_CODE_ALPHABET.length);
      code += ROOM_CODE_ALPHABET[index];
    }
    if (!taken.has(code)) return code;
  }
  throw new Error(
    `Gagal menghasilkan kode ruangan unik setelah ${maxAttempts} percobaan. Ruangan mungkin penuh.`,
  );
}

/** Jumlah kombinasi kode yang mungkin — untuk estimasi risiko tabrakan. */
export function roomCodeSpaceSize(): number {
  return Math.pow(ROOM_CODE_ALPHABET.length, ROOM_CODE_LENGTH);
}
