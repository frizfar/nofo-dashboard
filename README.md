# NOFO Internal Management System

Aplikasi web Fase 4 Basis Data (PHP + PostgreSQL).
Proses bisnis utama: **Pengelolaan Proyek Pengadaan**
(Proyek → Item → Sampel QC → Deal, semua perubahan tercatat di Riwayat Proyek).

## Struktur folder

```
nofo/
├── config/db.php          koneksi database (host, port, nama database, user, password)
├── includes/auth.php      sesi login, token CSRF, hak akses per jabatan (HAK_AKSES)
├── includes/sesi_db.php   sesi login di database (khusus Vercel)
├── api/index.php          satu pintu masuk semua request API (dan halaman utama di Vercel)
├── aksi/                  isi tiap endpoint: baca & simpan data (CRUD)
├── assets/css, assets/js  tampilan & interaksi dashboard dan halaman login
├── database/nofo.sql      skrip database: tabel, aturan bisnis, data awal
├── database/nofo_uji_aturan.sql   uji aturan (sengaja error)
├── setup.php              setup database sekali klik (hanya dari localhost, hanya kalau database kosong)
├── cek_koneksi.php        halaman cek setup
├── login.php / logout.php
├── index.php              dashboard (wajib login)
└── vercel.json, package.json   pengaturan deploy Vercel
```

## Data awal & akun demo

Semua data awal **fiktif** (nama mitra, nomor WA, dan nama anggota tim bukan data asli).

| Username | Jabatan | Username | Jabatan |
|---|---|---|---|
| `arya.ceo` | CEO | `hana.cto` | CTO |
| `bella.coo` | COO | `indra.tim` | Anggota |
| `citra.cmo` | CMO | `kirana.tim` | Anggota |
| `gilang.cfo` | CFO | | |

Password awal dibagikan terpisah oleh tim.

## Cara menjalankan

1. **Taruh folder** `nofo` di `C:\xampp\htdocs\`.
2. **Cek konfigurasi** di `config/db.php` (password PostgreSQL, nama database).
3. **Nyalakan Apache** dari XAMPP Control Panel. Extension `pgsql` di `php.ini` harus aktif.
4. **Siapkan database**, pilih salah satu:
   - Buka **http://localhost/nofo/setup.php** lalu klik **Jalankan setup**, atau
   - lewat DBeaver: jalankan `CREATE DATABASE nofo_fase4;`, pindah koneksi ke `nofo_fase4`,
     buka `database/nofo.sql`, jalankan semua dengan **Alt+X**.
5. Buka **http://localhost/nofo/cek_koneksi.php**. Kalau semua baris ✓, buka **http://localhost/nofo/**.

## Deploy online (Vercel + Supabase)

1. **Supabase**: buat project (region Southeast Asia / Singapore). Buka **SQL Editor**, tempel seluruh
   isi `database/nofo.sql`, klik **Run**. Bagian 5b otomatis menutup akses Data API Supabase ke tabel.
2. Di Supabase klik **Connect** → bagian **Session pooler** (IPv4) → catat host, port, user.
3. **GitHub**: upload seluruh isi folder ini ke repository.
4. **Vercel**: Add New → Project → import repository → isi **Environment Variables**:

   | Nama | Isi |
   |---|---|
   | `DB_HOST` | host session pooler, contoh `aws-1-ap-southeast-1.pooler.supabase.com` |
   | `DB_PORT` | `5432` |
   | `DB_NAME` | `postgres` |
   | `DB_USER` | `postgres.<project-ref>` |
   | `DB_PASS` | password database Supabase |
   | `DB_SSLMODE` | `require` |
   | `NOFO_SESI_DB` | `1` |

   Lalu klik **Deploy**. PHP dijalankan runtime komunitas `vercel-php@0.9.0` (PHP 8.5), region `sin1`.
5. **Kembali ke data awal** kapan saja: jalankan ulang `database/nofo.sql` di SQL Editor Supabase.

## API

Semua endpoint dipanggil lewat satu file: `api/index.php?ep=<nama>` (contoh `api/index.php?ep=data`),
isinya ada di folder `aksi/`. Satu pintu ini dipakai karena di Vercel setiap file PHP di `api/`
dihitung satu fungsi serverless, dan paket gratis dibatasi 12 fungsi.

Semua endpoint wajib login. Endpoint simpan memakai POST + JSON + header `X-CSRF-Token`,
dan dijalankan dalam **satu transaksi**: kalau satu langkah ditolak, semua dibatalkan.
Riwayat proyek ditulis otomatis oleh trigger database (aplikasi hanya mengirim siapa & alasannya).

| Endpoint | Hak (jabatan) | Fungsi |
|---|---|---|
| `data` (GET) | semua | Semua data dashboard; kas hanya untuk CEO/CFO |
| `proyek_tambah` | CEO, COO, CMO, CFO | Proyek baru + item (status awal Approach) |
| `proyek_revisi` | CEO, COO, CMO, CFO | Revisi nama, PIC, tanggal dibuat, tanggal MoU |
| `item_simpan` | CEO, COO, CMO, CFO | Tambah / ubah / hapus item proyek |
| `proyek_status` | CEO, COO, CMO, CFO | Ubah status: kirim sampel, Deal, Sampel Gagal, Belum Deal, buka ulang |
| `sampel_tambah` | CEO, COO | Sampel QC baru |
| `sampel_hasil` | CEO, COO | Isi hasil QC (Lolos / Tidak Lolos) |
| `mitra_simpan` | klien: CEO, COO, CMO, CFO · supplier: CEO, COO | Tambah / ubah mitra |
| `mitra_tandai` | sama dengan di atas | Tandai mitra sebagai klien / supplier juga |
| `mitra_hapus` | CEO, COO, CMO, CFO | Hapus klien |
| `produk_simpan`, `produk_hapus` | CEO, COO | Katalog produk supplier |
| `komoditas_tambah` | CEO, COO | Master komoditas |
| `kas_tambah` | CEO, CFO | Transaksi kas (pemasukan / pengeluaran) |
| `anggota_simpan`, `anggota_reset` | CTO | Akun anggota tim & reset password |

Balasan: `{"ok": true, "pesan": "..."}` atau `{"ok": false, "error": "..."}` dengan kode HTTP
400 (isian salah), 401 (belum login), 403 (tidak punya hak / token salah), 409 (ditolak aturan bisnis).

## Keamanan

- Semua query memakai `pg_query_params()` dengan parameter `$1, $2, ...` (prepared statement).
- Password akun disimpan sebagai hash bcrypt (`password_hash` / `password_verify`); hash tidak pernah dikirim ke browser.
- Login: hanya akun berstatus Aktif; salah password 5 kali berturut-turut membuat form terkunci 60 detik;
  ID sesi diganti setelah login; sesi berakhir setelah 2 jam tidak aktif.
- Data akun dibaca ulang dari database di setiap request, jadi akun yang dinonaktifkan langsung keluar
  dan perubahan jabatan langsung berlaku.
- Hak akses per jabatan ditulis sekali di `includes/auth.php` dan dipakai oleh dashboard maupun API.
- Form login & logout memakai token CSRF; logout hanya lewat tombol (POST).
- Folder `config/`, `includes/`, `aksi/`, dan `database/` tidak bisa dibuka langsung dari browser
  (`.htaccess` di XAMPP, aturan `routes` di `vercel.json` saat online).
- Password database tidak ditulis di kode: online diambil dari Environment Variables Vercel,
  koneksi ke Supabase memakai SSL.
- Di Supabase, tabel aplikasi tidak bisa diakses lewat Data API (RLS aktif + hak role anon dicabut).
