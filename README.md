# BEYOND 2027 - The Silver Future | Official Lucky Draw

**Swiss-Belhotel Waterfront Makassar - New Year's Eve Party (31 Desember 2026)**

Aplikasi Lucky Draw & Doorprize Dual-Screen berbasis **Next.js 14 (App Router, TypeScript), Tailwind CSS, Framer Motion, GSAP, Three.js, dan SheetJS (`xlsx`)**.

## Fitur Utama

- **Fokus Data Minimal**: Hanya memakai **Nomor Kamar** untuk peserta undian serta **Nama Hadiah + Gambar** untuk hadiah (tanpa nama tamu, kode tiket, nomor meja, atau kategori VIP/Reguler).
- **Import Excel / CSV Offline (`.xls`, `.xlsx`, `.csv`)**: Membaca langsung *Room Status Report* hotel di browser operator, membuang kamar kosong secara otomatis (dan langsung membuang kolom nama tamu sehingga tidak pernah disimpan), lalu menampilkan preview sebelum diterapkan.
- **Pengecualian Kamar Permanen**:
  - **Kamar Compliment Artis**: `1711`, `1719`, `1723`, `1726`
  - **Kamar BB**: `506`, `510`, `202`, `205`, `1632`, `1811`, `1911`, `1932`, `2100`, `2001`
  - Normalisasi nomor kamar otomatis (`0202` -> `202`, `0506` -> `506`, `1711.0` -> `1711`) dan dapat dikelola langsung dari `/operator`.
- **Anti Menang Ganda**: Kamar yang sudah dikonfirmasi menang (`WON`) otomatis terkunci permanen dari undian berikutnya dan tetap dipertahankan meskipun file Excel di-import ulang.
- **Login Operator Server-Side**: Proteksi `/operator` dengan cookie sesi `HttpOnly` bertanda tangan HMAC-SHA256, `scrypt` password hash, rate limit login, dan Edge Middleware. Layar `/stage` tetap publik tanpa login agar proyektor/LED langsung dibuka.
- **Sinkronisasi 2 Layar Tanpa Server (`BroadcastChannel`)**: Perubahan dari `/operator` langsung tampil real-time di `/stage` meski Wi-Fi ballroom offline.

## Setup PIN Operator (`.env.local`)

1. Salin `.env.example` menjadi `.env.local`.
2. Buat hash PIN (4 sampai 12 digit angka) dan secret sesi:
   ```bash
   node scripts/hash-password.mjs "2027"
   ```
3. Tempel hasil `OPERATOR_PIN_HASH` dan `AUTH_SECRET` ke `.env.local`.
4. Untuk penggunaan lokal di hari-H (`http://localhost:3000`), biarkan `COOKIE_SECURE=false`. Set `COOKIE_SECURE=true` jika sudah di belakang HTTPS.

## Cara Menjalankan di Lokal

```bash
npm install
npm run dev
```

## Cara Menjalankan di Hari-H (Production Build)

```bash
npm run build
npm run start
```

1. Buka `http://localhost:3000/stage` di browser, geser ke layar proyektor/LED (HDMI extended), lalu tekan `F11` (fullscreen).
2. Buka `http://localhost:3000/operator` di laptop operator, login menggunakan kredensial `.env.local`, upload file `Room Status Report (.xls)` serta gambar hadiah.
