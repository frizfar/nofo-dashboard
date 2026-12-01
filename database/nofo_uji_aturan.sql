-- =====================================================================
-- NOFO - Uji Aturan Database
-- Jalankan SETELAH nofo.sql. Semua perintah di bawah SENGAJA salah,
-- jadi hasil yang benar adalah ERROR dengan pesan sesuai komentar.
-- Jalankan satu per satu (Ctrl+Enter) supaya pesan error-nya kelihatan.
-- Tidak ada data yang berubah karena semua perintah ditolak.
-- =====================================================================

-- 1. Mitra tanpa peran client/supplier
--    -> Mitra M099 wajib jadi CLIENT atau SUPPLIER (minimal satu peran)
INSERT INTO MITRA VALUES ('M099', 'PT Uji Coba', '6281200000099');

-- 2. Nomor WA tidak diawali 62
--    -> melanggar CHECK kontak_wa
DO $$ BEGIN
    INSERT INTO MITRA VALUES ('M098', 'PT Uji WA', '081200000098');
    INSERT INTO CLIENT VALUES ('M098', 'Retail modern');
END $$;

-- 3. Proyek baru langsung berstatus Deal
--    -> Proyek baru harus mulai dari status Approach
DO $$ BEGIN
    INSERT INTO PROYEK (id_proyek, nama_proyek, id_mitra, id_anggota, status, tanggal_mou)
    VALUES ('P099', 'Proyek Uji', 'M001', 'A01', 'Deal', CURRENT_DATE);
    INSERT INTO ITEM_PROYEK (id_proyek, id_komoditas, grade, qty_kg) VALUES ('P099', 'K01', 'A', 10);
END $$;

-- 4. Proyek tanpa item
--    -> Proyek P099 wajib punya minimal satu item
INSERT INTO PROYEK (id_proyek, nama_proyek, id_mitra, id_anggota)
VALUES ('P099', 'Proyek Uji', 'M001', 'A01');

-- 5. Lompat status Approach -> Deal
--    -> Status Approach tidak boleh langsung pindah ke Deal
UPDATE PROYEK SET status = 'Deal', tanggal_mou = '2026-10-20' WHERE id_proyek = 'P008';

-- 6. Deal padahal item #1 P001 belum lolos QC
--    -> Proyek P001 belum bisa Deal: masih ada item yang belum lolos QC
UPDATE PROYEK SET status = 'Deal', tanggal_mou = '2026-10-25' WHERE id_proyek = 'P001';

-- 7. Kosongkan tanggal MoU proyek yang sudah Deal
--    -> melanggar CHECK (status <> 'Deal' OR tanggal_mou IS NOT NULL)
UPDATE PROYEK SET tanggal_mou = NULL WHERE id_proyek = 'P004';

-- 8. Komoditas + grade sama dua kali dalam satu proyek
--    -> duplicate key, unique (id_proyek, id_komoditas, grade)
INSERT INTO ITEM_PROYEK (id_proyek, id_komoditas, grade, qty_kg) VALUES ('P006', 'K09', 'A', 100);

-- 9. Grade di luar A/B/C
--    -> melanggar CHECK domain grade_komoditas
INSERT INTO ITEM_PROYEK (id_proyek, id_komoditas, grade, qty_kg) VALUES ('P006', 'K10', 'D', 100);

-- 10. Ubah no_item
--    -> no_item dan id_proyek item bersifat permanen, tidak boleh diubah
UPDATE ITEM_PROYEK SET no_item = 9 WHERE id_proyek = 'P006' AND no_item = 3;

-- 11. Hapus item yang pernah disampel
--    -> FK dari SAMPEL_QC, item masih dipakai sampel
DELETE FROM ITEM_PROYEK WHERE id_proyek = 'P001' AND no_item = 1;

-- 12. Hapus satu-satunya item proyek
--    -> Proyek P008 wajib punya minimal satu item
DELETE FROM ITEM_PROYEK WHERE id_proyek = 'P008';

-- 13. Kosongkan harga item di proyek yang sudah Deal
--    -> Proyek P005 sudah Deal: harga item wajib lengkap
UPDATE ITEM_PROYEK SET harga_jual_kg = NULL WHERE id_proyek = 'P005' AND no_item = 1;

-- 14. Sampel grade beda dari item (item #2 P006 minta Kentang grade B)
--    -> FK ke ITEM_PROYEK, kombinasi (P006, 2, K09, A) tidak ada
INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
VALUES ('S099', 'P006', 2, 'M009', 'K09', 'A', '2026-10-20');

-- 15. Sampel dari supplier yang tidak menawarkan produk itu
--    -> FK ke PRODUK_SUPPLIER, (M004, K09, A) tidak ada di katalog
INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
VALUES ('S099', 'P006', 1, 'M004', 'K09', 'A', '2026-10-20');

-- 16. Dua sampel Menunggu untuk item yang sama (item #2 P001 masih menunggu S005)
--    -> duplicate key uq_sampel_menunggu
INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
VALUES ('S099', 'P001', 2, 'M004', 'K02', 'A', '2026-10-20');

-- 17. Sampel baru untuk item yang sudah lolos (item #1 P004)
--    -> Item #1 proyek P004 sudah lolos QC, tidak perlu sampel baru
INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
VALUES ('S099', 'P004', 1, 'M009', 'K07', 'A', '2026-09-01');

-- 18. Tanggal masuk sampel sebelum proyek dibuat
--    -> Tanggal masuk sampel (2026-08-01) sebelum proyek dibuat (2026-09-02)
INSERT INTO SAMPEL_QC (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade, tanggal_masuk)
VALUES ('S099', 'P006', 1, 'M009', 'K09', 'A', '2026-08-01');

-- 19. Hasil Tidak Lolos tanpa alasan
--    -> melanggar CHECK alasan wajib jika Tidak Lolos
UPDATE SAMPEL_QC SET hasil = 'Tidak Lolos', tanggal_keluar = '2026-10-25' WHERE id_sampel = 'S005';

-- 20. Ubah hasil QC yang sudah final
--    -> Hasil QC sampel S001 sudah final (Tidak Lolos), tidak boleh diubah
UPDATE SAMPEL_QC SET hasil = 'Lolos', alasan = NULL WHERE id_sampel = 'S001';

-- 21. Hapus sampel yang sudah ada hasilnya
--    -> Sampel S003 sudah ada hasilnya, riwayat QC tidak boleh dihapus
DELETE FROM SAMPEL_QC WHERE id_sampel = 'S003';

-- 22. Edit riwayat
--    -> Riwayat proyek tidak boleh diubah atau dihapus
UPDATE RIWAYAT_PROYEK SET alasan_perubahan = 'diubah' WHERE id_proyek = 'P001';

-- 23. Hapus riwayat
--    -> Riwayat proyek tidak boleh diubah atau dihapus
DELETE FROM RIWAYAT_PROYEK WHERE id_proyek = 'P001';

-- 24. Hapus client yang masih punya proyek
--    -> FK dari PROYEK (ON DELETE RESTRICT)
DELETE FROM MITRA WHERE id_mitra = 'M001';

-- 25. Pembayaran client tanpa nomor invoice
--    -> melanggar CHECK pembayaran client wajib ada invoice
DO $$ BEGIN
    INSERT INTO TRANSAKSI_KAS VALUES ('T099', '2026-10-25', 'PEMASUKAN', 500000, 'Transfer', NULL, 'A04', 'P005');
    INSERT INTO PEMASUKAN (id_transaksi, sumber_pemasukan, no_invoice, id_mitra) VALUES ('T099', 'Pembayaran Client', NULL, 'M008');
END $$;

-- 26. Nomor invoice kembar
--    -> duplicate key pemasukan_no_invoice_key
DO $$ BEGIN
    INSERT INTO TRANSAKSI_KAS VALUES ('T099', '2026-10-25', 'PEMASUKAN', 500000, 'Transfer', NULL, 'A04', 'P005');
    INSERT INTO PEMASUKAN (id_transaksi, sumber_pemasukan, no_invoice, id_mitra) VALUES ('T099', 'Pembayaran Client', 'INV-2026-005', 'M008');
END $$;

-- 27. Pembayaran dari client yang bukan pemilik proyek (P005 milik M008)
--    -> Transaksi T099: client pembayar beda dengan client proyek P005
DO $$ BEGIN
    INSERT INTO TRANSAKSI_KAS VALUES ('T099', '2026-10-25', 'PEMASUKAN', 500000, 'Transfer', NULL, 'A04', 'P005');
    INSERT INTO PEMASUKAN (id_transaksi, sumber_pemasukan, no_invoice, id_mitra) VALUES ('T099', 'Pembayaran Client', 'INV-2026-099', 'M006');
END $$;

-- 28. Pembayaran client tanpa proyek
--    -> Transaksi T099: pembayaran client wajib terkait proyek
DO $$ BEGIN
    INSERT INTO TRANSAKSI_KAS VALUES ('T099', '2026-10-25', 'PEMASUKAN', 500000, 'Transfer', NULL, 'A04', NULL);
    INSERT INTO PEMASUKAN (id_transaksi, sumber_pemasukan, no_invoice, id_mitra) VALUES ('T099', 'Pembayaran Client', 'INV-2026-099', 'M008');
END $$;

-- 29. Transaksi tanpa subtype
--    -> Transaksi T099 berjenis PENGELUARAN tapi belum ada di tabel PENGELUARAN
INSERT INTO TRANSAKSI_KAS VALUES ('T099', '2026-10-25', 'PENGELUARAN', 100000, 'Tunai', NULL, 'A04', NULL);

-- 30. Transaksi PENGELUARAN dimasukkan ke tabel PEMASUKAN (melanggar disjoint)
--    -> FK (id_transaksi, jenis) ke TRANSAKSI_KAS tidak cocok
DO $$ BEGIN
    INSERT INTO TRANSAKSI_KAS VALUES ('T099', '2026-10-25', 'PENGELUARAN', 100000, 'Tunai', NULL, 'A04', NULL);
    INSERT INTO PEMASUKAN (id_transaksi, sumber_pemasukan) VALUES ('T099', 'Lainnya');
END $$;

-- 31. Pembelian barang tanpa supplier
--    -> melanggar CHECK pembelian barang/sampel wajib ada supplier
DO $$ BEGIN
    INSERT INTO TRANSAKSI_KAS VALUES ('T099', '2026-10-25', 'PENGELUARAN', 100000, 'Transfer', NULL, 'A04', 'P005');
    INSERT INTO PENGELUARAN (id_transaksi, kategori_biaya, id_mitra) VALUES ('T099', 'Pembelian Barang', NULL);
END $$;

-- 32. Username kembar
--    -> duplicate key anggota_tim_username_key
INSERT INTO ANGGOTA_TIM (id_anggota, nama, jabatan, username, password_hash)
VALUES ('A99', 'Uji', 'Anggota', 'arya.ceo', 'x');

-- 33. Geser tanggal dibuat proyek melewati tanggal masuk sampel pertama (S001 masuk 2026-05-25)
--    -> Tanggal dibuat proyek P001 tidak boleh sesudah tanggal masuk sampel pertamanya
UPDATE PROYEK SET tanggal_dibuat = '2026-06-01' WHERE id_proyek = 'P001';
