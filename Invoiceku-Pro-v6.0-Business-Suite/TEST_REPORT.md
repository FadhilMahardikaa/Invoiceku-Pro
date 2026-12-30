# InvoiceKu Pro V6.0 — Laporan pengujian
Tanggal: 30 Desember 2026. Build release candidate. Pengujian menggunakan mode lokal dan data sintetis/skenario demonstrasi saja, bukan data customer sebenarnya. Website production Netlify dan database production tidak diubah.

## A. Pengujian langsung di browser
| Alur | Hasil teramati |
|---|---|
| Login mode lokal, profil perusahaan, master produk, customer, PIC | Bisa membuka dan menyimpan data |
| Sales order 163 unit × Rp40.000 | Rp6.520.000 |
| Surat jalan pertama 100 unit, kedua 63 unit | Status sebagian → terkirim |
| Invoice dari surat jalan pertama | Rp4.000.000, modal dan biaya langsung Rp3.400.000, margin Rp600.000 (15%) |
| Pembayaran sebagian Rp1.500.000 | Piutang tersisa Rp2.500.000 |
| Supplier & purchase order 163 unit × Rp33.000 | Rp5.379.000, status dipesan |
| Biaya operasional Rp50.000 | Hasil operasi terdata Rp550.000; kas masuk Rp1.500.000, kas keluar Rp50.000, neto Rp1.450.000 |
| Customer/product/PIC analytics | Revenue Rp4.000.000, margin customer/PIC Rp600.000, margin barang sebelum biaya langsung Rp700.000 |
| Multi-company | Perusahaan B kosong; kembali ke perusahaan utama, invoice awal tetap ada |
| Activity log lokal | Perubahan dan pembaruan invoice terekam |
| Excel impor dengan baris sengaja tidak valid | File dibaca dan kolom terpetakan, kesalahan nilai penjualan terdeteksi, penyimpanan ditolak |
| Otomatisasi laporan | Snapshot bulan sebelumnya (November 2026) dan minggu sebelumnya (21–27 Desember 2026) dibuat; periksa lagi tanpa duplikat |
| Ekspor invoice PDF | File hasil unduhan dibuka/diinspeksi; 1 halaman, ID invoice ada, HPP tidak ditampilkan |
| Ekspor invoice Excel | File hasil unduhan dibuka/diinspeksi; 1 sheet, 6 formula |
| Ekspor laporan keuangan Excel | File hasil unduhan dibuka/diinspeksi; 4 sheet, angka uji sesuai |

Angka tersebut mengikuti input demo, bukan data keuangan pengguna. Impor Excel yang valid diuji melalui unit test (pengelompokan invoice, harga, biaya, perhitungan total). Tidak dilakukan impor browser terhadap workbook BAS riil.

## B. Pengujian otomatis
- `node core.test.cjs`: 82 assertion lulus, termasuk perhitungan invoice/biaya/margin/aging/cashflow, validasi input, HTML escaping, template DOM (smoke), order dan overshipment, isolasi scope, import mapping, grouping, duplikat, analitik, periode snapshot.
- `node ai.test.mjs`: 8 assertion lulus, termasuk schema agregat, penolakan field yang tidak diterima, tipe/angka tidak valid, metode HTTP, dan respons 503 (AI belum dikonfigurasi). Tidak ada panggilan API eksternal.
- Pemeriksaan sintaks JavaScript: seluruh modul .js/.mjs lulus.
- Total 90 assertion otomatis, di samping pengujian alur browser. Ini bukan ukuran persentase coverage atau sertifikasi bebas bug.

## C. Belum diuji pada cloud
- Supabase/PostgreSQL live atau staging, eksekusi migration 006, akses RLS dua akun melalui API dan audit DB, autentikasi email/Google/reset, migrasi database lama, konflik konkuren.
- Netlify Functions terdeploy, panggilan model aktual (memerlukan kredensial server), batas biaya/global rate limit.
- Mobile lintas perangkat, uji beban, aksesibilitas komprehensif, pemulihan backup.
- Otomatisasi laporan bekerja saat browser/app aktif, bukan cron server saat ditutup. Tidak ada pengiriman email. PIC belum memiliki hak akses akun terpisah.
- Laporan keuangan operasional, bukan standar akuntansi formal. Pembelian belum mengelola stok atau otomatis mencatat hutang/kas.
- Sebelum production, selesaikan checklist staging di README.md. Jangan menimpa config.js produksi dengan config staging kosong.
