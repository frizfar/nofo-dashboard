-- =====================================================================
-- NOFO Internal Management System - Database
-- Basis Data Fase 4 · Kelompok 8 Paralel 2
-- Acuan  : EERD NOFO revisi 2 (13 entitas)
-- DBMS   : PostgreSQL 13 ke atas
--
-- Isi file:
--   1. Persiapan (hapus objek lama)
--   2. Tabel (13 entitas)
--   3. Fungsi bantu & aturan bisnis (trigger)
--   4. Index
--   5. View
--   5b. Khusus Supabase (otomatis dilewati di PostgreSQL biasa)
--   6. Data awal (data fiktif untuk demo)
--   7. Cek hasil
--
-- Cara pakai (DBeaver):
--   a. Buat database sekali:  CREATE DATABASE nofo_fase4;
--      (nama sengaja beda dari database Fase 3 supaya isinya tidak tertimpa)
--   b. Pindah koneksi ke database nofo_fase4
--   c. Buka file ini, jalankan semua dengan Alt+X
--   File ini aman dijalankan ulang: semua objek lama dihapus dulu.
--
-- Cara pakai (Supabase):
--   Buka SQL Editor, tempel seluruh isi file ini, klik Run. Database "postgres"
--   bawaan Supabase langsung dipakai (tidak perlu CREATE DATABASE).
-- =====================================================================


-- =====================================================================
-- 1. PERSIAPAN
-- =====================================================================
DROP VIEW IF EXISTS V_STATUS_QC_ITEM, V_SALDO_KAS;
DROP TABLE IF EXISTS PENGELUARAN, PEMASUKAN, TRANSAKSI_KAS, SAMPEL_QC,
    PRODUK_SUPPLIER, ITEM_PROYEK, RIWAYAT_PROYEK, PROYEK, KOMODITAS,
    ANGGOTA_TIM, SUPPLIER, CLIENT, MITRA CASCADE;
DROP DOMAIN IF EXISTS GRADE_KOMODITAS CASCADE;

DROP FUNCTION IF EXISTS set_konteks(VARCHAR, TIMESTAMP, VARCHAR);
DROP FUNCTION IF EXISTS set_konteks(VARCHAR, TIMESTAMP, VARCHAR, VARCHAR);
DROP FUNCTION IF EXISTS konteks_anggota(VARCHAR), konteks_waktu(), konteks_alasan(),
    konteks_detail(), transisi_valid(VARCHAR, VARCHAR),
    id_berikut(TEXT, TEXT, TEXT, INT) CASCADE;
DROP FUNCTION IF EXISTS cek_peran_mitra(), validasi_proyek(), catat_riwayat_proyek(),
    kunci_riwayat(), validasi_item(), catat_revisi_item(), cek_proyek_punya_item(),
    validasi_sampel(), cek_transaksi_kas() CASCADE;

-- grade dipakai di 3 tabel (ITEM_PROYEK, PRODUK_SUPPLIER, SAMPEL_QC),
-- jadi daftar nilainya cukup diatur di satu tempat
CREATE DOMAIN GRADE_KOMODITAS AS VARCHAR(2)
    CHECK (VALUE IN ('A', 'B', 'C'));


-- =====================================================================
-- 2. TABEL
-- =====================================================================

-- ---------- MITRA (supertype) -> CLIENT / SUPPLIER  {Mandatory, And} ----------
CREATE TABLE MITRA (
    id_mitra    VARCHAR(10)  PRIMARY KEY,
    nama_mitra  VARCHAR(100) NOT NULL,
    kontak_wa   VARCHAR(20)  NOT NULL CHECK (kontak_wa ~ '^62[0-9]{8,13}$')
);

CREATE TABLE CLIENT (
    id_mitra      VARCHAR(10) PRIMARY KEY
                  REFERENCES MITRA(id_mitra) ON DELETE CASCADE,
    segmen_pasar  VARCHAR(50) NOT NULL
);

CREATE TABLE SUPPLIER (
    id_mitra       VARCHAR(10)  PRIMARY KEY
                   REFERENCES MITRA(id_mitra) ON DELETE CASCADE,
    lokasi_sentra  VARCHAR(100) NOT NULL
);

-- ---------- ANGGOTA_TIM ----------
-- password_hash berisi hash bcrypt (dibuat dengan password_hash() di PHP)
CREATE TABLE ANGGOTA_TIM (
    id_anggota     VARCHAR(10)  PRIMARY KEY,
    nama           VARCHAR(100) NOT NULL,
    jabatan        VARCHAR(30)  NOT NULL
                   CHECK (jabatan IN ('CEO', 'COO', 'CFO', 'CMO', 'CTO', 'Anggota')),
    username       VARCHAR(50)  NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,
    status_akun    VARCHAR(20)  NOT NULL DEFAULT 'Aktif'
                   CHECK (status_akun IN ('Aktif', 'Nonaktif'))
);

-- ---------- KOMODITAS ----------
CREATE TABLE KOMODITAS (
    id_komoditas    VARCHAR(10)  PRIMARY KEY,
    nama_komoditas  VARCHAR(100) NOT NULL UNIQUE
);

-- ---------- PROYEK ----------
-- id_mitra   = client yang mengajukan proyek (relasi mengajukan)
-- id_anggota = PIC proyek (relasi menjadi_pic)
CREATE TABLE PROYEK (
    id_proyek       VARCHAR(10)  PRIMARY KEY,
    nama_proyek     VARCHAR(100) NOT NULL,
    tanggal_dibuat  DATE         NOT NULL DEFAULT CURRENT_DATE,
    tanggal_mou     DATE,
    status          VARCHAR(30)  NOT NULL DEFAULT 'Approach'
                    CHECK (status IN ('Approach', 'Menerima Tawaran', 'Kirim Sampel',
                                      'Menunggu Hasil QC', 'Sampel Gagal',
                                      'Deal', 'Belum Deal')),
    id_mitra        VARCHAR(10)  NOT NULL
                    REFERENCES CLIENT(id_mitra) ON DELETE RESTRICT,
    id_anggota      VARCHAR(10)  NOT NULL
                    REFERENCES ANGGOTA_TIM(id_anggota) ON DELETE RESTRICT,
    CHECK (tanggal_mou IS NULL OR tanggal_mou >= tanggal_dibuat),
    CHECK (status <> 'Deal' OR tanggal_mou IS NOT NULL)
);

-- ---------- RIWAYAT_PROYEK ----------
-- Diisi otomatis oleh trigger (bagian 3), tidak perlu di-INSERT dari aplikasi
CREATE TABLE RIWAYAT_PROYEK (
    id_riwayat        INT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_proyek         VARCHAR(10)  NOT NULL
                      REFERENCES PROYEK(id_proyek) ON DELETE CASCADE,        -- memiliki_riwayat
    id_anggota        VARCHAR(10)  NOT NULL
                      REFERENCES ANGGOTA_TIM(id_anggota) ON DELETE RESTRICT, -- mengubah_proyek
    waktu_perubahan   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    jenis_perubahan   VARCHAR(20)  NOT NULL
                      CHECK (jenis_perubahan IN ('Status', 'Revisi Proyek', 'Revisi Item')),
    status_lama       VARCHAR(30),
    status_baru       VARCHAR(30)  NOT NULL,
    detail_perubahan  VARCHAR(255) NOT NULL,
    alasan_perubahan  VARCHAR(255)
);

-- ---------- ITEM_PROYEK (entitas lemah, kunci = id_proyek + no_item) ----------
CREATE TABLE ITEM_PROYEK (
    id_proyek      VARCHAR(10)     NOT NULL
                   REFERENCES PROYEK(id_proyek) ON DELETE CASCADE,          -- terdiri_atas
    no_item        INT             NOT NULL CHECK (no_item > 0),
    id_komoditas   VARCHAR(10)     NOT NULL
                   REFERENCES KOMODITAS(id_komoditas) ON DELETE RESTRICT,   -- diminta_pada
    grade          GRADE_KOMODITAS NOT NULL,
    qty_kg         NUMERIC(10,2)   NOT NULL CHECK (qty_kg > 0),
    harga_beli_kg  NUMERIC(12,2)   CHECK (harga_beli_kg > 0),     -- boleh kosong sebelum Deal
    ongkir_kg      NUMERIC(12,2)   CHECK (ongkir_kg >= 0),
    harga_jual_kg  NUMERIC(12,2)   CHECK (harga_jual_kg > 0),
    margin_kg      NUMERIC(12,2)   GENERATED ALWAYS AS
                   (harga_jual_kg - (harga_beli_kg + ongkir_kg)) STORED,  -- atribut turunan
    PRIMARY KEY (id_proyek, no_item),
    UNIQUE (id_proyek, id_komoditas, grade),          -- komoditas boleh berulang kalau grade beda
    UNIQUE (id_proyek, no_item, id_komoditas, grade)  -- target FK dari SAMPEL_QC
);

-- ---------- PRODUK_SUPPLIER (entitas lemah, kunci = id_mitra + id_komoditas + grade) ----------
CREATE TABLE PRODUK_SUPPLIER (
    id_mitra             VARCHAR(10)     NOT NULL
                         REFERENCES SUPPLIER(id_mitra) ON DELETE CASCADE,       -- menyediakan
    id_komoditas         VARCHAR(10)     NOT NULL
                         REFERENCES KOMODITAS(id_komoditas) ON DELETE RESTRICT, -- dijual_sebagai
    grade                GRADE_KOMODITAS NOT NULL,
    harga_beli_kg        NUMERIC(12,2)   NOT NULL CHECK (harga_beli_kg > 0),
    kapasitas_kg_minggu  NUMERIC(10,2)   NOT NULL CHECK (kapasitas_kg_minggu > 0),
    PRIMARY KEY (id_mitra, id_komoditas, grade)
);

-- ---------- SAMPEL_QC ----------
CREATE TABLE SAMPEL_QC (
    id_sampel       VARCHAR(10)     PRIMARY KEY,
    id_proyek       VARCHAR(10)     NOT NULL,
    no_item         INT             NOT NULL,
    id_mitra        VARCHAR(10)     NOT NULL,
    id_komoditas    VARCHAR(10)     NOT NULL,
    grade           GRADE_KOMODITAS NOT NULL,
    tanggal_masuk   DATE            NOT NULL DEFAULT CURRENT_DATE,
    tanggal_keluar  DATE,
    hasil           VARCHAR(20)     NOT NULL DEFAULT 'Menunggu'
                    CHECK (hasil IN ('Menunggu', 'Lolos', 'Tidak Lolos')),
    alasan          VARCHAR(255),
    -- diuji_melalui: sampel menguji satu item, komoditas & grade otomatis wajib sama
    FOREIGN KEY (id_proyek, no_item, id_komoditas, grade)
        REFERENCES ITEM_PROYEK(id_proyek, no_item, id_komoditas, grade) ON DELETE RESTRICT,
    -- bersumber_dari: sampel berasal dari satu produk supplier
    FOREIGN KEY (id_mitra, id_komoditas, grade)
        REFERENCES PRODUK_SUPPLIER(id_mitra, id_komoditas, grade) ON DELETE RESTRICT,
    CHECK (tanggal_keluar IS NULL OR tanggal_keluar >= tanggal_masuk),
    CHECK ((hasil = 'Menunggu') = (tanggal_keluar IS NULL)),   -- ada hasil <=> ada tanggal keluar
    CHECK (hasil <> 'Tidak Lolos' OR NULLIF(TRIM(alasan), '') IS NOT NULL)
);
-- sampel diuji gantian: tiap item maksimal 1 sampel Menunggu dan maksimal 1 sampel Lolos
CREATE UNIQUE INDEX uq_sampel_menunggu ON SAMPEL_QC (id_proyek, no_item) WHERE hasil = 'Menunggu';
CREATE UNIQUE INDEX uq_sampel_lolos    ON SAMPEL_QC (id_proyek, no_item) WHERE hasil = 'Lolos';

-- ---------- TRANSAKSI_KAS (supertype) -> PEMASUKAN / PENGELUARAN  {Mandatory, Or} ----------
CREATE TABLE TRANSAKSI_KAS (
    id_transaksi  VARCHAR(10)   PRIMARY KEY,
    tanggal       DATE          NOT NULL DEFAULT CURRENT_DATE,
    jenis         VARCHAR(15)   NOT NULL CHECK (jenis IN ('PEMASUKAN', 'PENGELUARAN')),
    nominal       NUMERIC(15,2) NOT NULL CHECK (nominal > 0),
    metode_bayar  VARCHAR(20)   NOT NULL CHECK (metode_bayar IN ('Tunai', 'Transfer', 'QRIS')),
    keterangan    VARCHAR(255),
    id_anggota    VARCHAR(10)   NOT NULL
                  REFERENCES ANGGOTA_TIM(id_anggota) ON DELETE RESTRICT,   -- mencatat
    id_proyek     VARCHAR(10)
                  REFERENCES PROYEK(id_proyek) ON DELETE RESTRICT,         -- terkait_proyek (opsional)
    UNIQUE (id_transaksi, jenis)   -- target FK subtype, menjaga disjoint
);

CREATE TABLE PEMASUKAN (
    id_transaksi      VARCHAR(10) PRIMARY KEY,
    jenis             VARCHAR(15) NOT NULL DEFAULT 'PEMASUKAN' CHECK (jenis = 'PEMASUKAN'),
    sumber_pemasukan  VARCHAR(30) NOT NULL
                      CHECK (sumber_pemasukan IN ('Pembayaran Client', 'Modal', 'Hibah',
                                                  'Hadiah Lomba', 'Lainnya')),
    no_invoice        VARCHAR(30) UNIQUE,                                  -- unik untuk semua invoice
    id_mitra          VARCHAR(10)
                      REFERENCES CLIENT(id_mitra) ON DELETE RESTRICT,      -- membayar (opsional)
    FOREIGN KEY (id_transaksi, jenis)
        REFERENCES TRANSAKSI_KAS(id_transaksi, jenis) ON DELETE CASCADE,
    -- pembayaran client wajib ada client & invoice; sumber lain tidak boleh ada
    CHECK ((sumber_pemasukan = 'Pembayaran Client') = (id_mitra IS NOT NULL)),
    CHECK ((sumber_pemasukan = 'Pembayaran Client') = (no_invoice IS NOT NULL))
);

CREATE TABLE PENGELUARAN (
    id_transaksi    VARCHAR(10) PRIMARY KEY,
    jenis           VARCHAR(15) NOT NULL DEFAULT 'PENGELUARAN' CHECK (jenis = 'PENGELUARAN'),
    kategori_biaya  VARCHAR(30) NOT NULL
                    CHECK (kategori_biaya IN ('Pembelian Barang', 'Pembelian Sampel', 'Ongkir',
                                              'Transport', 'Gaji', 'Sewa', 'Operasional',
                                              'Lainnya')),
    id_mitra        VARCHAR(10)
                    REFERENCES SUPPLIER(id_mitra) ON DELETE RESTRICT,      -- dibayar_ke (opsional)
    FOREIGN KEY (id_transaksi, jenis)
        REFERENCES TRANSAKSI_KAS(id_transaksi, jenis) ON DELETE CASCADE,
    -- pembelian barang / sampel wajib dibayar ke supplier
    CHECK (kategori_biaya NOT IN ('Pembelian Barang', 'Pembelian Sampel') OR id_mitra IS NOT NULL)
);


-- =====================================================================
-- 3. FUNGSI BANTU & ATURAN BISNIS
-- =====================================================================

-- 3a. Konteks perubahan. Aplikasi memanggil ini sebelum mengubah data supaya
--     riwayat tahu SIAPA yang mengubah, KENAPA, dan (opsional) detail teksnya.
--     Berlaku sampai transaksi selesai. Detail hanya dipakai satu kali.
--     Contoh: SELECT set_konteks('A02', NULL, 'Client minta tambah qty', NULL);
CREATE OR REPLACE FUNCTION set_konteks(p_anggota VARCHAR, p_waktu TIMESTAMP,
                                       p_alasan VARCHAR, p_detail VARCHAR DEFAULT NULL)
RETURNS VOID AS $$
BEGIN
    PERFORM set_config('nofo.id_anggota', COALESCE(p_anggota, ''), true);
    PERFORM set_config('nofo.waktu', COALESCE(p_waktu::TEXT, ''), true);   -- diisi saat input data lama
    PERFORM set_config('nofo.alasan', COALESCE(p_alasan, ''), true);
    PERFORM set_config('nofo.detail', COALESCE(p_detail, ''), true);
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION konteks_anggota(p_default VARCHAR) RETURNS VARCHAR AS $$
    SELECT COALESCE(NULLIF(current_setting('nofo.id_anggota', true), ''), p_default)
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION konteks_waktu() RETURNS TIMESTAMP AS $$
    SELECT COALESCE(NULLIF(current_setting('nofo.waktu', true), '')::TIMESTAMP,
                    clock_timestamp()::TIMESTAMP(0))
$$ LANGUAGE sql VOLATILE;

CREATE OR REPLACE FUNCTION konteks_alasan() RETURNS VARCHAR AS $$
    SELECT NULLIF(current_setting('nofo.alasan', true), '')
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION konteks_detail() RETURNS VARCHAR AS $$
DECLARE v VARCHAR := NULLIF(current_setting('nofo.detail', true), '');
BEGIN
    PERFORM set_config('nofo.detail', '', true);   -- sekali pakai
    RETURN v;
END $$ LANGUAGE plpgsql VOLATILE;

-- 3b. ID berikutnya, contoh: SELECT id_berikut('proyek', 'id_proyek', 'P', 3);  -> P011
CREATE OR REPLACE FUNCTION id_berikut(p_tabel TEXT, p_kolom TEXT, p_prefix TEXT, p_lebar INT)
RETURNS VARCHAR AS $$
DECLARE v_max INT;
BEGIN
    EXECUTE format('SELECT COALESCE(MAX(SUBSTRING(%I FROM %s)::INT), 0) FROM %I WHERE %I ~ %L',
                   lower(p_kolom), length(p_prefix) + 1, lower(p_tabel), lower(p_kolom),
                   '^' || p_prefix || '[0-9]+$')
    INTO v_max;
    RETURN p_prefix || LPAD((v_max + 1)::TEXT, p_lebar, '0');
END $$ LANGUAGE plpgsql;

-- 3c. MITRA wajib punya minimal satu peran (Mandatory).
--     Dicek di akhir transaksi: MITRA + CLIENT/SUPPLIER disimpan dalam satu transaksi.
CREATE OR REPLACE FUNCTION cek_peran_mitra() RETURNS TRIGGER AS $$
DECLARE v_id VARCHAR(10);
BEGIN
    IF TG_OP = 'DELETE' THEN v_id := OLD.id_mitra; ELSE v_id := NEW.id_mitra; END IF;
    IF EXISTS (SELECT 1 FROM MITRA WHERE id_mitra = v_id)
       AND NOT EXISTS (SELECT 1 FROM CLIENT   WHERE id_mitra = v_id)
       AND NOT EXISTS (SELECT 1 FROM SUPPLIER WHERE id_mitra = v_id) THEN
        RAISE EXCEPTION 'Mitra % wajib jadi CLIENT atau SUPPLIER (minimal satu peran)', v_id;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_mitra_wajib_peran AFTER INSERT ON MITRA
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_peran_mitra();
CREATE CONSTRAINT TRIGGER trg_client_dihapus AFTER DELETE ON CLIENT
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_peran_mitra();
CREATE CONSTRAINT TRIGGER trg_supplier_dihapus AFTER DELETE ON SUPPLIER
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_peran_mitra();

-- 3d. Alur status proyek yang diizinkan
CREATE OR REPLACE FUNCTION transisi_valid(p_lama VARCHAR, p_baru VARCHAR) RETURNS BOOLEAN AS $$
    SELECT (p_lama, p_baru) IN (
        ('Approach',          'Menerima Tawaran'),
        ('Menerima Tawaran',  'Kirim Sampel'),
        ('Kirim Sampel',      'Menunggu Hasil QC'),
        ('Menunggu Hasil QC', 'Deal'),
        ('Menunggu Hasil QC', 'Sampel Gagal'),
        ('Sampel Gagal',      'Kirim Sampel'),        -- sampel gagal, coba supplier lain
        ('Approach',          'Belum Deal'),
        ('Menerima Tawaran',  'Belum Deal'),
        ('Kirim Sampel',      'Belum Deal'),
        ('Menunggu Hasil QC', 'Belum Deal'),
        ('Sampel Gagal',      'Belum Deal'),
        ('Belum Deal',        'Approach'),            -- Belum Deal boleh dibuka lagi
        ('Belum Deal',        'Menerima Tawaran'),
        ('Belum Deal',        'Kirim Sampel'))
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION validasi_proyek() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'Approach' THEN
            RAISE EXCEPTION 'Proyek baru harus mulai dari status Approach';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.id_proyek <> OLD.id_proyek THEN
        RAISE EXCEPTION 'id_proyek tidak boleh diubah';
    END IF;

    -- tanggal dibuat tidak boleh digeser melewati tanggal masuk sampel pertama
    IF NEW.tanggal_dibuat IS DISTINCT FROM OLD.tanggal_dibuat
       AND EXISTS (SELECT 1 FROM SAMPEL_QC
                   WHERE id_proyek = NEW.id_proyek AND tanggal_masuk < NEW.tanggal_dibuat) THEN
        RAISE EXCEPTION 'Tanggal dibuat proyek % tidak boleh sesudah tanggal masuk sampel pertamanya', NEW.id_proyek;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF NOT transisi_valid(OLD.status, NEW.status) THEN
            RAISE EXCEPTION 'Status % tidak boleh langsung pindah ke %', OLD.status, NEW.status;
        END IF;

        IF NEW.status = 'Deal' THEN
            -- semua item harus sudah lolos QC
            IF EXISTS (SELECT 1 FROM ITEM_PROYEK i
                       WHERE i.id_proyek = NEW.id_proyek
                         AND NOT EXISTS (SELECT 1 FROM SAMPEL_QC s
                                         WHERE s.id_proyek = i.id_proyek
                                           AND s.no_item = i.no_item
                                           AND s.hasil = 'Lolos')) THEN
                RAISE EXCEPTION 'Proyek % belum bisa Deal: masih ada item yang belum lolos QC', NEW.id_proyek;
            END IF;
            -- harga beli, ongkir, dan harga jual harus sudah ditetapkan
            IF EXISTS (SELECT 1 FROM ITEM_PROYEK
                       WHERE id_proyek = NEW.id_proyek
                         AND (harga_beli_kg IS NULL OR ongkir_kg IS NULL OR harga_jual_kg IS NULL)) THEN
                RAISE EXCEPTION 'Proyek % belum bisa Deal: harga item belum lengkap', NEW.id_proyek;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validasi_proyek BEFORE INSERT OR UPDATE ON PROYEK
    FOR EACH ROW EXECUTE FUNCTION validasi_proyek();

-- 3e. Riwayat proyek otomatis: proyek dibuat, status berubah, data proyek direvisi
CREATE OR REPLACE FUNCTION catat_riwayat_proyek() RETURNS TRIGGER AS $$
DECLARE v_detail TEXT := '';
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO RIWAYAT_PROYEK (id_proyek, id_anggota, waktu_perubahan, jenis_perubahan,
                                    status_lama, status_baru, detail_perubahan, alasan_perubahan)
        VALUES (NEW.id_proyek, konteks_anggota(NEW.id_anggota), konteks_waktu(), 'Status',
                NULL, NEW.status, COALESCE(konteks_detail(), 'Proyek baru dibuat'), konteks_alasan());
        RETURN NULL;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO RIWAYAT_PROYEK (id_proyek, id_anggota, waktu_perubahan, jenis_perubahan,
                                    status_lama, status_baru, detail_perubahan, alasan_perubahan)
        VALUES (NEW.id_proyek, konteks_anggota(NEW.id_anggota), konteks_waktu(), 'Status',
                OLD.status, NEW.status,
                COALESCE(konteks_detail(),
                         CASE WHEN NEW.status = 'Deal' THEN 'Deal, MoU tanggal ' || NEW.tanggal_mou
                              ELSE 'Status proyek diubah dari ' || OLD.status || ' menjadi ' || NEW.status
                         END),
                konteks_alasan());
    ELSIF NEW.tanggal_mou IS DISTINCT FROM OLD.tanggal_mou THEN
        v_detail := v_detail || format('tanggal_mou: %s -> %s; ', OLD.tanggal_mou, NEW.tanggal_mou);
    END IF;

    IF NEW.nama_proyek IS DISTINCT FROM OLD.nama_proyek THEN
        v_detail := v_detail || format('nama_proyek: %s -> %s; ', OLD.nama_proyek, NEW.nama_proyek);
    END IF;
    IF NEW.id_mitra IS DISTINCT FROM OLD.id_mitra THEN
        v_detail := v_detail || format('client: %s -> %s; ', OLD.id_mitra, NEW.id_mitra);
    END IF;
    IF NEW.id_anggota IS DISTINCT FROM OLD.id_anggota THEN
        v_detail := v_detail || format('PIC: %s -> %s; ', OLD.id_anggota, NEW.id_anggota);
    END IF;
    IF NEW.tanggal_dibuat IS DISTINCT FROM OLD.tanggal_dibuat THEN
        v_detail := v_detail || format('tanggal_dibuat: %s -> %s; ', OLD.tanggal_dibuat, NEW.tanggal_dibuat);
    END IF;

    IF v_detail <> '' THEN
        INSERT INTO RIWAYAT_PROYEK (id_proyek, id_anggota, waktu_perubahan, jenis_perubahan,
                                    status_lama, status_baru, detail_perubahan, alasan_perubahan)
        VALUES (NEW.id_proyek, konteks_anggota(NEW.id_anggota), konteks_waktu(), 'Revisi Proyek',
                NEW.status, NEW.status,
                COALESCE(konteks_detail(), LEFT(RTRIM(v_detail, '; '), 255)), konteks_alasan());
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_riwayat_proyek AFTER INSERT OR UPDATE ON PROYEK
    FOR EACH ROW EXECUTE FUNCTION catat_riwayat_proyek();

-- 3f. Riwayat tidak boleh diedit atau dihapus manual
--     (tetap ikut terhapus kalau proyeknya dihapus)
CREATE OR REPLACE FUNCTION kunci_riwayat() RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'UPDATE' OR pg_trigger_depth() <= 1 THEN
        RAISE EXCEPTION 'Riwayat proyek tidak boleh diubah atau dihapus';
    END IF;
    RETURN OLD;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_kunci_riwayat BEFORE UPDATE OR DELETE ON RIWAYAT_PROYEK
    FOR EACH ROW EXECUTE FUNCTION kunci_riwayat();

-- 3g. Item proyek: no_item otomatis & permanen, harga wajib lengkap setelah Deal
CREATE OR REPLACE FUNCTION validasi_item() RETURNS TRIGGER AS $$
DECLARE v_status VARCHAR(30);
BEGIN
    IF TG_OP = 'INSERT' AND NEW.no_item IS NULL THEN
        SELECT COALESCE(MAX(no_item), 0) + 1 INTO NEW.no_item
        FROM ITEM_PROYEK WHERE id_proyek = NEW.id_proyek;
    END IF;

    IF TG_OP = 'UPDATE' AND (NEW.no_item <> OLD.no_item OR NEW.id_proyek <> OLD.id_proyek) THEN
        RAISE EXCEPTION 'no_item dan id_proyek item bersifat permanen, tidak boleh diubah';
    END IF;

    SELECT status INTO v_status FROM PROYEK WHERE id_proyek = NEW.id_proyek;
    IF v_status = 'Deal'
       AND (NEW.harga_beli_kg IS NULL OR NEW.ongkir_kg IS NULL OR NEW.harga_jual_kg IS NULL) THEN
        RAISE EXCEPTION 'Proyek % sudah Deal: harga item wajib lengkap', NEW.id_proyek;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validasi_item BEFORE INSERT OR UPDATE ON ITEM_PROYEK
    FOR EACH ROW EXECUTE FUNCTION validasi_item();

-- 3h. Revisi item setelah Deal (kesepakatan tambahan) otomatis masuk riwayat
CREATE OR REPLACE FUNCTION catat_revisi_item() RETURNS TRIGGER AS $$
DECLARE
    v_proyek  VARCHAR(10);
    v_status  VARCHAR(30);
    v_pic     VARCHAR(10);
    v_detail  TEXT := '';
BEGIN
    IF TG_OP = 'DELETE' THEN v_proyek := OLD.id_proyek; ELSE v_proyek := NEW.id_proyek; END IF;
    SELECT status, id_anggota INTO v_status, v_pic FROM PROYEK WHERE id_proyek = v_proyek;
    IF v_status IS DISTINCT FROM 'Deal' THEN
        RETURN NULL;   -- sebelum Deal, perubahan item masih bagian dari negosiasi
    END IF;

    IF TG_OP = 'INSERT' THEN
        v_detail := format('Item #%s ditambah: %s grade %s, %s kg',
                           NEW.no_item, NEW.id_komoditas, NEW.grade, NEW.qty_kg);
    ELSIF TG_OP = 'DELETE' THEN
        v_detail := format('Item #%s dihapus', OLD.no_item);
    ELSE
        IF NEW.qty_kg IS DISTINCT FROM OLD.qty_kg THEN
            v_detail := v_detail || format('qty %s -> %s kg; ', OLD.qty_kg, NEW.qty_kg); END IF;
        IF NEW.harga_beli_kg IS DISTINCT FROM OLD.harga_beli_kg THEN
            v_detail := v_detail || format('harga beli %s -> %s; ', OLD.harga_beli_kg, NEW.harga_beli_kg); END IF;
        IF NEW.ongkir_kg IS DISTINCT FROM OLD.ongkir_kg THEN
            v_detail := v_detail || format('ongkir %s -> %s; ', OLD.ongkir_kg, NEW.ongkir_kg); END IF;
        IF NEW.harga_jual_kg IS DISTINCT FROM OLD.harga_jual_kg THEN
            v_detail := v_detail || format('harga jual %s -> %s; ', OLD.harga_jual_kg, NEW.harga_jual_kg); END IF;
        IF NEW.id_komoditas IS DISTINCT FROM OLD.id_komoditas OR NEW.grade IS DISTINCT FROM OLD.grade THEN
            v_detail := v_detail || format('produk %s/%s -> %s/%s; ',
                                           OLD.id_komoditas, OLD.grade, NEW.id_komoditas, NEW.grade); END IF;
        IF v_detail = '' THEN RETURN NULL; END IF;
        v_detail := format('Item #%s: %s', NEW.no_item, RTRIM(v_detail, '; '));
    END IF;

    INSERT INTO RIWAYAT_PROYEK (id_proyek, id_anggota, waktu_perubahan, jenis_perubahan,
                                status_lama, status_baru, detail_perubahan, alasan_perubahan)
    VALUES (v_proyek, konteks_anggota(v_pic), konteks_waktu(), 'Revisi Item',
            v_status, v_status, COALESCE(konteks_detail(), LEFT(v_detail, 255)), konteks_alasan());
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_revisi_item AFTER INSERT OR UPDATE OR DELETE ON ITEM_PROYEK
    FOR EACH ROW EXECUTE FUNCTION catat_revisi_item();

-- 3i. Proyek wajib punya minimal 1 item (dicek di akhir transaksi)
CREATE OR REPLACE FUNCTION cek_proyek_punya_item() RETURNS TRIGGER AS $$
DECLARE v_id VARCHAR(10);
BEGIN
    IF TG_OP = 'DELETE' THEN v_id := OLD.id_proyek; ELSE v_id := NEW.id_proyek; END IF;
    IF EXISTS (SELECT 1 FROM PROYEK WHERE id_proyek = v_id)
       AND NOT EXISTS (SELECT 1 FROM ITEM_PROYEK WHERE id_proyek = v_id) THEN
        RAISE EXCEPTION 'Proyek % wajib punya minimal satu item', v_id;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_proyek_min_item AFTER INSERT ON PROYEK
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_proyek_punya_item();
CREATE CONSTRAINT TRIGGER trg_item_terakhir AFTER DELETE ON ITEM_PROYEK
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_proyek_punya_item();

-- 3j. Sampel QC: tanggal masuk tidak boleh sebelum proyek dibuat, tidak ada sampel
--     baru untuk item yang sudah lolos, hasil final tidak boleh diubah/dihapus
CREATE OR REPLACE FUNCTION validasi_sampel() RETURNS TRIGGER AS $$
DECLARE v_tgl DATE;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.hasil <> 'Menunggu' THEN
            RAISE EXCEPTION 'Sampel % sudah ada hasilnya, riwayat QC tidak boleh dihapus', OLD.id_sampel;
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'INSERT' THEN
        SELECT tanggal_dibuat INTO v_tgl FROM PROYEK WHERE id_proyek = NEW.id_proyek;
        IF NEW.tanggal_masuk < v_tgl THEN
            RAISE EXCEPTION 'Tanggal masuk sampel (%) sebelum proyek dibuat (%)', NEW.tanggal_masuk, v_tgl;
        END IF;
        IF EXISTS (SELECT 1 FROM SAMPEL_QC
                   WHERE id_proyek = NEW.id_proyek AND no_item = NEW.no_item AND hasil = 'Lolos') THEN
            RAISE EXCEPTION 'Item #% proyek % sudah lolos QC, tidak perlu sampel baru',
                            NEW.no_item, NEW.id_proyek;
        END IF;
        RETURN NEW;
    END IF;

    -- UPDATE
    IF OLD.hasil <> 'Menunggu' THEN
        RAISE EXCEPTION 'Hasil QC sampel % sudah final (%), tidak boleh diubah', OLD.id_sampel, OLD.hasil;
    END IF;
    IF (NEW.id_sampel, NEW.id_proyek, NEW.no_item, NEW.id_mitra, NEW.id_komoditas, NEW.grade)
       IS DISTINCT FROM
       (OLD.id_sampel, OLD.id_proyek, OLD.no_item, OLD.id_mitra, OLD.id_komoditas, OLD.grade) THEN
        RAISE EXCEPTION 'Item dan produk supplier pada sampel tidak boleh diganti, buat sampel baru';
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validasi_sampel BEFORE INSERT OR UPDATE OR DELETE ON SAMPEL_QC
    FOR EACH ROW EXECUTE FUNCTION validasi_sampel();

-- 3k. TRANSAKSI_KAS wajib masuk tepat satu subtype (Mandatory, Or), dan pembayaran
--     client wajib terkait proyek milik client itu sendiri (dicek di akhir transaksi)
CREATE OR REPLACE FUNCTION cek_transaksi_kas() RETURNS TRIGGER AS $$
DECLARE
    v_id  VARCHAR(10);
    t     RECORD;
    p     RECORD;
BEGIN
    IF TG_OP = 'DELETE' THEN v_id := OLD.id_transaksi; ELSE v_id := NEW.id_transaksi; END IF;
    SELECT * INTO t FROM TRANSAKSI_KAS WHERE id_transaksi = v_id;
    IF NOT FOUND THEN
        RETURN NULL;   -- transaksinya ikut terhapus
    END IF;

    IF t.jenis = 'PEMASUKAN' THEN
        SELECT * INTO p FROM PEMASUKAN WHERE id_transaksi = v_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Transaksi % berjenis PEMASUKAN tapi belum ada di tabel PEMASUKAN', v_id;
        END IF;
        IF p.sumber_pemasukan = 'Pembayaran Client' THEN
            IF t.id_proyek IS NULL THEN
                RAISE EXCEPTION 'Transaksi %: pembayaran client wajib terkait proyek', v_id;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM PROYEK
                           WHERE id_proyek = t.id_proyek AND id_mitra = p.id_mitra) THEN
                RAISE EXCEPTION 'Transaksi %: client pembayar beda dengan client proyek %', v_id, t.id_proyek;
            END IF;
        END IF;
    ELSIF NOT EXISTS (SELECT 1 FROM PENGELUARAN WHERE id_transaksi = v_id) THEN
        RAISE EXCEPTION 'Transaksi % berjenis PENGELUARAN tapi belum ada di tabel PENGELUARAN', v_id;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_transaksi_wajib_subtype AFTER INSERT OR UPDATE ON TRANSAKSI_KAS
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_transaksi_kas();
CREATE CONSTRAINT TRIGGER trg_pemasukan_cek AFTER INSERT OR UPDATE OR DELETE ON PEMASUKAN
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_transaksi_kas();
CREATE CONSTRAINT TRIGGER trg_pengeluaran_cek AFTER DELETE ON PENGELUARAN
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION cek_transaksi_kas();


-- =====================================================================
-- 4. INDEX (kolom FK yang sering dipakai JOIN / filter)
-- =====================================================================
CREATE INDEX idx_proyek_client        ON PROYEK (id_mitra);
CREATE INDEX idx_proyek_pic           ON PROYEK (id_anggota);
CREATE INDEX idx_proyek_status        ON PROYEK (status);
CREATE INDEX idx_riwayat_proyek       ON RIWAYAT_PROYEK (id_proyek, waktu_perubahan);
CREATE INDEX idx_riwayat_anggota      ON RIWAYAT_PROYEK (id_anggota);
CREATE INDEX idx_item_komoditas       ON ITEM_PROYEK (id_komoditas, grade);
CREATE INDEX idx_produk_komoditas     ON PRODUK_SUPPLIER (id_komoditas, grade);
CREATE INDEX idx_sampel_item          ON SAMPEL_QC (id_proyek, no_item);
CREATE INDEX idx_sampel_produk        ON SAMPEL_QC (id_mitra, id_komoditas, grade);
CREATE INDEX idx_transaksi_tanggal    ON TRANSAKSI_KAS (tanggal);
CREATE INDEX idx_transaksi_proyek     ON TRANSAKSI_KAS (id_proyek);
CREATE INDEX idx_transaksi_pencatat   ON TRANSAKSI_KAS (id_anggota);
CREATE INDEX idx_pemasukan_client     ON PEMASUKAN (id_mitra);
CREATE INDEX idx_pengeluaran_supplier ON PENGELUARAN (id_mitra);


-- =====================================================================
-- 5. VIEW
-- =====================================================================

-- Status QC & supplier terpilih per item (dihitung dari SAMPEL_QC, tidak disimpan)
CREATE VIEW V_STATUS_QC_ITEM AS
SELECT i.id_proyek,
       i.no_item,
       k.nama_komoditas,
       i.grade,
       i.qty_kg,
       CASE
           WHEN s.hasil IS NULL       THEN 'Belum Uji'
           WHEN s.hasil = 'Menunggu'  THEN 'Kirim Sampel'
           WHEN s.hasil = 'Lolos'     THEN 'Lolos QC'
           ELSE 'Sampel Gagal'
       END AS status_qc,
       (SELECT COUNT(*) FROM SAMPEL_QC x
        WHERE x.id_proyek = i.id_proyek AND x.no_item = i.no_item) AS jumlah_sampel,
       CASE WHEN s.hasil = 'Lolos' THEN m.nama_mitra END AS supplier_terpilih
FROM ITEM_PROYEK i
JOIN KOMODITAS k ON k.id_komoditas = i.id_komoditas
LEFT JOIN LATERAL (
    SELECT * FROM SAMPEL_QC s
    WHERE s.id_proyek = i.id_proyek AND s.no_item = i.no_item
    ORDER BY (s.hasil = 'Lolos') DESC, (s.hasil = 'Menunggu') DESC,
             s.tanggal_masuk DESC, s.id_sampel DESC
    LIMIT 1
) s ON TRUE
LEFT JOIN MITRA m ON m.id_mitra = s.id_mitra;

-- Saldo kas berjalan
CREATE VIEW V_SALDO_KAS AS
SELECT id_transaksi,
       tanggal,
       jenis,
       CASE WHEN jenis = 'PEMASUKAN' THEN nominal ELSE -nominal END AS arus,
       SUM(CASE WHEN jenis = 'PEMASUKAN' THEN nominal ELSE -nominal END)
           OVER (ORDER BY tanggal, id_transaksi) AS saldo
FROM TRANSAKSI_KAS;


-- =====================================================================
-- 5b. KHUSUS SUPABASE (otomatis dilewati di PostgreSQL biasa / XAMPP)
-- Supabase membuka tabel di schema public lewat Data API (role anon dan
-- authenticated). Aplikasi ini tidak memakai Data API, jadi aksesnya ditutup:
-- RLS aktif tanpa policy dan semua hak role anon/authenticated dicabut.
-- Aplikasi PHP tetap bisa akses karena login sebagai pemilik tabel (postgres).
-- Juga dibuat tabel sesi login (schema aplikasi, di luar 13 entitas EERD):
-- dipakai saat aplikasi jalan di Vercel, karena server serverless tidak bisa
-- menyimpan file sesi di antara request.
-- Ditaruh sebelum data awal karena SQL Editor Supabase menjalankan seluruh
-- file dalam satu transaksi, dan ALTER TABLE ditolak kalau masih ada
-- pengecekan akhir-transaksi (trigger DEFERRED) yang tertunda.
-- =====================================================================
DO $supabase$
DECLARE t TEXT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        RAISE NOTICE 'Bukan Supabase, bagian 6b dilewati';
        RETURN;
    END IF;

    CREATE SCHEMA IF NOT EXISTS aplikasi;
    CREATE TABLE IF NOT EXISTS aplikasi.sesi_login (
        id_sesi  VARCHAR(128) PRIMARY KEY,
        data     TEXT         NOT NULL,
        diubah   TIMESTAMPTZ  NOT NULL DEFAULT now()
    );

    FOREACH t IN ARRAY ARRAY['mitra', 'client', 'supplier', 'anggota_tim', 'komoditas', 'proyek',
                             'riwayat_proyek', 'item_proyek', 'produk_supplier', 'sampel_qc',
                             'transaksi_kas', 'pemasukan', 'pengeluaran'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END LOOP;
    ALTER TABLE aplikasi.sesi_login ENABLE ROW LEVEL SECURITY;

    REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated, PUBLIC;
    REVOKE ALL ON ALL TABLES    IN SCHEMA aplikasi FROM anon, authenticated;
    REVOKE ALL ON SCHEMA aplikasi FROM anon, authenticated, PUBLIC;
END
$supabase$;


-- =====================================================================
-- 6. DATA AWAL (data fiktif untuk demo; nama mitra, nomor WA, dan nama tim bukan data asli)
-- Satu blok DO = satu transaksi, jadi aturan yang dicek di akhir transaksi
-- (mitra wajib berperan, proyek wajib punya item, transaksi wajib punya
-- subtype) tetap lolos walaupun DBeaver memakai auto-commit.
-- Alur proyek diputar ulang langkah demi langkah, jadi riwayatnya terisi
-- otomatis dan semua aturan bisnis ikut diuji.
-- Password awal tiap akun sama seperti di prototipe sebelumnya.
-- =====================================================================
DO $seed$
BEGIN
    -- ---------- MITRA, CLIENT, SUPPLIER ----------
    INSERT INTO MITRA (id_mitra, nama_mitra, kontak_wa) VALUES
    ('M001', 'Kedai Rumpun Bambu',       '628000000101'),
    ('M002', 'Segar Kilat Mart',         '628000000102'),
    ('M003', 'Lembah Hijau Farm',        '628000000103'),
    ('M004', 'Tani Makmur Sejahtera',    '628000000104'),
    ('M005', 'Pangan Sentosa Food',      '628000000105'),
    ('M006', 'Teduh Matcha Bar',         '628000000106'),
    ('M007', 'Kelompok Tani Sari Bumi',  '628000000107'),
    ('M008', 'Hotel Puspa Asri',         '628000000108'),
    ('M009', 'Kebun Embun Pagi',         '628000000109'),
    ('M010', 'Agro Kabut Lestari',       '628000000110'),
    ('M011', 'Swalayan Cemara',          '628000000111'),
    ('M012', 'Katering Dapur Sekar',     '628000000112');

    INSERT INTO CLIENT (id_mitra, segmen_pasar) VALUES
    ('M001', 'Kafe dan restoran'),
    ('M002', 'Retail modern'),
    ('M003', 'Retail modern'),
    ('M005', 'Industri FMCG'),
    ('M006', 'Kafe dan restoran'),
    ('M008', 'Hotel & Katering'),
    ('M010', 'Hotel & Katering'),
    ('M011', 'Retail modern'),
    ('M012', 'Hotel & Katering');

    INSERT INTO SUPPLIER (id_mitra, lokasi_sentra) VALUES
    ('M003', 'Lembang'),
    ('M004', 'Garut'),
    ('M007', 'Cianjur'),
    ('M009', 'Pangalengan'),
    ('M010', 'Ciwidey');

    -- ---------- ANGGOTA_TIM ----------
    INSERT INTO ANGGOTA_TIM (id_anggota, nama, jabatan, username, password_hash, status_akun) VALUES
    ('A01', 'Arya',   'CEO',     'arya.ceo',   '$2a$10$98wKkXE4DqOfy43VZG4NTOeSO4WgKvIhdlEEtceRW0PljQ7MWQnY.', 'Aktif'),
    ('A02', 'Bella',  'COO',     'bella.coo',  '$2a$10$XF4NlJPpV4fGWiBgCo7RKuGLBK2F4ndjYVzr1Gd0U3mSyM1WB0EvG', 'Aktif'),
    ('A03', 'Citra',  'CMO',     'citra.cmo',  '$2a$10$AUdYii40vt5r.9jYrc0Y4u07VXNponphyXN/DyHjQ41qf/T4qDcNy', 'Aktif'),
    ('A04', 'Gilang', 'CFO',     'gilang.cfo', '$2a$10$xpKCwdvwBHmpNP4fnU/iKejQR0cxQ4VxTZxDgW5yAhUksCNVSoqvC', 'Aktif'),
    ('A05', 'Hana',   'CTO',     'hana.cto',   '$2a$10$jz5xbXMgCxlPpxDr9UIm1u8AvoLl90JBtJN6StuckL7XtaqLEkK4S', 'Aktif'),
    ('A06', 'Indra',  'Anggota', 'indra.tim',  '$2a$10$EaANGynarca2klxoykikR.GXbCwiYQhQR4yL5irVkviOnKikjK.4e', 'Aktif'),
    ('A07', 'Kirana', 'Anggota', 'kirana.tim', '$2a$10$yr5nzRrSerprd8GWnDtSsucCsR1alHFu/QvQkSJqfEt0iHjSu7JmW', 'Aktif');

    -- ---------- KOMODITAS ----------
    INSERT INTO KOMODITAS (id_komoditas, nama_komoditas) VALUES
    ('K01', 'Ubi Ase Putih'),
    ('K02', 'Bawang Putih'),
    ('K03', 'Tomat Cherry'),
    ('K04', 'Selada Keriting'),
    ('K05', 'Pakcoy'),
    ('K06', 'Ubi Ase Kuning'),
    ('K07', 'Wortel'),
    ('K08', 'Jahe'),
    ('K09', 'Kentang'),
    ('K10', 'Timun');

    -- ---------- PRODUK_SUPPLIER ----------
    INSERT INTO PRODUK_SUPPLIER (id_mitra, id_komoditas, grade, harga_beli_kg, kapasitas_kg_minggu) VALUES
    ('M003', 'K05', 'A',  7500, 2000),
    ('M003', 'K07', 'A', 10500, 2000),
    ('M003', 'K10', 'A',  8000, 2000),
    ('M003', 'K09', 'A', 14000, 2000),
    ('M004', 'K01', 'A',  3500, 1500),
    ('M004', 'K06', 'A',  3800, 1000),
    ('M004', 'K02', 'A', 22000, 1200),
    ('M004', 'K08', 'A', 18000,  600),
    ('M007', 'K01', 'A',  3800,  800),
    ('M007', 'K06', 'A',  4000,  600),
    ('M007', 'K02', 'B', 20500,  900),
    ('M009', 'K09', 'A', 13500, 3000),
    ('M009', 'K09', 'B', 11500, 2000),
    ('M009', 'K07', 'A', 10000, 2500),
    ('M009', 'K04', 'A', 18500,  800),
    ('M010', 'K03', 'A', 27000,  500),
    ('M010', 'K04', 'A', 19000,  600),
    ('M010', 'K08', 'A', 17000,  700);

    -- =================================================================
    -- PROYEK (urut sesuai tanggal dibuat)
    -- =================================================================

    -- ---------- P001 · Supply Ubi Rumpun Bambu · status akhir: Menunggu Hasil QC ----------
    PERFORM set_konteks('A01', '2026-05-20 09:00', 'Inisiasi pengadaan klien Kedai Rumpun Bambu',
                        'Proyek baru dibuat dengan 2 item (#1 Ubi Ase Putih A, #2 Bawang Putih A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P001', 'Supply Ubi Rumpun Bambu', '2026-05-20', 'M001', 'A01');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P001', 1, 'K01', 'A',  500,  3500, 400,  7000),
    ('P001', 2, 'K02', 'A', 1000, 22000, 400, 29000);

    PERFORM set_konteks('A01', '2026-05-22 10:00', 'Klien menerima penawaran awal', NULL);
    UPDATE PROYEK SET status = 'Menerima Tawaran' WHERE id_proyek = 'P001';
    PERFORM set_konteks('A01', '2026-05-24 09:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P001';

    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
    VALUES ('S001', 'P001', 1, 'M007', 'K01', 'A', '2026-05-25');
    PERFORM set_konteks('A01', '2026-05-25 10:00', NULL,
                        'Sampel S001 dikirim untuk item #1 (Ubi Ase Putih Grade A · Kelompok Tani Sari Bumi).');
    UPDATE PROYEK SET status = 'Menunggu Hasil QC' WHERE id_proyek = 'P001';

    UPDATE SAMPEL_QC SET hasil = 'Tidak Lolos', tanggal_keluar = '2026-06-03',
           alasan = 'Tidak manis dan terlalu berair' WHERE id_sampel = 'S001';
    PERFORM set_konteks('A01', '2026-06-03 15:00', 'Tidak manis dan terlalu berair',
                        'Sampel S001 untuk item #1 (Ubi Ase Putih Grade A) dinyatakan Tidak Lolos.');
    UPDATE PROYEK SET status = 'Sampel Gagal' WHERE id_proyek = 'P001';

    PERFORM set_konteks('A01', '2026-07-10 09:00', 'Mencoba supplier lain untuk Ubi Ase Putih', NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P001';
    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
    VALUES ('S002', 'P001', 1, 'M004', 'K01', 'A', '2026-07-11');
    PERFORM set_konteks('A01', '2026-07-11 10:00', NULL,
                        'Sampel S002 dikirim untuk item #1 (Ubi Ase Putih Grade A · Tani Makmur Sejahtera).');
    UPDATE PROYEK SET status = 'Menunggu Hasil QC' WHERE id_proyek = 'P001';

    UPDATE SAMPEL_QC SET hasil = 'Tidak Lolos', tanggal_keluar = '2026-07-14',
           alasan = 'Cepat menghitam saat dikupas' WHERE id_sampel = 'S002';
    PERFORM set_konteks('A01', '2026-07-14 16:00', 'Cepat menghitam saat dikupas',
                        'Sampel S002 untuk item #1 (Ubi Ase Putih Grade A) dinyatakan Tidak Lolos.');
    UPDATE PROYEK SET status = 'Sampel Gagal' WHERE id_proyek = 'P001';

    PERFORM set_konteks('A01', '2026-10-18 09:00', 'Lanjut uji item #2 sambil mencari supplier ubi baru', NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P001';
    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
    VALUES ('S005', 'P001', 2, 'M004', 'K02', 'A', '2026-10-19');
    PERFORM set_konteks('A01', '2026-10-19 10:15', 'Pengujian sampel komoditas kedua setelah evaluasi Ubi Ase Putih',
                        'Sampel S005 dikirim untuk item #2 (Bawang Putih Grade A · Tani Makmur Sejahtera).');
    UPDATE PROYEK SET status = 'Menunggu Hasil QC' WHERE id_proyek = 'P001';

    -- ---------- P003 · Supply Ubi Pangan Sentosa · status akhir: Sampel Gagal ----------
    PERFORM set_konteks('A02', '2026-07-05 09:30', 'Permintaan ubi dari Pangan Sentosa Food',
                        'Proyek baru dibuat dengan 1 item (#1 Ubi Ase Putih A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P003', 'Supply Ubi Pangan Sentosa', '2026-07-05', 'M005', 'A02');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P003', 1, 'K01', 'A', 300, 3500, 400, 6800);

    PERFORM set_konteks('A02', '2026-07-08 10:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Menerima Tawaran' WHERE id_proyek = 'P003';
    PERFORM set_konteks('A02', '2026-07-11 09:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P003';
    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
    VALUES ('S003', 'P003', 1, 'M007', 'K01', 'A', '2026-07-12');
    PERFORM set_konteks('A02', '2026-07-12 10:00', NULL,
                        'Sampel S003 dikirim untuk item #1 (Ubi Ase Putih Grade A · Kelompok Tani Sari Bumi).');
    UPDATE PROYEK SET status = 'Menunggu Hasil QC' WHERE id_proyek = 'P003';

    UPDATE SAMPEL_QC SET hasil = 'Tidak Lolos', tanggal_keluar = '2026-07-14',
           alasan = 'Banyak serat, susut setelah dikupas' WHERE id_sampel = 'S003';
    PERFORM set_konteks('A02', '2026-07-14 15:30', 'Banyak serat, susut setelah dikupas',
                        'Sampel S003 untuk item #1 (Ubi Ase Putih Grade A) dinyatakan Tidak Lolos.');
    UPDATE PROYEK SET status = 'Sampel Gagal' WHERE id_proyek = 'P003';

    -- ---------- P002 · Supply Sayur Segar Kilat · status akhir: Menerima Tawaran ----------
    PERFORM set_konteks('A02', '2026-07-09 13:00', 'Kebutuhan sayur untuk Segar Kilat Mart',
                        'Proyek baru dibuat dengan 3 item (#1 Tomat Cherry A, #2 Selada Keriting A, #3 Pakcoy A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P002', 'Supply Sayur Segar Kilat', '2026-07-09', 'M002', 'A02');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P002', 1, 'K03', 'A', 100, 28000, 1000, 34000),
    ('P002', 2, 'K04', 'A', 150, 19000, 1000, 25000),
    ('P002', 3, 'K05', 'A', 150,  8000, 1000, 11500);
    PERFORM set_konteks('A02', '2026-07-15 11:00', 'Segar Kilat Mart menerima penawaran harga', NULL);
    UPDATE PROYEK SET status = 'Menerima Tawaran' WHERE id_proyek = 'P002';

    -- ---------- P004 · Supply Sayur Teduh Matcha · status akhir: Deal ----------
    PERFORM set_konteks('A02', '2026-07-29 10:00', 'Permintaan sayur dan bumbu Teduh Matcha Bar',
                        'Proyek baru dibuat dengan 4 item (#1 Wortel A, #2 Bawang Putih A, #3 Jahe A, #4 Tomat Cherry A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P004', 'Supply Sayur Teduh Matcha', '2026-07-29', 'M006', 'A02');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P004', 1, 'K07', 'A', 80, 10500, 1000, 16000),
    ('P004', 2, 'K02', 'A', 50, 24000, 1000, 32000),
    ('P004', 3, 'K08', 'A', 30, 18000, 1000, 26000),
    ('P004', 4, 'K03', 'A', 40, 27000, 1000, 32000);   -- harga beli direvisi jadi 33000 setelah Deal

    PERFORM set_konteks('A02', '2026-07-30 10:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Menerima Tawaran' WHERE id_proyek = 'P004';
    PERFORM set_konteks('A02', '2026-07-31 09:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P004';
    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk) VALUES
    ('S004', 'P004', 1, 'M003', 'K07', 'A', '2026-08-01'),
    ('S011', 'P004', 2, 'M004', 'K02', 'A', '2026-08-01'),
    ('S012', 'P004', 3, 'M004', 'K08', 'A', '2026-08-01'),
    ('S013', 'P004', 4, 'M010', 'K03', 'A', '2026-08-01');
    PERFORM set_konteks('A02', '2026-08-01 10:00', NULL,
                        'Sampel S004, S011, S012, dan S013 dikirim untuk item #1 sampai #4.');
    UPDATE PROYEK SET status = 'Menunggu Hasil QC' WHERE id_proyek = 'P004';

    UPDATE SAMPEL_QC SET hasil = 'Lolos', tanggal_keluar = '2026-08-05' WHERE id_sampel IN ('S004', 'S011', 'S012');
    UPDATE SAMPEL_QC SET hasil = 'Lolos', tanggal_keluar = '2026-08-06' WHERE id_sampel = 'S013';
    PERFORM set_konteks('A02', '2026-08-08 11:00', 'Klien menyetujui penawaran dan hasil QC',
                        'Penandatanganan MoU tanggal 8 Agu 2026; seluruh item lolos verifikasi kualitas (S004, S011, S012, S013).');
    UPDATE PROYEK SET status = 'Deal', tanggal_mou = '2026-08-08' WHERE id_proyek = 'P004';

    -- revisi setelah Deal (otomatis tercatat sebagai Revisi Item)
    PERFORM set_konteks('A01', '2026-09-02 14:20', 'Penyesuaian harga musiman dari supplier Agro Kabut Lestari',
                        'Penyesuaian harga beli item #4 (Tomat Cherry Grade A) mengikuti kenaikan harga panen.');
    UPDATE ITEM_PROYEK SET harga_beli_kg = 33000 WHERE id_proyek = 'P004' AND no_item = 4;

    -- ---------- P005 · Supply Sayur Puspa Asri · status akhir: Deal ----------
    PERFORM set_konteks('A03', '2026-08-18 09:00', 'Kebutuhan sayur Hotel Puspa Asri',
                        'Proyek baru dibuat dengan 3 item (#1 Selada Keriting A, #2 Pakcoy A, #3 Timun A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P005', 'Supply Sayur Puspa Asri', '2026-08-18', 'M008', 'A03');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P005', 1, 'K04', 'A', 120, 18500, 900, 26000),
    ('P005', 2, 'K05', 'A', 100,  7500, 900, 12000),
    ('P005', 3, 'K10', 'A', 150,  8000, 900, 11000);

    PERFORM set_konteks('A03', '2026-08-19 10:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Menerima Tawaran' WHERE id_proyek = 'P005';
    PERFORM set_konteks('A03', '2026-08-21 09:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P005';
    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk) VALUES
    ('S006', 'P005', 1, 'M009', 'K04', 'A', '2026-08-22'),
    ('S007', 'P005', 2, 'M003', 'K05', 'A', '2026-08-22'),
    ('S014', 'P005', 3, 'M003', 'K10', 'A', '2026-08-22');
    PERFORM set_konteks('A03', '2026-08-22 10:00', NULL,
                        'Sampel S006, S007, dan S014 dikirim untuk item #1 sampai #3.');
    UPDATE PROYEK SET status = 'Menunggu Hasil QC' WHERE id_proyek = 'P005';

    UPDATE SAMPEL_QC SET hasil = 'Lolos', tanggal_keluar = '2026-08-25' WHERE id_sampel = 'S006';
    UPDATE SAMPEL_QC SET hasil = 'Lolos', tanggal_keluar = '2026-08-26' WHERE id_sampel IN ('S007', 'S014');
    PERFORM set_konteks('A03', '2026-08-28 16:00', 'Hasil QC memenuhi spesifikasi Hotel Puspa Asri',
                        'MoU ditandatangani tanggal 28 Agu 2026 setelah sampel S006, S007 & S014 dinyatakan Lolos.');
    UPDATE PROYEK SET status = 'Deal', tanggal_mou = '2026-08-28' WHERE id_proyek = 'P005';

    -- ---------- P007 · Supply Sayur Dapur Sekar · status akhir: Belum Deal ----------
    PERFORM set_konteks('A02', '2026-08-25 10:00', 'Permintaan sayur Katering Dapur Sekar',
                        'Proyek baru dibuat dengan 2 item (#1 Pakcoy A, #2 Selada Keriting A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P007', 'Supply Sayur Dapur Sekar', '2026-08-25', 'M012', 'A02');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P007', 1, 'K05', 'A', 80,  8000, 1000, 10500),
    ('P007', 2, 'K04', 'A', 60, 19000, 1000, 23000);

    PERFORM set_konteks('A02', '2026-08-27 10:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Menerima Tawaran' WHERE id_proyek = 'P007';
    PERFORM set_konteks('A02', '2026-08-31 09:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P007';
    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
    VALUES ('S008', 'P007', 2, 'M009', 'K04', 'A', '2026-09-01');
    PERFORM set_konteks('A02', '2026-09-01 10:00', NULL,
                        'Sampel S008 dikirim untuk item #2 (Selada Keriting Grade A · Kebun Embun Pagi).');
    UPDATE PROYEK SET status = 'Menunggu Hasil QC' WHERE id_proyek = 'P007';
    UPDATE SAMPEL_QC SET hasil = 'Lolos', tanggal_keluar = '2026-09-04' WHERE id_sampel = 'S008';

    PERFORM set_konteks('A02', '2026-09-12 13:10', 'Klien menunda jadwal pengadaan hingga kuartal berikutnya',
                        'Negosiasi dihentikan sementara oleh klien.');
    UPDATE PROYEK SET status = 'Belum Deal' WHERE id_proyek = 'P007';

    -- ---------- P006 · Supply Kentang Cemara · status akhir: Kirim Sampel ----------
    PERFORM set_konteks('A03', '2026-09-02 09:00', 'Permintaan kentang dan wortel Swalayan Cemara',
                        'Proyek baru dibuat dengan 3 item (#1 Kentang A, #2 Kentang B, #3 Wortel A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P006', 'Supply Kentang Cemara', '2026-09-02', 'M011', 'A03');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P006', 1, 'K09', 'A', 600, 13500, 600, 17500),
    ('P006', 2, 'K09', 'B', 400, 11500, 600, 14500),   -- komoditas sama, grade beda
    ('P006', 3, 'K07', 'A', 300, 10000, 600, 13500);

    PERFORM set_konteks('A03', '2026-09-08 10:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Menerima Tawaran' WHERE id_proyek = 'P006';
    PERFORM set_konteks('A03', '2026-09-15 09:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P006';

    -- ---------- P009 · Supply Bumbu Lembah Hijau · status akhir: Menunggu Hasil QC ----------
    PERFORM set_konteks('A06', '2026-09-20 10:00', 'Permintaan bumbu Lembah Hijau Farm',
                        'Proyek baru dibuat dengan 2 item (#1 Bawang Putih A, #2 Jahe A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P009', 'Supply Bumbu Lembah Hijau', '2026-09-20', 'M003', 'A06');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P009', 1, 'K02', 'A', 400, 22000, 500, 22000),
    ('P009', 2, 'K08', 'A', 150, 17000, 500, 24000);

    PERFORM set_konteks('A06', '2026-09-25 10:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Menerima Tawaran' WHERE id_proyek = 'P009';
    PERFORM set_konteks('A06', '2026-10-01 09:00', NULL, NULL);
    UPDATE PROYEK SET status = 'Kirim Sampel' WHERE id_proyek = 'P009';
    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
    VALUES ('S009', 'P009', 1, 'M004', 'K02', 'A', '2026-10-14');
    PERFORM set_konteks('A06', '2026-10-14 09:45', 'Pengujian kualitas bumbu dari Tani Makmur Sejahtera & Agro Kabut',
                        'Sampel S009 dikirim untuk item #1 (Bawang Putih Grade A · Tani Makmur Sejahtera).');
    UPDATE PROYEK SET status = 'Menunggu Hasil QC' WHERE id_proyek = 'P009';
    -- sampel item #2 menyusul saat proyek sudah Menunggu Hasil QC
    INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
    VALUES ('S010', 'P009', 2, 'M010', 'K08', 'A', '2026-10-23');

    -- ---------- P008 · Supply Tomat Agro Kabut · status akhir: Approach ----------
    PERFORM set_konteks('A01', '2026-10-05 10:00', 'Permintaan tomat cherry Agro Kabut Lestari',
                        'Proyek baru dibuat dengan 1 item (#1 Tomat Cherry A).');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P008', 'Supply Tomat Agro Kabut', '2026-10-05', 'M010', 'A01');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg) VALUES
    ('P008', 1, 'K03', 'A', 200, 27000, 800, 35000);

    -- ---------- P010 · Supply Jahe Pangan Sentosa · status akhir: Approach (harga belum ditetapkan) ----------
    PERFORM set_konteks('A07', '2026-10-12 08:30', 'Permintaan awal dari tim procurement Pangan Sentosa Food',
                        'Proyek baru dibuat dengan 1 item (#1 Jahe Grade A), harga menunggu finalisasi.');
    INSERT INTO PROYEK (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
    VALUES ('P010', 'Supply Jahe Pangan Sentosa', '2026-10-12', 'M005', 'A07');
    INSERT INTO ITEM_PROYEK (id_proyek, no_item, id_komoditas, grade, qty_kg) VALUES
    ('P010', 1, 'K08', 'A', 250);

    PERFORM set_konteks(NULL, NULL, NULL, NULL);

    -- =================================================================
    -- TRANSAKSI_KAS + subtype (dicatat oleh CFO, A04)
    -- =================================================================
    INSERT INTO TRANSAKSI_KAS (id_transaksi, tanggal, jenis, nominal, metode_bayar, keterangan, id_anggota, id_proyek) VALUES
    ('T001', '2026-05-15', 'PENGELUARAN',  120000, 'QRIS',     NULL,                                 'A04', NULL),
    ('T002', '2026-06-10', 'PENGELUARAN',  250000, 'QRIS',     NULL,                                 'A04', NULL),
    ('T003', '2026-07-12', 'PENGELUARAN',  150000, 'Tunai',    NULL,                                 'A04', 'P001'),
    ('T004', '2026-07-20', 'PENGELUARAN',   60000, 'Transfer', NULL,                                 'A04', 'P001'),
    ('T005', '2026-07-25', 'PENGELUARAN',   85000, 'Transfer', NULL,                                 'A04', 'P002'),
    ('T006', '2026-08-12', 'PENGELUARAN', 3900000, 'Transfer', NULL,                                 'A04', 'P004'),
    ('T007', '2026-08-13', 'PENGELUARAN',  200000, 'Tunai',    NULL,                                 'A04', 'P004'),
    ('T008', '2026-08-20', 'PEMASUKAN',   4940000, 'Transfer', NULL,                                 'A04', 'P004'),
    ('T009', '2026-08-24', 'PENGELUARAN',   75000, 'Transfer', NULL,                                 'A04', 'P005'),
    ('T010', '2026-08-30', 'PENGELUARAN',   90000, 'Transfer', NULL,                                 'A04', 'P007'),
    ('T011', '2026-09-05', 'PENGELUARAN', 4170000, 'Transfer', NULL,                                 'A04', 'P005'),
    ('T012', '2026-09-05', 'PENGELUARAN',  333000, 'Tunai',    NULL,                                 'A04', 'P005'),
    ('T013', '2026-09-10', 'PENGELUARAN', 3900000, 'Transfer', NULL,                                 'A04', 'P004'),
    ('T014', '2026-09-11', 'PENGELUARAN',  200000, 'Tunai',    NULL,                                 'A04', 'P004'),
    ('T015', '2026-09-18', 'PEMASUKAN',   4940000, 'Transfer', NULL,                                 'A04', 'P004'),
    ('T016', '2026-09-22', 'PEMASUKAN',   5970000, 'Transfer', NULL,                                 'A04', 'P005'),
    ('T017', '2026-10-03', 'PENGELUARAN', 4170000, 'Transfer', NULL,                                 'A04', 'P005'),
    ('T018', '2026-10-03', 'PENGELUARAN',  333000, 'Tunai',    NULL,                                 'A04', 'P005'),
    ('T019', '2026-10-08', 'PENGELUARAN', 3900000, 'Transfer', NULL,                                 'A04', 'P004'),
    ('T020', '2026-10-09', 'PENGELUARAN',  200000, 'Tunai',    NULL,                                 'A04', 'P004'),
    ('T021', '2026-10-14', 'PENGELUARAN',   80000, 'Transfer', NULL,                                 'A04', 'P009'),
    ('T022', '2026-10-15', 'PEMASUKAN',   4940000, 'Transfer', NULL,                                 'A04', 'P004'),
    ('T023', '2026-10-20', 'PENGELUARAN',  150000, 'QRIS',     'Internet tim',                       'A04', NULL),
    ('T024', '2026-10-22', 'PEMASUKAN',   5970000, 'Transfer', NULL,                                 'A04', 'P005'),
    ('T025', '2026-10-23', 'PENGELUARAN',   70000, 'Transfer', NULL,                                 'A04', 'P009'),
    ('T026', '2026-10-24', 'PENGELUARAN',   65000, 'Transfer', NULL,                                 'A04', 'P006'),
    ('T027', '2026-05-02', 'PEMASUKAN',   5000000, 'Transfer', 'Setoran modal awal pendiri NOFO',    'A04', NULL),
    ('T028', '2026-09-10', 'PEMASUKAN',   2500000, 'Transfer', 'Hibah program pembinaan agribisnis', 'A04', NULL);

    INSERT INTO PEMASUKAN (id_transaksi, sumber_pemasukan, no_invoice, id_mitra) VALUES
    ('T008', 'Pembayaran Client', 'INV-2026-001', 'M006'),
    ('T015', 'Pembayaran Client', 'INV-2026-002', 'M006'),
    ('T016', 'Pembayaran Client', 'INV-2026-003', 'M008'),
    ('T022', 'Pembayaran Client', 'INV-2026-004', 'M006'),
    ('T024', 'Pembayaran Client', 'INV-2026-005', 'M008'),
    ('T027', 'Modal',             NULL,           NULL),
    ('T028', 'Hibah',             NULL,           NULL);

    INSERT INTO PENGELUARAN (id_transaksi, kategori_biaya, id_mitra) VALUES
    ('T001', 'Operasional',      NULL),
    ('T002', 'Operasional',      NULL),
    ('T003', 'Ongkir',           NULL),
    ('T004', 'Pembelian Sampel', 'M007'),
    ('T005', 'Transport',        NULL),
    ('T006', 'Pembelian Barang', 'M003'),
    ('T007', 'Ongkir',           NULL),
    ('T009', 'Pembelian Sampel', 'M009'),
    ('T010', 'Transport',        NULL),
    ('T011', 'Pembelian Barang', 'M009'),
    ('T012', 'Ongkir',           NULL),
    ('T013', 'Pembelian Barang', 'M003'),
    ('T014', 'Ongkir',           NULL),
    ('T017', 'Pembelian Barang', 'M009'),
    ('T018', 'Ongkir',           NULL),
    ('T019', 'Pembelian Barang', 'M003'),
    ('T020', 'Ongkir',           NULL),
    ('T021', 'Pembelian Sampel', 'M004'),
    ('T023', 'Operasional',      NULL),
    ('T025', 'Pembelian Sampel', 'M010'),
    ('T026', 'Transport',        NULL);
END
$seed$;


-- =====================================================================
-- 7. CEK HASIL
-- =====================================================================

-- 7a. jumlah record per tabel
SELECT 'MITRA' AS tabel, COUNT(*) AS jumlah FROM MITRA
UNION ALL SELECT 'CLIENT',          COUNT(*) FROM CLIENT
UNION ALL SELECT 'SUPPLIER',        COUNT(*) FROM SUPPLIER
UNION ALL SELECT 'ANGGOTA_TIM',     COUNT(*) FROM ANGGOTA_TIM
UNION ALL SELECT 'KOMODITAS',       COUNT(*) FROM KOMODITAS
UNION ALL SELECT 'PROYEK',          COUNT(*) FROM PROYEK
UNION ALL SELECT 'RIWAYAT_PROYEK',  COUNT(*) FROM RIWAYAT_PROYEK
UNION ALL SELECT 'ITEM_PROYEK',     COUNT(*) FROM ITEM_PROYEK
UNION ALL SELECT 'PRODUK_SUPPLIER', COUNT(*) FROM PRODUK_SUPPLIER
UNION ALL SELECT 'SAMPEL_QC',       COUNT(*) FROM SAMPEL_QC
UNION ALL SELECT 'TRANSAKSI_KAS',   COUNT(*) FROM TRANSAKSI_KAS
UNION ALL SELECT 'PEMASUKAN',       COUNT(*) FROM PEMASUKAN
UNION ALL SELECT 'PENGELUARAN',     COUNT(*) FROM PENGELUARAN;

-- 7b. status proyek (harus sama dengan dashboard)
SELECT p.id_proyek, p.nama_proyek, m.nama_mitra AS client, a.nama AS pic,
       p.tanggal_dibuat, p.tanggal_mou, p.status
FROM PROYEK p
JOIN MITRA m       ON m.id_mitra = p.id_mitra
JOIN ANGGOTA_TIM a ON a.id_anggota = p.id_anggota
ORDER BY p.id_proyek;

-- 7c. riwayat proyek
SELECT id_riwayat, id_proyek, id_anggota, waktu_perubahan, jenis_perubahan,
       status_lama, status_baru, detail_perubahan, alasan_perubahan
FROM RIWAYAT_PROYEK
ORDER BY id_proyek, waktu_perubahan, id_riwayat;

-- 7d. status QC per item & margin
SELECT q.*, i.margin_kg
FROM V_STATUS_QC_ITEM q
JOIN ITEM_PROYEK i USING (id_proyek, no_item)
ORDER BY id_proyek, no_item;

-- 7e. saldo kas
SELECT * FROM V_SALDO_KAS;
