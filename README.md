# InvoiceKu Pro v6.0 — Business Suite (release candidate)
Upgrade dari repository InvoiceKu Pro yang sudah digunakan, bukan deployment baru. Paket source lengkap untuk pengujian staging. Bahasa Indonesia, IDR, frontend statis (HTML/CSS/JavaScript), Supabase opsional, Netlify Functions untuk AI opsional. Tidak membutuhkan npm build.

## 1. Coba tanpa database (disarankan)
Ekstrak ZIP, buka terminal pada folder yang berisi index.html, lalu jalankan:
```sh
python -m http.server 8080
```
Buka http://localhost:8080, pilih **Jelajahi mode lokal**. Buat profil perusahaan, lalu gunakan data dummy. Mode lokal menyimpan data pada browser tersebut; jangan pakai data rahasia atau perangkat bersama. Menghapus penyimpanan browser menghapus data lokal. Data lokal tidak tersinkron atau bermigrasi otomatis ke Supabase. ExcelJS, jsPDF, Chart.js dan Supabase JS dimuat melalui CDN sehingga koneksi internet diperlukan.

## 2. Modul V3–V6
- V3 Smart Invoice: master pelanggan/produk, HPP, ongkir, cashback, administrasi, biaya langsung lain, profit per invoice, pembayaran bertahap, saldo, jatuh tempo.
- V4 Financial Suite: daftar piutang dan aging, pencatatan biaya, analisis hasil operasi, cash flow tercatat, ekspor Excel dan dashboard.
- V5 Business Operations: customer dan supplier, master PIC sales, sales order (pesanan customer), purchase order (pemesanan supplier) dengan status, surat jalan parsial berdasarkan sales order, satu invoice per surat jalan, dokumen PDF/Excel. Jumlah pengiriman tidak boleh melampaui jumlah order; pesanan dengan pengiriman dan barang invoice terkait dikunci. Tidak ada inventory/stock ledger atau rekonsiliasi 3-way matching.
- V6 Business Intelligence: analitik periode/customer/produk/PIC, temuan berbasis aturan, Excel dengan pemetaan kolom, validasi dan deteksi duplikat, workspace per perusahaan, aktivitas, arsip snapshot mingguan/bulanan, AI opsional melalui endpoint server.
- Fitur lama: invoice manual, tema, PDF/cetak, Excel template/master/bulk, riwayat, email/Google jika dikonfigurasi.

## 3. Upgrade dari Netlify/Supabase yang sudah live (PENTING)
**Jangan mengganti file di branch production langsung.** Paket sengaja berisi config.js kosong dan tidak mengakses website/database aktif.
1. Backup repo/source production dan data Supabase. Verifikasi cara restore sebelum perubahan.
2. Buat branch `v6-business-suite` dari branch produksi. Ekstrak semua file paket, salin ke root branch tersebut. Jangan hapus file produksi lain yang masih diperlukan tanpa review; cek diff terutama konfigurasi, aset, domain, redirect.
3. Buat project Supabase staging terpisah dengan data dummy. Untuk staging kosong jalankan `schema.sql` lalu `migrations/006_business.sql` berurutan di SQL Editor. Jika staging merupakan database dari V2/V3 dengan schema invoiceku_records yang sama, jalankan **hanya** `migrations/006_business.sql`. File 003_finance.sql disertakan untuk sejarah migrasi, tidak perlu dijalankan sebelum 006. Jangan menjalankan schema.sql V3 pada database V6.
4. Migrasi 006 menambah company_id dan tipe record; record lama tetap berada pada perusahaan utama (company_id NULL), tidak dihapus/ditulis ulang. Index nomor unik menjadi per perusahaan; RLS tetap per pemilik; trigger link dokumen dan tabel audit ditambahkan. Migrasi harus diverifikasi pada staging karena belum dieksekusi pada PostgreSQL/Supabase nyata ketika paket ini dibuat. Periksa jumlah record, constraint, RLS dan data lama.
5. Isi config.js menggunakan URL dan publishable key/legacy anon key **staging**. Jangan pernah memasukkan service_role key, database password, OpenAI API key atau secret lainnya ke file frontend.
```js
window.INVOICEKU_CONFIG = {url:"https://PROJECT.supabase.co",key:"sb_publishable_..."};
```
6. Hubungkan branch ke Netlify staging/deploy preview yang tidak menimpa site production. Base directory root, build command kosong, publish directory `.`, functions directory `netlify/functions`. Konfigurasi ada dalam netlify.toml. Deploy via Git integration agar fungsi AI tersedia; upload manual file statis hanya untuk mode lokal/front-end.
7. Atur Supabase Authentication Site URL dan allowed Redirect URLs untuk origin pengujian tersebut; aktifkan email sesuai kebutuhan. Google memerlukan provider OAuth dan callback yang benar. Sesuaikan CSP jika domain API Supabase bukan *.supabase.co.
8. Uji dua akun terpisah (email/Google/reset), akses silang via API, migrasi record lama, dua perusahaan dalam akun sama, pengiriman konkuren, pembaruan dua tab, audit server, dan ekspor, termasuk desktop/mobile. Baca TEST_REPORT.md.
9. Setelah seluruh staging lulus, buat backup terbaru production, jalankan migration 006 dalam jadwal aman, baru merge/release branch dengan config.js production asli yang benar. Pastikan domain dan login tetap sama. Jangan deploy konfigurasi staging/blank ke production. Rollback frontend saja tidak otomatis membatalkan migrasi database; siapkan rencana restore/kompatibilitas.

## 4. Alur transaksi dan laporan
- Isi profil perusahaan terlebih dahulu. Buat pelanggan, produk berisi harga jual/beli, supplier dan PIC.
- Sales order → surat jalan (sebagian/penuh) → buat invoice dari surat jalan. Perintah generate invoice membuat draft/kaitan; simpan invoice. Item terkait terkunci, biaya langsung dan data invoice lainnya dapat diisi.
- Purchase order terpisah untuk permintaan pembelian ke supplier. Status purchase order dicatat manual; tidak otomatis mengubah stok, HPP, hutang, atau kas.
- Input pembayaran dari menu Pembayaran. Status dan piutang berdasarkan pembayaran tercatat; koreksi melalui pembatalan catatan pembayaran. Invoice dengan pembayaran tidak boleh langsung dihapus.
- Catat harga beli dan biaya langsung invoice agar profit diketahui. Invoice lama yang belum punya HPP ditandai tidak lengkap, tidak diasumsikan modal nol.
- Catat kas keluar yang benar-benar dibayar dalam menu Biaya, termasuk 'Kas pembelian / biaya langsung' (tidak dihitung lagi sebagai biaya operasional). Hasil operasi = margin invoice terdata dikurangi biaya operasional, dengan indikator kelengkapan. Laporan kas hanya pembayaran invoice yang dicatat dan kas keluar bertanggal, bukan saldo bank. Penjualan dan kas tidak sama.
- Smart Excel Import: pilih .xlsx maksimal 5 MB, pilih sheet dan rentang/header, petakan tanggal, nomor, deskripsi, qty, harga, biaya, dll. Preview sebelum simpan. Nomor sama menggabungkan item; metadata harus konsisten. Duplicates terhadap perusahaan aktif ditolak; tanggal dan nilai divalidasi. Maksimal 1000 baris dan 100 invoice setiap batch. Workbook dengan beberapa tabel/total perlu dipilih dan dipetakan per tabel; tidak ada parsing otomatis semua worksheet Excel BAS. Tidak mengimpor pembayaran historis yang tanggal/nominalnya belum jelas.
- Pilih Perusahaan untuk memisahkan workspace dan pengaturan; data lama tetap perusahaan utama. Satu akun pemilik, bukan akses tim/RBAC. PIC adalah master penanggung jawab penjualan, bukan akun login tambahan.
- Snapshot laporan: atur mingguan/bulanan per workspace. Dibuat untuk periode terakhir yang sudah selesai pada saat workspace dibuka atau aktif. Tidak berjalan saat aplikasi ditutup; tidak mengirim email; tidak merekonstruksi semua periode lampau. Snapshot tidak otomatis diperbarui setelah koreksi transaksi.
- Aktivitas lokal adalah histori browser; untuk cloud, migration 006 membuat audit metadata server (aksi, waktu, ID, jenis, pemilik, company), bukan log perubahan seluruh isi dokumen.

## 5. AI opsional
Temuan otomatis berbasis aturan tetap bekerja tanpa AI dan tanpa biaya layanan. Tombol AI generatif memanggil `/.netlify/functions/business-insights` dan memerlukan login Supabase serta server env berikut:
- SUPABASE_URL: project cloud yang dipakai.
- SUPABASE_PUBLISHABLE_KEY: publishable/anon key project yang sama.
- OPENAI_API_KEY: secret, hanya di environment Netlify Functions.
- OPENAI_MODEL: model yang tersedia untuk akun API.
- AI_ALLOWED_USER_IDS: daftar UUID akun Supabase yang diizinkan, dipisahkan koma.
Tidak aktif jika salah satu konfigurasi belum tersedia. Endpoint melakukan validasi token, allowlist dan validasi payload 13 metrik numerik. Nama pelanggan, item, dokumen dan data identitas bisnis tidak dikirim; agregat bisnis tetap merupakan informasi yang perlu dipertimbangkan privasinya. Rate limit lokal 1 permintaan/menit per akun per instance, bukan kuota global; atur anggaran, quota dan pengendalian biaya sebelum aktivasi. Provider AI tidak diuji dengan kredensial nyata.

## 6. Pengujian dan batasan
```sh
node core.test.cjs
node ai.test.mjs
```
Node 20+ disarankan. TEST_REPORT.md berisi bukti pengujian yang benar-benar dilakukan. Aplikasi bukan sistem akuntansi formal/double-entry, e-Faktur, payment gateway, pengelola stok, atau perangkat audit bersertifikat. Pajak, reimbursement, diskon, HPP dan biaya bergantung pada input. Uji nominal dan kebijakan perusahaan sebelum penggunaan data asli. Perlu staging UAT, review keamanan, konfigurasi cloud, dan pengujian pemulihan sebelum production.
