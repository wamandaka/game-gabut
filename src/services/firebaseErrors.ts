/**
 * Menerjemahkan error Firebase/SDK menjadi pesan yang bisa ditindaklanjuti.
 * Murni dan terpisah dari SDK agar mudah diuji unit test.
 */

export interface FirebaseErrorLike {
  code?: string;
  message?: string;
  name?: string;
}

const UNAUTHENTICATED_HINT =
  'Sesi Anda sudah berakhir. Silakan keluar lalu masuk kembali.';

const RULES_HINT =
  'Firestore menolak akses ini. Terapkan aturan keamanan dengan ' +
  '`firebase deploy --only firestore:rules`, atau pastikan Anda sudah masuk ' +
  'dan Firestore sudah aktif pada proyek Firebase Anda.';

/**
 * Memetakan error ke pesan ramah pengguna beserta petunjuk perbaikan.
 *
 * `context` memberi konteks singkat, mis. "Membuat ruangan".
 */
export function describeFirebaseError(
  error: unknown,
  context = 'Operasi',
): { code: string; message: string } {
  const like = (error ?? {}) as FirebaseErrorLike;
  const code = typeof like.code === 'string' ? like.code : 'unknown';
  const raw = typeof like.message === 'string' ? like.message : String(error ?? '');

  switch (code) {
    case 'permission-denied':
      return {
        code: 'permission-denied',
        message: `${context} gagal: izin ditolak. ${RULES_HINT}`,
      };
    case 'unauthenticated':
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
      return {
        code: 'unauthenticated',
        message: `${context} gagal: Anda belum terautentikasi. ${UNAUTHENTICATED_HINT}`,
      };
    case 'unavailable':
      return {
        code: 'unavailable',
        message: `${context} gagal: layanan Firebase tidak dapat dihubungi. Periksa koneksi internet Anda lalu coba lagi.`,
      };
    case 'failed-precondition':
      return {
        code: 'failed-precondition',
        message: `${context} gagal: ${trimDetail(raw)}.`,
      };
    case 'not-found':
      return {
        code: 'room-not-found',
        message: `${context} gagal: data tidak ditemukan. Periksa kembali kode ruangan Anda.`,
      };
    case 'resource-exhausted':
      return {
        code: 'resource-exhausted',
        message: `${context} gagal: kuota Firebase terlampaui. Coba lagi beberapa saat.`,
      };
    case 'invalid-argument':
      return {
        code: 'invalid-argument',
        message: `${context} gagal: data yang dikirim tidak valid. ${trimDetail(raw)}.`,
      };
    case 'already-exists':
      return {
        code: 'already-in-room',
        message: `${context} gagal: ${trimDetail(raw)}.`,
      };
    default:
      return {
        code: code === 'unknown' ? 'error' : code,
        message: `${context} gagal: ${trimDetail(raw) || 'terjadi kesalahan yang tidak diketahui.'}`,
      };
  }
}

function trimDetail(message: string): string {
  return message.replace(/\s+/g, ' ').replace(/^Firebase:\s*/i, '').trim().slice(0, 200);
}
