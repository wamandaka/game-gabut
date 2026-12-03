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

  const auth = describeAuthError(code);
  if (auth) return { code, message: `${context} gagal: ${auth}` };

  const normalizedCode = code.startsWith('functions/') ? code.slice('functions/'.length) : code;

  switch (normalizedCode) {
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

/**
 * Penanganan khusus kode error Firebase Auth.
 * Mengembalikan `null` bila bukan kode auth, agar diproses sebagai error umum.
 */
function describeAuthError(code: string): string | null {
  switch (code) {
    case 'auth/unauthorized-domain':
      return (
        'domain situs ini belum terdaftar di Firebase. Buka Firebase Console → ' +
        'Authentication → Settings → Authorized domains, lalu tambahkan domain ' +
        'tempat aplikasi di-host (mis. game-gabut.xxx.workers.dev untuk Cloudflare).'
      );
    case 'auth/operation-not-allowed':
      return (
        'provider login ini belum diaktifkan. Buka Firebase Console → ' +
        'Authentication → Sign-in method lalu aktifkan provider yang dipakai.'
      );
    case 'auth/admin-restricted-operation':
    case 'ADMIN_ONLY_OPERATION':
      return (
        'login Tamu (anonim) belum diaktifkan. Buka Firebase Console → ' +
        'Authentication → Sign-in method → Anonymous → Enable. ' +
        'Sementara itu, gunakan tombol Masuk dengan Google.'
      );
    case 'auth/popup-blocked':
      return (
        'browser memblokir jendela pop-up login. Izinkan pop-up untuk situs ini, ' +
        'lalu coba lagi — atau gunakan tombol Masuk dengan Google yang memakai alih halaman.'
      );
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'jendela login ditutup sebelum selesai. Silakan coba lagi.';
    case 'auth/network-request-failed':
      return 'koneksi jaringan terputus saat login. Periksa koneksi Anda lalu coba lagi.';
    case 'auth/too-many-requests':
      return 'terlalu banyak percobaan login. Tunggu beberapa menit lalu coba lagi.';
    case 'auth/account-exists-with-different-credential':
      return (
        'email ini sudah terdaftar dengan metode login lain. ' +
        'Gunakan metode yang pernah Anda pakai sebelumnya.'
      );
    case 'auth/user-disabled':
      return 'akun ini dinonaktifkan. Hubungi pengelola aplikasi.';
    default:
      return null;
  }
}

/** Apakah kegagalan ini karena pop-up yang diblokir/ditutup, sehingga perlu fallback redirect. */
export function shouldFallbackToRedirect(code: string): boolean {
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  );
}
