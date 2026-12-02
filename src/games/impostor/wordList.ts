/**
 * Daftar kata rahasia untuk Find the Impostor.
 * Kata dipakai sebagai kata bersama warga; impostor tidak menerima kata ini.
 */

export interface WordEntry {
  word: string;
  category: string;
}

export const WORD_POOL: readonly WordEntry[] = [
  { word: 'Nasi Goreng', category: 'Makanan' },
  { word: 'Rendang', category: 'Makanan' },
  { word: 'Sate Ayam', category: 'Makanan' },
  { word: 'Bakso', category: 'Makanan' },
  { word: 'Martabak', category: 'Makanan' },
  { word: 'Gado-gado', category: 'Makanan' },
  { word: 'Soto Betawi', category: 'Makanan' },
  { word: 'Pempek', category: 'Makanan' },
  { word: 'Es Cendol', category: 'Minuman' },
  { word: 'Es Teh Manis', category: 'Minuman' },
  { word: 'Kopi Tubruk', category: 'Minuman' },
  { word: 'Wedang Jahe', category: 'Minuman' },
  { word: 'Pantai Kuta', category: 'Tempat' },
  { word: 'Gunung Bromo', category: 'Tempat' },
  { word: 'Danau Toba', category: 'Tempat' },
  { word: 'Candi Borobudur', category: 'Tempat' },
  { word: 'Monas', category: 'Tempat' },
  { word: 'Malioboro', category: 'Tempat' },
  { word: 'Taman Mini', category: 'Tempat' },
  { word: 'Kawah Ijen', category: 'Tempat' },
  { word: 'Sepeda Motor', category: 'Kendaraan' },
  { word: 'Becak', category: 'Kendaraan' },
  { word: 'Kapal Pinisi', category: 'Kendaraan' },
  { word: 'Kereta Api', category: 'Kendaraan' },
  { word: 'Ojek Daring', category: 'Kendaraan' },
  { word: 'Angkot', category: 'Kendaraan' },
  { word: 'Wayang Kulit', category: 'Budaya' },
  { word: 'Batik', category: 'Budaya' },
  { word: 'Gamelan', category: 'Budaya' },
  { word: 'Angklung', category: 'Budaya' },
  { word: 'Tari Saman', category: 'Budaya' },
  { word: 'Lego Lego', category: 'Budaya' },
  { word: 'Harimau Sumatera', category: 'Hewan' },
  { word: 'Komodo', category: 'Hewan' },
  { word: 'Orangutan', category: 'Hewan' },
  { word: 'Burung Cendrawasih', category: 'Hewan' },
  { word: 'Badak Bercula Satu', category: 'Hewan' },
  { word: 'Lumba-lumba', category: 'Hewan' },
  { word: 'Kancil', category: 'Hewan' },
  { word: 'Garuda Pancasila', category: 'Simbol' },
  { word: 'Merah Putih', category: 'Simbol' },
  { word: 'Bhinneka Tunggal Ika', category: 'Simbol' },
  { word: 'Padi dan Kapas', category: 'Simbol' },
  { word: 'Hari Raya', category: 'Acara' },
  { word: 'Pesta Kembang Api', category: 'Acara' },
  { word: 'Konser Musik', category: 'Acara' },
  { word: 'Pertandingan Bola', category: 'Acara' },
  { word: 'Pasarn Malam', category: 'Acara' },
  { word: 'Upacara Bendera', category: 'Acara' },
  { word: 'Payung', category: 'Benda' },
  { word: 'Kacamata', category: 'Benda' },
  { word: 'Jam Tangan', category: 'Benda' },
  { word: 'Koper', category: 'Benda' },
  { word: 'Lilin', category: 'Benda' },
  { word: 'Kipas Angin', category: 'Benda' },
  { word: 'Termos', category: 'Benda' },
  { word: 'Sapu Ijuk', category: 'Benda' },
  { word: 'Layar Tancap', category: 'Hiburan' },
  { word: 'Ludruk', category: 'Hiburan' },
  { word: 'Ketoprak', category: 'Hiburan' },
  { word: 'Dangdut', category: 'Hiburan' },
  { word: 'Sinetron', category: 'Hiburan' },
];

export const WORD_POOL_SIZE = WORD_POOL.length;

/** Mengambil kata berdasarkan indeks; melempar bila daftar kata habis. */
export function pickWord(index: number): WordEntry {
  const entry = WORD_POOL[index];
  if (!entry) {
    throw new WordPoolExhaustedError(index);
  }
  return entry;
}

export class WordPoolExhaustedError extends Error {
  readonly requestedIndex: number;

  constructor(requestedIndex: number) {
    super(
      `Daftar kata habis (diminta indeks ${requestedIndex}, tersedia ${WORD_POOL_SIZE}). Sediakan kata custom.`,
    );
    this.name = 'WordPoolExhaustedError';
    this.requestedIndex = requestedIndex;
  }
}

/** Kata berdasarkan kategori — untuk UI pemilihan kategori. */
export function wordsByCategory(): Record<string, string[]> {
  const grouped: Record<string, string[]> = {};
  for (const entry of WORD_POOL) {
    (grouped[entry.category] ??= []).push(entry.word);
  }
  return grouped;
}
