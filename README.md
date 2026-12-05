# InvoiceKu Pro
Aplikasi web statis untuk invoice, Excel, pelanggan, produk, pembayaran, laporan dan profil perusahaan. Tidak membutuhkan npm atau build. Bahasa Indonesia, mata uang IDR.

## 1. Coba langsung (mode lokal)
Ekstrak ZIP. Jalankan folder ini dengan VS Code Live Server atau `python -m http.server 8080`, buka http://localhost:8080. Pilih **Coba mode lokal**. Isi profil perusahaan dahulu. Mode lokal memakai localStorage dan tidak memerlukan Supabase. Jangan gunakan di perangkat bersama untuk data rahasia. Menghapus data browser dapat menghilangkan semua data lokal. Mode lokal tidak otomatis bermigrasi ke cloud. Library ExcelJS, Supabase, jsPDF, AutoTable dan Chart.js dimuat dari CDN (internet diperlukan).

## 2. Siapkan Supabase (multi-user)
1. Buat akun/project di https://supabase.com/dashboard . Simpan password database secara aman.
2. Buka SQL Editor, New query, salin seluruh `database/schema.sql`, lalu Run. Tabel `invoiceku_records` menyimpan invoice, pelanggan, produk, profil sebagai JSONB per pengguna. RLS membatasi SELECT/INSERT/UPDATE/DELETE berdasarkan `auth.uid()`. Nomor invoice unik per akun, termasuk kapitalisasi. Versi record mencegah penimpaan perubahan pada tab lain secara tidak sengaja.
3. Buka Project Settings / API Keys (atau Connect pada dashboard). Ambil Project URL dan **publishable key** (atau legacy anon key). Jangan gunakan secret key, service_role, password database atau private credentials di frontend.
4. Edit `config.js`:
```js
window.INVOICEKU_CONFIG = { url: "https://PROJECT.supabase.co", key: "sb_publishable_..." };
```
5. Authentication > Providers: aktifkan Email. Disarankan mengaktifkan konfirmasi email. Untuk penggunaan nyata siapkan SMTP sendiri sesuai dokumentasi Supabase dan rate limits. Tidak ada Google OAuth pada versi ini.
6. Authentication > URL Configuration: Site URL = alamat Netlify final, Redirect URLs = alamat Netlify final dengan `/`, serta `http://localhost:8080/` bila dipakai untuk tes. Pastikan sesuai origin yang dipakai. Tautan reset password memakai URL ini.
7. Untuk project dengan domain Supabase khusus, sesuaikan `connect-src` pada Content-Security-Policy di `netlify.toml`.

## 3. Deploy Netlify
Opsi manual: https://app.netlify.com/drop , login lalu drag folder hasil ekstrak yang berisi `index.html` langsung. Untuk mode cloud, isi config.js sebelum upload. Jika URL baru diketahui setelah deploy, atur URL tersebut di Supabase lalu ulangi deploy bila perlu.
Opsi GitHub: buat repo, upload semua isi folder, hubungkan melalui Netlify Add new project / Import existing project. Branch main, base directory kosong, build command kosong, publish directory `.`. `netlify.toml` sudah tersedia. Jangan commit secret/service_role key. Publishable/anon key memang bersifat publik; RLS wajib aktif.

## 4. Alur penggunaan
- Pengaturan: isi identitas, rekening, logo (PNG/JPEG <= 200 KB), prefix nomor, TOP, template default.
- Pelanggan / Produk: tambah manual atau unduh template Excel lalu isi dan impor. Impor menambahkan entri baru; bukan upsert.
- Buat invoice: pilih pelanggan, produk, tambah baris, tanggal, diskon dan pajak manual, pilih tema. Preview langsung, simpan, unduh Excel/PDF atau cetak. Nomor otomatis berdasarkan bulan dan prefix; jika dua sesi memilih nomor sama, database menolak duplikat. Ubah nomor atau muat ulang.
- Bulk invoice: unduh template, hapus data contoh, isi satu baris per barang. Nomor sama menggabungkan baris. Metadata untuk nomor yang sama harus sama. Tanggal format YYYY-MM-DD (teks atau tanggal Excel), harga numerik. Validasi, preview, lalu simpan sekaligus atau unduh workbook dengan satu sheet per invoice. Maksimum 100 invoice/1000 baris/5 MB. Isi profil sebelum bulk. Excel .xlsx saja.
- Riwayat: cari nomor/nama, filter status, buka untuk edit atau hapus, ekspor.
- Pembayaran: input nominal sebagian/penuh dan referensi, batalkan catatan jika salah. Status dihitung otomatis. Penghapusan invoice juga menghapus catatan pembayarannya.
- Laporan: filter tanggal invoice, rekap tagihan dan pembayaran kumulatif, piutang, aging berdasarkan hari lewat jatuh tempo. Ekspor workbook Ringkasan, Rekap invoice, Pembayaran, Umur piutang. Bukan laporan laba rugi atau arus kas resmi.

## 5. Formula dan batasan
Subtotal = SUM(ROUND(qty * harga,2)); diskon dihitung atas subtotal, pajak atas subtotal setelah diskon; total = subtotal - diskon + pajak; saldo = total - pembayaran. Persentase pajak ditentukan pengguna, bukan mesin pajak resmi. Excel menggunakan formula aktif dengan hasil cache; pembayaran merupakan nilai tercatat. PDF memakai font Helvetica bawaan, sehingga beberapa aksara non-Latin mungkin tidak tampil; gunakan cetak browser bila diperlukan. Laporan aging/status adalah snapshot pada saat ekspor. Aplikasi bukan e-Faktur, payment gateway, atau Microsoft Excel Add-in. Tidak ada audit trail permanen, peran tim, migrasi mode lokal otomatis, atau backup terjadwal. Untuk produksi lakukan pengujian RLS, autentikasi, backup, pemulihan, dan review keamanan independen.

## 6. Checklist pengujian sebelum produksi
- Buat dua akun berbeda, pastikan masing-masing hanya melihat data sendiri; coba akses record akun lain lewat API (harus ditolak/0 rows).
- Uji register, email confirmation, login, logout, reset password.
- Buat invoice 2 x Rp100.000 + 1 x Rp50.000, diskon 5%, pajak 10%: total Rp261.250. Catat pembayaran Rp100.000, sisa Rp161.250. Buka Excel, ubah qty dan lihat formula.
- Uji file impor valid, header salah, nomor duplikat, tanggal salah, metadata berbeda. Uji PDF panjang dan logo.
- Uji reload dan perangkat lain dengan akun sama, konflik edit dua tab, filter laporan, mobile, dan export sebelum penggunaan bisnis.
