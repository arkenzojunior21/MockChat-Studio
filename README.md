# MockChat Studio

Salinan lokal halaman publik Fake Detail. Paket menyertakan HTML, CSS, JavaScript, gambar, font, dan artikel blog. Server mempertahankan URL halaman dan mengarahkan referensi aset Fake Detail ke alamat lokal.

## Menjalankan

Gunakan Node.js 22 atau lebih baru. Jalankan `npm start` dari direktori proyek, lalu buka [MockChat Studio](http://127.0.0.1:4173/). Proyek memakai modul bawaan Node.js.

Untuk menjalankan server hanya dari arsip yang disertakan, gunakan PowerShell berikut.

```powershell
$env:MOCKCHAT_OFFLINE = '1'
npm start
```

Dalam mode biasa, server mengambil aset publik yang belum tersedia saat pertama dibutuhkan dan menyimpannya dalam `.site-cache/`. Layanan pihak ketiga yang dipanggil langsung oleh browser mengikuti konfigurasi halaman asal.

## Cakupan

`routes.json` memuat 3.603 jalur unik dari sitemap dalam 13 bahasa. Arsip juga menyertakan halaman blog yang ditemukan lewat navigasi. Pencarian blog lokal mencocokkan kata pada judul, ringkasan, dan alamat artikel.

Generator memakai kode frontend publik. Generator nomor telepon juga memiliki endpoint POST lokal untuk pilihan negara, kode panggilan, panjang digit, dan jumlah hasil. Pola di `phone-formats.json` berasal dari sampel keluaran publik. Pengiriman feedback, checkout Razorpay, dan aktivasi akun premium masih memerlukan implementasi dan konfigurasi layanan tersendiri.

## Daftar pekerjaan

- [ ] Implementasikan generator identitas lokal. Uji tombol Generate dengan pilihan nama, negara, gender, dan rentang usia. Cocokkan data yang tampil dengan hasil unduhan gambar, JSON, dan CSV.

## Arsip dan verifikasi

- `npm test` memeriksa checksum blok, batas setiap berkas, judul semua halaman sitemap, serta indeks pencarian blog.
- `npm run capture` menelusuri sitemap dan referensi aset untuk melengkapi arsip dari halaman publik yang tersedia. Perintah ini melaporkan URL sumber yang gagal dimuat.
- `npm run pack` menambahkan hasil pengambilan dari `.site-cache/` ke blok Brotli di `site/`. Indeks memetakan hash SHA-256 jalur URL ke blok, posisi awal, dan panjang respons.
