# PRD: Platform Game Multiplayer Web dengan Firebase (Catur, Ular Tangga, UNO, Find the Impostor)

> Dokumen ini disusun otomatis oleh FlowSpec dari data workflow. Perubahan data akan langsung tercermin di sini.

## 1. Ringkasan & Tujuan
- Proyek: Proyek Baru
- Tipe workflow: Fitur
- Progres: 0 dari 16 task selesai (0%).

**Tujuan**

Membangun aplikasi web multiplayer real-time berbasis React + Tailwind dengan Firebase (Auth, Firestore, Cloud Functions) sebagai backend dan sinkronisasi state permainan. Workflow ini mencakup fondasi proyek, sistem autentikasi dan lobi ruangan, engine permainan untuk 4 game, serta antarmuka permainan dan deployment.

## 2. Tech Stack & Konteks

## 3. Scope & Non-Goals
### Dalam scope
Membangun aplikasi web multiplayer real-time berbasis React + Tailwind dengan Firebase (Auth, Firestore, Cloud Functions) sebagai backend dan sinkronisasi state permainan. Workflow ini mencakup fondasi proyek, sistem autentikasi dan lobi ruangan, engine permainan untuk 4 game, serta antarmuka permainan dan deployment.

- Tahap 1: Fondasi Proyek dan Konfigurasi Firebase
- Tahap 2: Autentikasi, Lobi, dan Sistem Ruangan
- Tahap 3: Engine Permainan (Pure Logic + Unit Test)
- Tahap 4: UI Permainan, Sinkronisasi Real-Time, dan Deployment

### Non-goals
- Tidak membuat aplikasi native mobile (iOS/Android); target hanya web responsif
- Tidak membuat engine AI/bot lawan komputer untuk semua game
- Tidak membuat fitur voice/video chat, chat global, atau sosial network antar pemain
- Tidak membuat sistem pembayaran, ranking musiman, atau turnamen
- Tidak menulis ulang engine catur dari nol; boleh memakai library open-source (mis. chess.js) untuk validasi gerakan
- Tidak memakai WebSocket server custom; real-time sepenuhnya via listener Firestore/Realtime Database

## 4. Rincian Tahapan & Status Task
### Tahap 1. Fondasi Proyek dan Konfigurasi Firebase
- Peran agent: Frontend/Platform Engineer
- **Scaffold aplikasi React + TypeScript + Vite + Tailwind** (status: Todo)
  - Deskripsi: Membuat struktur proyek awal dengan Vite, TypeScript strict, Tailwind CSS, React Router, dan direktori src terpisah untuk games, hooks, pages, dan components.
  - Target file: `package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.js`, `postcss.config.js`, `src/main.tsx`, `src/App.tsx`
  - Acceptance criteria:
    1. Perintah `npm run dev` berjalan dan menampilkan halaman placeholder tanpa error di console
    2. `npm run build` dan `npm run typecheck` selesai tanpa error TypeScript
    3. Tailwind aktif: satu komponen contoh menggunakan utility class dan terlihat diterapkan
- **Inisialisasi koneksi Firebase dan variabel lingkungan** (status: Todo)
  - Deskripsi: Menyiapkan modular SDK Firebase v10+ (Auth, Firestore, Functions) dengan pembacaan konfigurasi dari environment variable Vite dan contoh file env.
  - Target file: `src/lib/firebase.ts`, `.env.example`, `src/config/constants.ts`, `README.md`
  - Acceptance criteria:
    1. src/lib/firebase.ts mengekspor auth, db, dan functions tanpa melakukan inisialisasi ganda (singleton)
    2. Aplikasi menampilkan pesan error yang jelas jika variabel VITE_FIREBASE_* belum diisi
    3. README berisi langkah setup Firebase project, cara mengisi .env, dan perintah menjalankan emulator lokal
- **Definisi tipe data dan kontrak state permainan** (status: Todo)
  - Deskripsi: Mendefinisikan TypeScript interface terpusat untuk User, Room, Player, GameType, GameState dasar, dan versi skema agar semua modul berbicara dengan kontrak yang sama.
  - Target file: `src/types/game.ts`, `src/types/room.ts`, `src/types/user.ts`
  - Acceptance criteria:
    1. Terdapat union type GameType berisi tepat empat nilai: 'chess' | 'snakes' | 'uno' | 'impostor'
    2. Semua interface memiliki field version dan updatedAt untuk deteksi state lama
    3. Tidak ada any type yang digunakan pada file-file tipe tersebut
- **Konfigurasi linting, format, dan unit test** (status: Todo)
  - Deskripsi: Memasang ESLint, Prettier, dan Vitest beserta script npm agar kualitas kode dan pengujian engine dapat berjalan sejak awal.
  - Target file: `eslint.config.js`, `.prettierrc`, `vitest.config.ts`, `package.json`
  - Acceptance criteria:
    1. Script `npm run lint` dan `npm run test` tersedia dan berhasil dijalankan pada repo kosong
    2. Minimal satu file test contoh lulus dijalankan oleh Vitest

### Tahap 2. Autentikasi, Lobi, dan Sistem Ruangan
- Peran agent: Backend/Firebase Engineer
- **Implementasi autentikasi anonim dan Google** (status: Todo)
  - Deskripsi: Membuat hook useAuth yang membungkus Firebase Auth dengan login anonim sebagai default dan opsi upgrade ke Google, serta menyimpan profil pemain di koleksi users.
  - Target file: `src/hooks/useAuth.ts`, `src/components/auth/LoginButton.tsx`, `src/components/auth/ProfileBadge.tsx`, `src/pages/LoginPage.tsx`
  - Acceptance criteria:
    1. Pengguna baru otomatis mendapat sesi anonim dan displayName yang bisa diubah, tersimpan di dokumen users/{uid}
    2. Mengubah displayName tercermin di UI dalam waktu kurang dari 2 detik tanpa refresh
    3. Terdapat unit test untuk reducer profil yang lulus dijalankan
- **Skema Firestore untuk ruangan dan daftar pemain** (status: Todo)
  - Deskripsi: Mendesain koleksi rooms dengan subcollection players, kode ruangan 6 karakter, status room (waiting/playing/finished), dan batas pemain per game type.
  - Target file: `src/services/roomService.ts`, `src/types/room.ts`, `firestore.indexes.json`
  - Acceptance criteria:
    1. roomService menyediakan fungsi createRoom, joinRoomByCode, leaveRoom, dan setReady yang terdokumentasi
    2. Indeks Firestore untuk query 'cari ruangan berstatus waiting berdasarkan gameType' terdaftar di firestore.indexes.json
    3. Bergabung dengan kode yang tidak valid mengembalikan error berkode 'room-not-found' yang tertangani di UI
- **Cloud Functions untuk siklus hidup ruangan** (status: Todo)
  - Deskripsi: Membuat callable functions untuk membuat/mulai/mengakhiri ruangan dengan transaksi Firestore agar pergantian status, kepemilikan host, dan alokasi turn berjalan atomik.
  - Target file: `functions/src/rooms.ts`, `functions/src/index.ts`, `functions/package.json`, `functions/tsconfig.json`
  - Acceptance criteria:
    1. Fungsi startRoom menolak panggilan jika jumlah pemain di bawah minimum game (chess:2, snakes:2-4, uno:2-6, impostor:4-10) dan mengembalikan pesan error spesifik
    2. Fungsi startRoom menggunakan transaction sehingga dua panggilan simultan tidak menghasilkan dua state game awal
    3. Terdapat unit test untuk validasi minimum pemain yang lulus dijalankan
- **Aturan keamanan Firestore dan presence pemain** (status: Todo)
  - Deskripsi: Menulis firestore.rules yang membatasi penulisan state permainan hanya oleh Cloud Functions, serta menangani status online/offline dan host-migration saat pemain keluar.
  - Target file: `firestore.rules`, `functions/src/presence.ts`, `src/hooks/useRoom.ts`
  - Acceptance criteria:
    1. Pengujian rules (emulator) menunjukkan client tidak dapat menulis langsung ke rooms/{id}/state saat status 'playing'
    2. Saat host keluar dari ruangan berstatus 'waiting', host baru terpilih otomatis dalam satu transaksi
    3. Pemain yang keluar tidak terhitung lagi dalam daftar pemain aktif pada query berikutnya

### Tahap 3. Engine Permainan (Pure Logic + Unit Test)
- Peran agent: Game Logic Engineer
- **Engine catur dengan validasi gerakan dan deteksi akhir permainan** (status: Todo)
  - Deskripsi: Membungkus logika catur menjadi reducer murni yang menerima state FEN + riwayat langkah dan mengembalikan state baru, termasuk skakmat, stalemate, dan promosi pion.
  - Target file: `src/games/chess/engine.ts`, `src/games/chess/types.ts`, `src/games/chess/engine.test.ts`
  - Acceptance criteria:
    1. Langkah ilegal (termasuk langkah yang membuat raja skak) menghasilkan error dan tidak mengubah state
    2. Terdeteksi dengan benar kondisi checkmate, stalemate, dan draw berdasarkan 50-move rule serta threefold repetition
    3. Minimal 20 unit test kasus (opening, en passant, castling, promosi) lulus dijalankan
- **Engine ular tangga dengan papan dan dadu** (status: Todo)
  - Deskripsi: Membuat state machine ular tangga: lemparan dadu, perpindahan bidak, efek ular/tangga, syarat kemenangan, dan aturan angka melebihi kotak akhir.
  - Target file: `src/games/snakes/engine.ts`, `src/games/snakes/boardConfig.ts`, `src/games/snakes/engine.test.ts`
  - Acceptance criteria:
    1. Fungsi applyMove menerima input dadu dan menghasilkan posisi akhir setelah efek ular/tangga berantai
    2. Angka dadu melebihi sisa langkah ke kotak 100 menyebabkan bidak tidak bergerak, terverifikasi oleh test
    3. Urutan giliran berputar sesuai jumlah pemain dan kemenangan dikunci setelah satu pemain mencapai kotak akhir
- **Engine UNO dengan dek, kartu khusus, dan aturan UNO** (status: Todo)
  - Deskripsi: Mengimplementasikan dek 108 kartu, pembagian, aturan pembuangan kartu, efek Skip/Reverse/Draw Two/Wild/Wild Draw Four, reshuffle, dan teriakan UNO.
  - Target file: `src/games/uno/engine.ts`, `src/games/uno/cards.ts`, `src/games/uno/engine.test.ts`
  - Acceptance criteria:
    1. Ukuran dek awal tepat 108 kartu dan pembagian 7 kartu per pemain terverifikasi oleh test
    2. Kartu Draw Four hanya sah jika pemain tidak memegang kartu dengan warna aktif; pelanggaran menghasilkan penalti yang teruji
    3. Draw pile habis menyebabkan discard pile di-reshuffle dan permainan tetap dapat dilanjutkan
- **Engine Find the Impostor (kata dan voting)** (status: Todo)
  - Deskripsi: Membuat logika penugasan peran impostor, distribusi kata rahasia, fase diskusi, voting terbuka, eliminasi, dan penentuan pemenang berdasarkan sisa impostor.
  - Target file: `src/games/impostor/engine.ts`, `src/games/impostor/wordList.ts`, `src/games/impostor/engine.test.ts`
  - Acceptance criteria:
    1. Tepat satu impostor ditugaskan secara acak untuk 4-10 pemain dan impostor tidak menerima kata yang sama dengan warga, terverifikasi oleh test
    2. Voting menghasilkan eliminasi; kondisi seri tidak mengeliminasi siapa pun dan fase baru dimulai
    3. Permainan berakhir dengan kemenangan warga saat impostor tereliminasi dan kemenangan impostor saat jumlah impostor >= jumlah warga

### Tahap 4. UI Permainan, Sinkronisasi Real-Time, dan Deployment
- Peran agent: Fullstack/React Engineer
- **Hook sinkronisasi state permainan real-time** (status: Todo)
  - Deskripsi: Membuat useGameState berbasis onSnapshot dengan penanganan reconnect, optimistic update terbatas, dan penolakan state versi lama.
  - Target file: `src/hooks/useGameState.ts`, `src/hooks/usePresence.ts`, `src/services/gameStateService.ts`
  - Acceptance criteria:
    1. Perubahan state dari satu klien muncul di klien lain dalam kondisi normal kurang dari 2 detik
    2. Mematikan lalu mengaktifkan koneksi tidak menghasilkan duplikasi aksi atau state tidak konsisten pada pengujian manual
    3. State dengan version lebih rendah dari versi lokal diabaikan dan dicatat sebagai warning
- **Antarmuka lobi dan pemilihan permainan** (status: Todo)
  - Deskripsi: Membangun halaman beranda dengan kartu pilihan empat permainan, form buat/gabung ruangan, daftar pemain dengan status siap, dan tombol mulai untuk host.
  - Target file: `src/pages/HomePage.tsx`, `src/pages/LobbyPage.tsx`, `src/components/lobby/GameCard.tsx`, `src/components/lobby/RoomCodePanel.tsx`, `src/components/lobby/PlayerList.tsx`
  - Acceptance criteria:
    1. Empat permainan dapat dipilih dan menghasilkan ruangan dengan gameType yang benar
    2. Kode ruangan dapat disalin ke clipboard dan ditampilkan dalam format 6 karakter
    3. Tombol mulai hanya aktif untuk host dan jika semua pemain berstatus siap
- **Komponen papan dan UI untuk empat permainan** (status: Todo)
  - Deskripsi: Membangun ChessBoard, SnakesBoard, UnoTable, dan ImpostorRoom yang merender state dari engine dan mengirim aksi pemain melalui gameService.
  - Target file: `src/components/games/ChessBoard.tsx`, `src/components/games/SnakesBoard.tsx`, `src/components/games/UnoTable.tsx`, `src/components/games/ImpostorRoom.tsx`, `src/components/games/TurnIndicator.tsx`
  - Acceptance criteria:
    1. Setiap papan hanya mengizinkan interaksi pada giliran pemain aktif; di luar giliran kontrol dinonaktifkan
    2. Papan responsif pada lebar layar 360px dan 1280px tanpa elemen saling tindih
    3. Setiap permainan menampilkan indikator giliran dan pesan hasil akhir (menang/kalah/seri)
- **Deployment, pengujian end-to-end multi-klien, dan dokumentasi** (status: Todo)
  - Deskripsi: Meng-deploy ke Firebase Hosting beserta rules dan functions, menambahkan test EPlaywright yang membuka dua konteks browser untuk memvalidasi alur multiplayer, dan melengkapi dokumentasi.
  - Target file: `firebase.json`, `firestore.rules`, `e2e/multiplayer.spec.ts`, `e2e/roomLifecycle.spec.ts`, `README.md`
  - Acceptance criteria:
    1. Test E2E membuktikan dua klien dapat membuat/gabung ruangan, menyelesaikan satu gilunan permainan ular tangga, dan melihat state yang sama
    2. `firebase deploy` berhasil untuk hosting, firestore rules, dan functions tanpa error
    3. README memuat arsitektur, batasan yang diketahui, dan langkah menjalankan emulator lengkap (auth, firestore, functions)

## 5. Edge Cases
- Koneksi pemain terputus di tengah permainan lalu reconnect: state harus pulih dari Firestore tanpa duplikasi aksi
- Dua atau lebih pemain mengirim aksi pada turn yang sama secara bersamaan: harus ditangani dengan transaksi/transaction Cloud Functions agar state tidak korup
- Host keluar atau menutup tab sebelum permainan dimulai: kepemilikan ruangan harus diwariskan atau ruangan dibatalkan otomatis
- Kode ruangan duplikat saat pembuatan: generator kode harus memverifikasi keunikan secara atomik
- Pemain mencoba bergabung ke ruangan yang sudah berstatus 'playing': harus ditolak dengan pesan error yang jelas
- UNO: kartu terakhir dimainkan, draw pile habis (harus reshuffle discard pile), dan pemain lupa teriak 'UNO'
- Ular Tangga: pemain mendarat tepat di kepala ular/bawah tangga pada kotak terakhir, dan angka dadu melebihi sisa langkah ke kotak akhir
- Catur: skakmat, stalemate, remis (50-move, threefold repetition, insufficient material), dan promosi pion
- Find the Impostor: jumlah pemain kurang dari minimum, voting seri, dan daftar kata habis
- Aturan keamanan Firestore menolak tulisan dari client yang mencoba memanipulasi state permainan secara langsung
- Skema state permainan berubah antar versi aplikasi: perlu field version/updatedAt untuk menolak state lama

## 6. Acceptance Criteria
### Scaffold aplikasi React + TypeScript + Vite + Tailwind
1. Perintah `npm run dev` berjalan dan menampilkan halaman placeholder tanpa error di console
2. `npm run build` dan `npm run typecheck` selesai tanpa error TypeScript
3. Tailwind aktif: satu komponen contoh menggunakan utility class dan terlihat diterapkan

### Inisialisasi koneksi Firebase dan variabel lingkungan
1. src/lib/firebase.ts mengekspor auth, db, dan functions tanpa melakukan inisialisasi ganda (singleton)
2. Aplikasi menampilkan pesan error yang jelas jika variabel VITE_FIREBASE_* belum diisi
3. README berisi langkah setup Firebase project, cara mengisi .env, dan perintah menjalankan emulator lokal

### Definisi tipe data dan kontrak state permainan
1. Terdapat union type GameType berisi tepat empat nilai: 'chess' | 'snakes' | 'uno' | 'impostor'
2. Semua interface memiliki field version dan updatedAt untuk deteksi state lama
3. Tidak ada any type yang digunakan pada file-file tipe tersebut

### Konfigurasi linting, format, dan unit test
1. Script `npm run lint` dan `npm run test` tersedia dan berhasil dijalankan pada repo kosong
2. Minimal satu file test contoh lulus dijalankan oleh Vitest

### Implementasi autentikasi anonim dan Google
1. Pengguna baru otomatis mendapat sesi anonim dan displayName yang bisa diubah, tersimpan di dokumen users/{uid}
2. Mengubah displayName tercermin di UI dalam waktu kurang dari 2 detik tanpa refresh
3. Terdapat unit test untuk reducer profil yang lulus dijalankan

### Skema Firestore untuk ruangan dan daftar pemain
1. roomService menyediakan fungsi createRoom, joinRoomByCode, leaveRoom, dan setReady yang terdokumentasi
2. Indeks Firestore untuk query 'cari ruangan berstatus waiting berdasarkan gameType' terdaftar di firestore.indexes.json
3. Bergabung dengan kode yang tidak valid mengembalikan error berkode 'room-not-found' yang tertangani di UI

### Cloud Functions untuk siklus hidup ruangan
1. Fungsi startRoom menolak panggilan jika jumlah pemain di bawah minimum game (chess:2, snakes:2-4, uno:2-6, impostor:4-10) dan mengembalikan pesan error spesifik
2. Fungsi startRoom menggunakan transaction sehingga dua panggilan simultan tidak menghasilkan dua state game awal
3. Terdapat unit test untuk validasi minimum pemain yang lulus dijalankan

### Aturan keamanan Firestore dan presence pemain
1. Pengujian rules (emulator) menunjukkan client tidak dapat menulis langsung ke rooms/{id}/state saat status 'playing'
2. Saat host keluar dari ruangan berstatus 'waiting', host baru terpilih otomatis dalam satu transaksi
3. Pemain yang keluar tidak terhitung lagi dalam daftar pemain aktif pada query berikutnya

### Engine catur dengan validasi gerakan dan deteksi akhir permainan
1. Langkah ilegal (termasuk langkah yang membuat raja skak) menghasilkan error dan tidak mengubah state
2. Terdeteksi dengan benar kondisi checkmate, stalemate, dan draw berdasarkan 50-move rule serta threefold repetition
3. Minimal 20 unit test kasus (opening, en passant, castling, promosi) lulus dijalankan

### Engine ular tangga dengan papan dan dadu
1. Fungsi applyMove menerima input dadu dan menghasilkan posisi akhir setelah efek ular/tangga berantai
2. Angka dadu melebihi sisa langkah ke kotak 100 menyebabkan bidak tidak bergerak, terverifikasi oleh test
3. Urutan giliran berputar sesuai jumlah pemain dan kemenangan dikunci setelah satu pemain mencapai kotak akhir

### Engine UNO dengan dek, kartu khusus, dan aturan UNO
1. Ukuran dek awal tepat 108 kartu dan pembagian 7 kartu per pemain terverifikasi oleh test
2. Kartu Draw Four hanya sah jika pemain tidak memegang kartu dengan warna aktif; pelanggaran menghasilkan penalti yang teruji
3. Draw pile habis menyebabkan discard pile di-reshuffle dan permainan tetap dapat dilanjutkan

### Engine Find the Impostor (kata dan voting)
1. Tepat satu impostor ditugaskan secara acak untuk 4-10 pemain dan impostor tidak menerima kata yang sama dengan warga, terverifikasi oleh test
2. Voting menghasilkan eliminasi; kondisi seri tidak mengeliminasi siapa pun dan fase baru dimulai
3. Permainan berakhir dengan kemenangan warga saat impostor tereliminasi dan kemenangan impostor saat jumlah impostor >= jumlah warga

### Hook sinkronisasi state permainan real-time
1. Perubahan state dari satu klien muncul di klien lain dalam kondisi normal kurang dari 2 detik
2. Mematikan lalu mengaktifkan koneksi tidak menghasilkan duplikasi aksi atau state tidak konsisten pada pengujian manual
3. State dengan version lebih rendah dari versi lokal diabaikan dan dicatat sebagai warning

### Antarmuka lobi dan pemilihan permainan
1. Empat permainan dapat dipilih dan menghasilkan ruangan dengan gameType yang benar
2. Kode ruangan dapat disalin ke clipboard dan ditampilkan dalam format 6 karakter
3. Tombol mulai hanya aktif untuk host dan jika semua pemain berstatus siap

### Komponen papan dan UI untuk empat permainan
1. Setiap papan hanya mengizinkan interaksi pada giliran pemain aktif; di luar giliran kontrol dinonaktifkan
2. Papan responsif pada lebar layar 360px dan 1280px tanpa elemen saling tindih
3. Setiap permainan menampilkan indikator giliran dan pesan hasil akhir (menang/kalah/seri)

### Deployment, pengujian end-to-end multi-klien, dan dokumentasi
1. Test E2E membuktikan dua klien dapat membuat/gabung ruangan, menyelesaikan satu gilunan permainan ular tangga, dan melihat state yang sama
2. `firebase deploy` berhasil untuk hosting, firestore rules, dan functions tanpa error
3. README memuat arsitektur, batasan yang diketahui, dan langkah menjalankan emulator lengkap (auth, firestore, functions)