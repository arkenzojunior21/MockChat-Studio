# MOCKCHAT STUDIO

Studio lokal untuk membuat chat, postingan, panggilan, dan data contoh. Buka [beranda](http://127.0.0.1:4173/), [akun](http://127.0.0.1:4173/login), atau [paket Premium](http://127.0.0.1:4173/pricing).

## Menjalankan

Gunakan Node.js 22.13 atau lebih baru dan Chrome untuk pengujian browser.

```sh
npm ci
npm start
```

Server mendengarkan di 127.0.0.1. Dalam mode biasa, aset publik yang belum ada dapat diambil dari situs sumber. Atur `MOCKCHAT_OFFLINE=1` untuk menyajikan hanya isi arsip. Aset pihak ketiga yang dirujuk browser dapat memerlukan internet.

Untuk pratinjau lewat jaringan lokal, atur `MOCKCHAT_HOST` ke IP antarmuka LAN dan `MOCKCHAT_PUBLIC_URL` ke alamat yang dibuka perangkat, misalnya `http://192.168.1.20:4173`. Untuk domain HTTPS, tempatkan server di belakang reverse proxy yang mempertahankan header Host, dan atur `MOCKCHAT_PUBLIC_URL` ke origin HTTPS domain tersebut.

## Pratinjau lewat Dev Tunnels

Untuk membagikan pratinjau lokal, tambahkan `MOCKCHAT_DEV_TUNNEL_URL=https://contoh-4173.asse.devtunnels.ms` ke file `.env` di folder proyek. Gunakan alamat HTTPS persis dari panel Ports dan mulai ulang server setelah alamat berubah. Akses lokal tetap di `http://127.0.0.1:4173`. Browser menggunakan sesi terpisah untuk setiap alamat. Batasi akses tunnel ke penguji karena pratinjau memakai database lokal. Hapus pengaturan setelah pengujian dan hentikan tunnel.

Pengaturan ini hanya aktif saat aplikasi terikat ke 127.0.0.1 di luar produksi tanpa `MOCKCHAT_PUBLIC_URL`.

## Produksi dengan Docker Compose

1. Siapkan satu host dengan Docker Compose, arahkan DNS domain ke host, lalu buka port 80 dan 443 untuk Caddy. Jangan publikasikan port aplikasi 4173.
2. Simpan `DOMAIN=studio.example.com` di .env lokal dan ganti nilainya dengan nama domain sendiri tanpa skema atau path. Jangan masukkan .env ke Git.
3. Jalankan `docker compose config --quiet`, lalu `docker compose up -d --build`. Periksa `docker compose ps` dan buka `https://studio.example.com/healthz` di domain yang dipakai. Respons yang diharapkan adalah `ok`.
4. Uji daftar, keluar, masuk, pemulihan, dan unduhan dari domain. Ulangi setelah restart untuk memeriksa persistensi. Cadangkan volume studio_data saat aplikasi berhenti, termasuk file SQLite dan inbox. Uji pemulihan pada instalasi terpisah. Jangan gunakan `down -v` untuk pembaruan.
5. Sebelum peluncuran, tinjau kebijakan privasi, ketentuan, lisensi aset, harga, dan alamat dukungan. Pantau ruang penyimpanan dan batasi trafik di proxy sesuai kapasitas mesin.

Produksi memakai arsip lokal dan menonaktifkan pembayaran secara bawaan. Gunakan satu instans aplikasi dengan volume persisten. Bila tanpa Docker, tetapkan `NODE_ENV=production`, `MOCKCHAT_PUBLIC_URL` berupa origin HTTPS, `MOCKCHAT_DATA_DIR`, `MOCKCHAT_SUPPORT_DIR`, serta `MOCKCHAT_CHROME_PATH` untuk Chromium. Aktifkan `MOCKCHAT_TRUST_PROXY=1` hanya bila proxy tepercaya menimpa X-Real-IP dan klien tidak dapat mengakses aplikasi secara langsung.

Login Google opsional. Daftarkan OAuth web client dengan callback `https://studio.example.com/auth/google/callback` sesuai domain, lalu atur `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` pada server. Jalankan ulang Compose setelah mengubah konfigurasi. Akun Google terpisah dari akun kata sandi meskipun email sama. Identitas Google memakai subject yang sudah diverifikasi. Gunakan tombol Google untuk masuk kembali.

## Akun dan pembayaran

Daftar dengan nama pengguna atau email dan kata sandi untuk instalasi MOCKCHAT STUDIO. Email yang dipakai sebagai nama masuk tidak diverifikasi melalui email. Simpan kode pemulihan yang ditampilkan satu kali. Menggunakan kode tersebut untuk mengganti kata sandi akan membatalkan sesi lama dan menghasilkan kode pengganti. SQLite menyimpan akun, sesi, status paket, dan data generator yang mendukung sinkronisasi. `MOCKCHAT_DATA_DIR` mengatur direktori database. Default Windows berada di LocalAppData/MOCKCHAT STUDIO/app.

Paket berharga US$29.99 untuk satu tahun. Tombol **Pilih Premium** membuka checkout lokal dan mengarahkan pengguna yang belum masuk ke halaman login. Dalam pengembangan, checkout menampilkan simulasi dan menyimpan hak akses uji terpisah dari transaksi live.

| Mode | Konfigurasi server |
| --- | --- |
| Simulasi lokal | `MOCKCHAT_PAYMENT_MODE=local` (hanya pengembangan). Aktivasi uji tanpa akun penyedia. |
| Sandbox penyedia | `MOCKCHAT_PAYMENT_MODE=test`. Isi `RAZORPAY_KEY_ID` dan `RAZORPAY_KEY_SECRET` dari merchant uji, atau `NOWPAYMENTS_API_KEY` dari sandbox NOWPayments. |
| Pembayaran sungguhan | `MOCKCHAT_PAYMENT_MODE=live` dan kredensial merchant produksi. Gunakan setelah pengujian sandbox serta verifikasi dukungan mata uang akun merchant. |

Atur variabel lewat lingkungan proses server. Checkout penyedia membuka halaman pembayaran yang dihosting penyedia. Pengguna kembali ke halaman transaksi untuk memeriksa status melalui API. Untuk kripto, masukkan ID pembayaran dari NOWPayments. Aktivasi menyimpan masa berlaku setelah server memverifikasi transaksi. Email transaksional dan konfirmasi otomatis melalui webhook belum tersedia.

## Generator, blog, dan dukungan

- Generator identitas menghormati opsi formulir lokal dan mengisi templat hasil serta ekspor. Nama dan data dibuat secara sintetis. Gambar profil berasal dari templat arsip.
- Generator telepon melayani pilihan negara, panjang digit, jumlah, dan unduhan TXT. Pola 218 negara berasal dari sampel publik. Pilihan Korea Utara belum mempunyai pola yang terverifikasi.
- Pencarian blog mencakup judul, ringkasan, alamat, dan isi artikel lokal.
- Formulir kontak dan feedback menyimpan kiriman di inbox lokal. Lokasinya dapat diatur dengan `MOCKCHAT_SUPPORT_DIR`. Pengiriman email memerlukan layanan eksternal.
- Untuk memberi akun lokal peran editor, jalankan `npm run editor -- NAMA_PENGGUNA` pada instalasi yang menyimpan akun tersebut. [Redaksi](http://127.0.0.1:4173/studio-admin) mendukung draf, penerbitan artikel studio, moderasi komentar pada artikel studio, dan pembacaan inbox dukungan. Artikel terbit muncul di blog dan hasil pencarian.

## Arsip dan verifikasi

- `npm test` memeriksa arsip 3.603 jalur, pencarian blog, generator identitas, formulir, dan alur akun.
- `npm run test:journey` menjalankan server uji terpisah, lalu memeriksa checkout simulasi, login, branding, ekspor identitas, gambar Premium, dan rekaman WebM melalui Chrome.
- `npm run test:browser` memeriksa halaman utama tiap generator dan contoh ekspor pada server yang sedang berjalan. `MOCKCHAT_TEST_URL` dapat menunjuk ke port pengujian lokal tersendiri.
- `npm run capture` dan `npm run pack` melengkapi arsip. `npm run refresh` mengambil ulang data sebelum mengemas perubahan. Sumber yang mengembalikan 404 dilaporkan oleh penelusur.
