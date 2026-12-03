# Ruang Permainan

Platform game multiplayer web berbasis **React + TypeScript + Vite + Tailwind CSS** dengan
**Firebase** (Auth, Firestore, Cloud Functions) sebagai backend dan sinkronisasi state
permainan secara real-time.

Empat permainan tersedia dalam satu ruangan:

| Permainan | Jumlah pemain | Engine |
| --- | --- | --- |
| Catur | 2 | `chess.js` (validasi gerakan) + reducer murni |
| Ular Tangga | 2–4 | reducer murni + konfigurasi papan 100 kotak |
| UNO | 2–6 | reducer murni, dek 108 kartu |
| Find the Impostor | 4–10 | reducer murni, voting terbuka |

---

## Daftar Isi

- [Arsitektur](#arsitektur)
- [Menjalankan secara lokal](#menjalankan-secara-lokal)
- [Setup Firebase](#setup-firebase)
- [Menjalankan emulator](#menjalankan-emulator)
- [Perintah yang tersedia](#perintah-yang-tersedia)
- [Struktur direktori](#struktur-direktori)
- [Kontrak state permainan](#kontrak-state-permainan)
- [Keamanan Firestore](#keamanan-firestore)
- [Pengujian](#pengujian)
- [Deployment](#deployment)
- [Penanganan masalah](#penanganan-masalah)
- [Batasan yang diketahui](#batasan-yang-diketahui)

---

## Arsitektur

```
┌────────────────────────────  Browser (React + Vite)  ───────────────────────────┐
│                                                                                 │
│  pages/        HomePage · LobbyPage · GamePage · LoginPage                       │
│  components/   GameCard · PlayerList · RoomCodePanel · ChessBoard · SnakesBoard  │
│                UnoTable · ImpostorRoom · TurnIndicator                           │
│  hooks/        useAuth · useRoom · useGameState · usePresence                    │
│  services/     authService · roomService · gameStateService                      │
│                roomRules (murni) · stateSync (murni)                             │
│  games/        chess/ · snakes/ · uno/ · impostor/   ← reducer murni + unit test │
└───────────────┬─────────────────────────────────────────────┬───────────────────┘
                │  onSnapshot (real-time)                       │  httpsCallable
                ▼                                               ▼
┌───────────────────────────  Firebase  ──────────────────────────────────────────┐
│  Firestore                                                                     │
│    rooms/{roomId}                  metadata + roster pemain                     │
│    rooms/{roomId}/state/current    state permainan (hanya ditulis Functions)    │
│    rooms/{roomId}/private/{uid}    state privat (tangan kartu)                  │
│    rooms/{roomId}/presence/{uid}   status online/offline                        │
│    rooms/{roomId}/actions/{id}     log idempotensi aksi                         │
│    roomCodes/{code}                penjaga keunikan kode ruangan                │
│    users/{uid}                     profil pemain                                │
│                                                                                 │
│  Cloud Functions (Node 20, TypeScript)                                          │
│    createRoom · startRoom · endRoom · leaveRoom                                 │
│    submitGameAction   ← reducer permainan berjalan dalam transaksi              │
│    setPresence · onPresenceLost (host migration otomatis)                       │
└─────────────────────────────────────────────────────────────────────────────────┘
```

**Prinsip utama**

1. **Engine permainan adalah reducer murni.** Semua logika (langkah catur, efek ular/tangga,
   aturan kartu UNO, voting impostor) berada di `src/games/*` tanpa dependensi Firebase,
   sehingga dapat diuji unit test dengan cepat dan deterministik.
2. **Cloud Functions adalah sumber kebenaran.** `submitGameAction` menjalankan reducer yang
   *sama* di dalam transaksi Firestore, sehingga dua aksi simultan pada giliran yang sama
   tidak menghasilkan state yang korup.
3. **Klien tidak pernah menulis state permainan.** `firestore.rules` menolak tulisan langsung
   ke `rooms/{id}/state` — termasuk saat status ruangan `playing`.
4. **Setiap state punya `version` dan `updatedAt`.** State dengan versi lebih rendah dari
   versi lokal ditolak dan dicatat sebagai warning (lihat `src/services/stateSync.ts`).

---

## Menjalankan secara lokal

### Prasyarat

- Node.js 20+ (dikembangkan dengan Node 26)
- npm 10+
- Firebase CLI: `npm install -g firebase-tools`, lalu `firebase login`

### 1. Kloning dan pasang dependensi

```bash
npm install
npm --prefix functions install
```

> **Catatan Windows/npm 12:** bila instalasi memblokir script pasca-instalasi,
> jalankan `npm install-scripts approve esbuild protobufjs` lalu `npm install` lagi.

### 2. Setup Firebase project

1. Buka [Firebase Console](https://console.firebase.google.com/) → **Add project**.
2. Aktifkan produk berikut:
   - **Authentication** → tab *Sign-in method* → aktifkan **Anonymous** dan **Google**.
   - **Firestore Database** → buat database (mode *production* atau *test*).
   - **Functions** → aktifkan Blaze plan (dibutuhkan Cloud Functions v2).
3. Di **Project settings → Your apps → Web app**, daftarkan aplikasi web dan salin
   konfigurasi `firebaseConfig`.
4. Catat **Project ID** Anda.

### 3. Isi variabel lingkungan

```bash
cp .env.example .env
```

Lalu isi `.env`:

```dotenv
VITE_FIREBASE_API_KEY=AIza...
VITE_FIREBASE_AUTH_DOMAIN=proyek-anda.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=proyek-anda
VITE_FIREBASE_STORAGE_BUCKET=proyek-anda.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890
VITE_FIREBASE_APP_ID=1:1234567890:web:abcdef

# true  -> SDK memakai emulator lokal (lihat bagian berikutnya)
# false -> SDK memakai Firebase asli
VITE_USE_EMULATORS=false
```

Aplikasi **menampilkan pesan error yang jelas** bila salah satu variabel
`VITE_FIREBASE_*` belum diisi (lihat `src/lib/firebase.ts` → `MissingFirebaseConfigError`).

### 4. Jalankan aplikasi

```bash
npm run dev
```

Buka <http://localhost:5173>.

> **Pratinjau UI:** pada mode pengembangan, rute `/preview` menampilkan galeri keempat papan
> permainan yang dirender dari state engine sungguhan — berguna untuk memeriksa tata letak
> pada lebar 360px dan 1280px tanpa perlu Firebase. Rute ini tidak didaftarkan di build produksi.

---

## Menjalankan emulator

Untuk pengembangan tanpa menyentuh Firebase produksi, jalankan emulator lengkap
(**Auth**, **Firestore**, **Functions**):

```bash
# Terminal 1 — semua emulator sekaligus (port: auth 9099, firestore 8080, functions 5001)
firebase emulators:start

# Terminal 2 — aplikasi dengan SDK yang menunjuk ke emulator
set VITE_USE_EMULATORS=true     # Windows PowerShell
# export VITE_USE_EMULATORS=true  # macOS / Linux
npm run dev
```

Emulator UI tersedia di <http://localhost:4000> untuk memantau Auth, Firestore, dan Functions.

Perintah berguna lainnya:

```bash
firebase emulators:start --only auth,firestore,functions   # pilih emulator
firebase emulators:exec "npm test"                          # jalankan test dengan emulator
firebase deploy --only firestore:rules                      # terapkan rules saja
```

---

## Perintah yang tersedia

| Perintah | Keterangan |
| --- | --- |
| `npm run dev` | Menjalankan server dev Vite di port 5173 |
| `npm run build` | Typecheck + build produksi ke `dist/` |
| `npm run typecheck` | `tsc -b --noEmit` — validasi tipe tanpa menghasilkan file |
| `npm run lint` | ESLint untuk seluruh proyek |
| `npm run test` | Vitest — semua unit test (engine + services + functions) |
| `npm run test:rules` | Replay payload klien ke emulator Firestore untuk menguji `firestore.rules` |
| `npm run test:watch` | Vitest dalam mode watch |
| `npm run e2e` | Playwright — test end-to-end multi-klien |
| `npm run format` | Prettier --write |
| `npm --prefix functions run build` | Build Cloud Functions ke `functions/lib/` |

---

## Struktur direktori

```
.
├── e2e/                        Playwright: multiplayer.spec.ts, roomLifecycle.spec.ts
├── functions/                  Cloud Functions (Node 20)
│   └── src/
│       ├── index.ts            ekspor semua callable + trigger
│       ├── rooms.ts            createRoom · startRoom · endRoom · leaveRoom · submitGameAction
│       ├── presence.ts         setPresence · onPresenceLost (host migration)
│       ├── games.ts            registry reducer permainan (menyatu dengan src/games)
│       ├── validation.ts       validasi minimum/maksimum pemain
│       └── validation.test.ts  unit test validasi pemain
├── public/favicon.svg
├── src/
│   ├── components/
│   │   ├── auth/               LoginButton, ProfileBadge
│   │   ├── games/              ChessBoard, SnakesBoard, UnoTable, ImpostorRoom, TurnIndicator
│   │   ├── lobby/              GameCard, gameMeta, PlayerList, RoomCodePanel
│   │   ├── ErrorBoundary.tsx
│   │   └── ui.tsx              SurfaceCard, Eyebrow, LampTitle, StatusPill
│   ├── config/constants.ts     GAME_RULES (batas pemain), panjang kode ruangan
│   ├── games/                  ENGINE MURNI — tanpa dependensi Firebase
│   │   ├── chess/              engine.ts, types.ts, engine.test.ts
│   │   ├── snakes/             engine.ts, boardConfig.ts, engine.test.ts
│   │   ├── uno/                engine.ts, cards.ts, engine.test.ts
│   │   └── impostor/           engine.ts, wordList.ts, engine.test.ts
│   ├── hooks/                  useAuth, useRoom, useGameState, usePresence
│   ├── lib/firebase.ts         singleton Firebase v10+ (Auth, Firestore, Functions)
│   ├── pages/                  LoginPage, HomePage, LobbyPage, GamePage, PreviewPage (dev)
│   ├── services/               authService, roomService, gameStateService
│   │                           roomRules.ts, stateSync.ts (keduanya murni + diuji)
│   ├── test/setup.ts
│   ├── types/                  game.ts, room.ts, user.ts (+ user.test.ts)
│   ├── utils/roomCode.ts       generator/validator kode ruangan (+ test)
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── firestore.rules
├── firestore.indexes.json
├── firebase.json
└── playwright.config.ts
```

---

## Kontrak state permainan

Semua interface state permainan berada di `src/types/*` dan mewarisi `BaseGameState`:

```ts
interface BaseGameState<P extends GamePlayer = GamePlayer> {
  gameType: 'chess' | 'snakes' | 'uno' | 'impostor';  // union type, tepat empat nilai
  status: 'idle' | 'playing' | 'finished';
  players: P[];
  currentTurnUid: string | null;
  turnIndex: number;
  result: GameResult | null;
  version: number;       // penanda urutan — state versi lebih rendah ditolak
  updatedAt: string;     // ISO-8601
  updatedBy: string;
}
```

- `version` dan `updatedAt` hadir di **semua** interface state, termasuk `Room` dan
  `UserProfile`, untuk deteksi state lama.
- Tidak ada `any` pada file-file tipe tersebut.
- `ActionResult<T>` menyatukan hasil reducer: `{ ok: true; state }` atau
  `{ ok: false; code; message }` — langkah ilegal **tidak pernah** memutasi state lama.

**Penjaga versi** (`src/services/stateSync.ts`):

| Kondisi | Keputusan |
| --- | --- |
| State pertama | diterima |
| `incoming.version < local.version` | **ditolak**, dicatat sebagai warning |
| `incoming.version == local.version` + penulis sama | dianggap duplikat |
| `incoming.version > local.version` | diterima |

---

## Keamanan Firestore

`firestore.rules` menerapkan aturan berikut:

- **`rooms/{id}/state/*` → `allow write: if false`.** Client tidak dapat menulis state
  permainan sama sekali, termasuk saat status `playing`. Hanya Admin SDK (Cloud Functions)
  yang boleh mengubahnya.
- **`rooms/{id}/private/{uid}`** hanya dapat dibaca oleh pemiliknya; penulisan hanya oleh
  Cloud Functions.
- **`rooms/{id}/actions/*`** ditulis hanya oleh Cloud Functions (log idempotensi).
- **`roomCodes/{code}`** ditulis hanya oleh Cloud Functions — menjamin keunikan kode
  ruangan secara atomik lewat transaksi.
- **`users/{uid}`** hanya dapat diubah oleh pemiliknya, dan setiap update harus menaikkan
  `version` tepat satu.
- Aturan `match /{document=**}` penutup menolak semua akses yang tidak disebutkan.

Uji rules dengan emulator:

```bash
firebase emulators:start --only firestore,auth
# lalu dari klien terautentikasi, coba tulis ke rooms/{id}/state -> harus PERMISSION_DENIED
```

---

## Pengujian

### Unit test (Vitest) — 236 test

```bash
npm test
```

Cakupan per acceptance criteria:

| Area | Lokasi | Jumlah test |
| --- | --- | --- |
| Engine catur (opening, en passant, castling, promosi, skakmat, stalemate, 50-move, threefold) | `src/games/chess/engine.test.ts` | 26 |
| Engine ular tangga (efek berantai, overshoot, putaran giliran, kemenangan terkunci) | `src/games/snakes/engine.test.ts` | 26 |
| Engine UNO (dek 108, pembagian 7, Draw Four + penalti, reshuffle, UNO call) | `src/games/uno/engine.test.ts` | 37 |
| Engine impostor (1 impostor acak, kata tersembunyi, voting, seri, pemenang) | `src/games/impostor/engine.test.ts` | 34 |
| Validasi minimum/maksimum pemain + host migration (Cloud Functions) | `functions/src/validation.test.ts` | 17 |
| Reducer profil (`profileReducer`) + resolusi nama tampilan | `src/types/user.test.ts` | 20 |
| Penerjemah error Firebase ke pesan yang bisa ditindaklanjuti | `src/services/firebaseErrors.test.ts` | 11 |
| Penjaga versi + anti-duplikasi aksi | `src/services/stateSync.test.ts` | 13 |
| Instance Firebase asli (regresi bug Proxy `cast()`) | `src/lib/firebase.test.ts` | 7 |
| Pemulihan state ruangan dari URL | `src/hooks/useRoom.test.ts` | 11 |
| Aturan ruangan (kursi, host migration, siap) | `src/services/roomRules.test.ts` | 24 |
| Generator/validator kode ruangan | `src/utils/roomCode.test.ts` | 10 |

### Pengujian aturan keamanan (emulator Firestore)

```bash
npm run test:rules
```

`scripts/rules-replay.mjs` **memainkan ulang payload persis yang dikirim klien** ke
emulator Firestore — termasuk transaksi `createRoom` (roomCodes + rooms sekaligus),
presence, host migration, dan `markPlayerOffline` saat pemain terakhir menutup tab.

Script ini memakai JWT tanpa tanda tangan (diterima emulator, `user_id` dari payload)
sehingga bisa menyimulasikan pemain yang sudah login tanpa Firebase Auth sungguhan.
Hasilnya dibagi dua: operasi yang **harus lolos** dan operasi yang **harus ditolak**
(menulis `rooms/{id}/state`, mengambil alih `roomCodes`, profil orang lain, dsb).

Ini yang menemukan bug nyata: `markPlayerOffline` pada pemain terakhir membuat
`memberUids` kosong sementara `hostUid` masih menunjuk dia, sehingga aturan
`hostUid in memberUids` menolak tulisan dengan 403 pada setiap pemuatan lobi.

### End-to-end (Playwright)

```bash
# 1. Jalankan emulator
firebase emulators:start

# 2. Jalankan dev server dengan SDK emulator (terminal terpisah)
set VITE_USE_EMULATORS=true && npm run dev

# 3. Jalankan e2e
npm run e2e
```

`e2e/multiplayer.spec.ts` membuka **dua konteks browser** terpisah untuk memvalidasi:
klien A membuat ruangan Ular Tangga, klien B bergabung lewat kode 6 karakter, satu giliran
diselesaikan, lalu kedua klien **melihat state yang sama** (teks langkah terakhir dan posisi
semua pemain identik). Skenario kedua memverifikasi papan tetap responsif pada lebar 360px.

`e2e/roomLifecycle.spec.ts` memvalidasi format kode ruangan, tombol salin, penolakan kode
tidak valid dengan pesan yang jelas, aturan tombol mulai (hanya host + semua siap), daftar
pemain, dan pemilihan keempat permainan.

---

## Deployment

### 1. Build

```bash
npm run build
npm --prefix functions run build
```

### 2. Deploy

```bash
firebase use <project-id-anda>
firebase deploy
```

Perintah `firebase deploy` menerapkan **hosting** (`dist/`), **Firestore rules + indexes**,
dan **Cloud Functions** (`functions/lib/`, di-build otomatis lewat `predeploy`).

Untuk bagian terpisah:

```bash
firebase deploy --only hosting
firebase deploy --only firestore:rules,firestore:indexes
firebase deploy --only functions
```
  ### 3. Verifikasi

  1. Buka URL hosting, lalu masuk dengan akun Google.
  2. Buat ruangan dan coba tulis langsung ke `rooms/{id}/state` dari konsol browser —
     harus ditolak Firestore.
  3. Dua perangkat berbeda masuk ke ruangan yang sama dan menyelesaikan satu giliran.

### Deploy ke Cloudflare (Workers / Pages)

Proyek ini juga siap di-deploy ke Cloudflare lewat `wrangler.jsonc`. Konfigurasi itu
sengaja **eksplisit** supaya Wrangler tidak mencoba mendeteksi framework sendiri —
tanpa berkas ini, Wrangler gagal pada Vite 5 dengan pesan:

```
The version of Vite used in the project ("5.4.21") cannot be automatically configured
```

Yang perlu disiapkan:

1. **Build variable** `VITE_FIREBASE_*` di Cloudflare → *Workers & Pages → Settings →
   Variables and Secrets*. Tandai sebagai **Build variable** (bukan runtime secret),
   karena nilai ini disuntik saat `vite build`.
2. Perintah build: `npm run build`, direktori output: `dist`.
3. `npm run build` kini **gagal dengan pesan jelas** bila variabel Firebase belum ada
   (lihat `scripts/check-env.mjs`), jadi Anda tidak akan meng-deploy situs yang
   menampilkan “Firebase belum diatur”.

Cek konfigurasi tanpa meng-upload:

```bash
npm run build
npx wrangler deploy --dry-run --outdir=dist-wrangler
```

`not_found_handling: "single-page-application"` sudah disetel karena aplikasi memakai
client-side routing — tanpa itu, membuka `/room/ABC234` secara langsung akan 404.
Aturan cache header ada di `public/_headers`.

> Firebase Hosting (`firebase.json`) tetap bisa dipakai sebagai alternatif; kedua
> jalur menyajikan artefak `dist/` yang sama.

> **Catatan billing.** Cloud Functions v2 (termasuk `submitGameAction` yang menjalankan
> reducer permainan secara otoritatif) membutuhkan **rencana Blaze**. Tanpa billing,
> `firebase deploy --only functions` akan ditolak. Menjalankan emulator lokal tetap
> memungkinkan tanpa Blaze.

---

## Penanganan masalah

### Pesan “Anda harus masuk terlebih dahulu” padahal sudah login

Pesan ini kini **hanya** muncul bila benar-benar belum ada sesi. Aplikasi tidak lagi
membutuhkan dokumen `users/{uid}` untuk membuat/masuk ruangan — nama jatuh ke nama akun
Google/Anonim bila profil Firestore belum termuat.

Bila setelah login tampil peringatan kuning *“Profil tidak dapat dimuat dari Firestore”*,
itu berarti akses Firestore ditolak. Jalankan:

```bash
firebase deploy --only firestore:rules
firebase deploy --only firestore:indexes
```

### Error `auth/admin-restricted-operation` saat “Masuk sebagai Tamu”

Artinya provider **Anonymous belum diaktifkan**. Buka Firebase Console →
**Authentication → Sign-in method** → aktifkan **Anonymous**.

### Semua aksi ruangan gagal dengan “izin ditolak”

1. Pastikan **Firestore Database** sudah dibuat (bukan sekadar aktif di tab produk).
2. Terapkan rules: `firebase deploy --only firestore:rules`.
3. **Pastikan `.firebaserc` dan `.env` menunjuk ke Project ID yang sama.**
   `.firebaserc` dipakai oleh `firebase deploy`, sedangkan `.env` dipakai oleh aplikasi.
   Bila keduanya berbeda, Anda bisa yakin sudah deploy padahal aplikasi bicara ke proyek lain.

   ```bash
   firebase use                        # lihat proyek aktif untuk CLI
   # bandingkan dengan VITE_FIREBASE_PROJECT_ID di .env
   ```

### Deploy ke Cloudflare tapi yang muncul “Hello World”

Itu respons bawaan **template Worker** yang dibuat Cloudflare saat proyek dibuat di
dashboard — bukan aplikasi Anda. Penyebabnya: tidak ada entry point Worker yang
eksplisit, sehingga Cloudflare memakai skrip templatenya.

Sudah diperbaiki dengan `worker/index.ts` yang ditunjuk oleh `main` di `wrangler.jsonc`:

```jsonc
"main": "worker/index.ts",
"assets": { "directory": "./dist", "binding": "ASSETS", "not_found_handling": "single-page-application" }
```

Worker ini mendelegasikan seluruh permintaan ke binding `ASSETS`, jadi yang dilayani
adalah isi `dist/` apa pun isi template dashboard.

Bila masih muncul setelah push, periksa tiga hal di Cloudflare:

1. **Deploy command** = `npx wrangler deploy`, **Build command** = `npm run build`.
2. Di tab *Settings → Build* (Workers Builds), pastikan **Build output directory**
   memuat `dist` dan tidak ada konfigurasi entry point lain yang menimpa `wrangler.jsonc`.
3. Pastikan Anda membuka URL **production**, bukan preview/deployment lama.

Cek lokal sebelum push:

```bash
npm run build
npx wrangler deploy --dry-run --outdir=dist-wrangler
# pastikan yang muncul: index.js (worker) + "Read 31 files from the assets directory"
```

### Lobi berputar terus (“Menyiapkan lobi”) setelah reload

Ini bug yang sudah diperbaiki: `useRoom` hanya berlangganan bila `room.id` sudah
terisi, padahal `room` dimulai dari `null`, sehingga state ruangan tidak pernah bisa
dipulihkan dari ID di URL.

Sekarang `useRoom` menerima `roomIdFromRoute` dan menjadikannya sumber kebenaran untuk
berlangganan. Reload halaman, membuka tautan langsung, dan berpindah antar ruangan
semuanya memulihkan state dari Firestore. Regresi dijaga oleh `src/hooks/useRoom.test.ts`.

### Error `Expected type 'Firestore', but it was: a custom bound Firestore object`

Ini bug yang sudah diperbaiki: nilai Firebase pernah dibungkus `Proxy`, sedangkan SDK
memvalidasinya dengan `instanceof`. `src/lib/firebase.ts` kini mengekspor **getter fungsi**
(`getDb()`, `getFirebaseAuth()`, `getFns()`) yang mengembalikan instance asli.

Jangan membungkus nilai dari `firebase/*` dengan `Proxy`/`bind()`. Regresi ini dijaga oleh
`src/lib/firebase.test.ts`.

### Perubahan nama tidak tersimpan

Sama dengan kasus pertama — Firestore `users/{uid}` tidak dapat ditulis. Setelah rules
diterapkan, ubah nama sekali lagi agar dokumen profil terbentuk.

---

## Batasan yang diketahui

- **Belum ada AI/bot lawan komputer.** Semua kursi harus diisi pemain manusia.
- **Tidak ada voice/video chat atau chat teks antar pemain.** Komunikasi terjadi di luar aplikasi.
- **Tidak ada sistem pembayaran, ranking musiman, atau turnamen.**
- **Catur memakai `chess.js`** untuk validasi gerakan sesuai non-goal; reducer tetap milik
  proyek untuk mengelola turnamen state, riwayat, dan penentuan hasil.
- **Real-time sepenuhnya via listener Firestore** (`onSnapshot`). Latensi tipikal < 2 detik
  pada koneksi normal; tidak ada WebSocket server khusus.
- **Keputusan seri pada UNO** (mis. dua pemain sama-sama mau menang) tidak berlaku —
  pemenang adalah pemain yang pertama mengosongkan tangan.
- **Aturan Wild Draw Four diterapkan ketat di engine**: mencoba memainkannya sambil masih
  memegang kartu berwarna aktif akan ditolak dan langsung dikenai penalti 4 kartu. Tantangan
  (challenge) antar pemain tidak diimplementasikan karena engine sudah menjamin kebenarannya.
- **Daftar kata Find the Impostor** terbatas pada pool bawaan (`src/games/impostor/wordList.ts`).
  Bila habis, `createImpostorState` melempar error; gunakan `customWord` untuk melanjutkan.
- **Presence** memakai heartbeat 15 detik + `beforeunload`. Pemain yang tab-nya crash tanpa
  event penutupan baru ditandai offline setelah heartbeat berikutnya terlewat.
- **E2E membutuhkan emulator berjalan**; tidak dijalankan otomatis di lingkungan CI tanpa
  Firebase CLI dan proyek Firebase yang valid.
- **Biaya Firebase** di luar free tier (terutama Cloud Functions v2 yang membutuhkan Blaze)
  menjadi tanggung jawab operator.

---

## Lisensi

Proyek contoh untuk tujuan pembelajaran dan demonstrasi.
