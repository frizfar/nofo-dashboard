<?php
// =====================================================================
// GET api/index.php?ep=data
// Semua data untuk dashboard dalam satu kali ambil, bentuknya sama persis
// dengan variabel di assets/js/dashboard.js (MITRA, PROYEK, ITEM, dst).
// Data disaring sesuai jabatan: kas hanya untuk CEO/CFO, awalan hash
// password hanya untuk CTO (hash lengkap tidak pernah dikirim).
// =====================================================================
require __DIR__ . '/../includes/api.php';

api_jalankan('GET', null, function (array $in, array $u) {
    $lihatKas = punya_hak('kelola_kas', $u);
    $lihatHash = punya_hak('kelola_tim', $u);

    $json = q_nilai(<<<'SQL'
SELECT json_build_object(
  'MITRA', COALESCE((
      SELECT json_object_agg(m.id_mitra, json_build_object(
               'nama', m.nama_mitra,
               'isClient', c.id_mitra IS NOT NULL,
               'isSupplier', s.id_mitra IS NOT NULL,
               'wa', m.kontak_wa,
               'segmen', COALESCE(c.segmen_pasar, ''),
               'lokasi', COALESCE(s.lokasi_sentra, '')) ORDER BY m.id_mitra)
      FROM MITRA m
      LEFT JOIN CLIENT c USING (id_mitra)
      LEFT JOIN SUPPLIER s USING (id_mitra)), '{}'::json),

  'ANGGOTA', COALESCE((
      SELECT json_object_agg(id_anggota, json_strip_nulls(json_build_object(
               'nama', nama, 'username', username, 'jabatan', jabatan, 'status', status_akun,
               'password_hash', CASE WHEN $1 THEN LEFT(password_hash, 7) END)) ORDER BY id_anggota)
      FROM ANGGOTA_TIM), '{}'::json),

  'KOM', COALESCE((
      SELECT json_object_agg(id_komoditas, nama_komoditas ORDER BY id_komoditas)
      FROM KOMODITAS), '{}'::json),

  'PRODUK', COALESCE((
      SELECT json_agg(json_build_object(
               's', id_mitra, 'k', id_komoditas, 'g', grade,
               'harga', harga_beli_kg, 'kap', kapasitas_kg_minggu) ORDER BY id_mitra, id_komoditas, grade)
      FROM PRODUK_SUPPLIER), '[]'::json),

  'PROYEK', COALESCE((
      SELECT json_agg(json_build_object(
               'id', id_proyek, 'nama', nama_proyek, 'm', id_mitra, 'pic', id_anggota,
               'tanggal_dibuat', tanggal_dibuat, 'tanggal_mou', COALESCE(tanggal_mou::text, ''),
               'status', status) ORDER BY id_proyek DESC)
      FROM PROYEK), '[]'::json),

  'ITEM', COALESCE((
      SELECT json_agg(json_build_object(
               'p', id_proyek, 'no', no_item, 'k', id_komoditas, 'grade', grade, 'qty', qty_kg,
               'beli', harga_beli_kg, 'ongkir', ongkir_kg, 'jual', harga_jual_kg) ORDER BY id_proyek, no_item)
      FROM ITEM_PROYEK), '[]'::json),

  'RIWAYAT_PROYEK', COALESCE((
      SELECT json_agg(json_build_object(
               'id', id_riwayat, 'p', id_proyek, 'ang', id_anggota,
               'waktu', to_char(waktu_perubahan, 'YYYY-MM-DD HH24:MI'),
               'jenis', jenis_perubahan, 'status_lama', COALESCE(status_lama, ''),
               'status_baru', status_baru, 'detail', detail_perubahan,
               'alasan', COALESCE(alasan_perubahan, '')) ORDER BY id_riwayat)
      FROM RIWAYAT_PROYEK), '[]'::json),

  'SAMPEL', COALESCE((
      SELECT json_agg(json_build_object(
               'id', id_sampel, 'p', id_proyek, 'no', no_item, 's', id_mitra, 'k', id_komoditas, 'g', grade,
               'masuk', tanggal_masuk, 'keluar', COALESCE(tanggal_keluar::text, ''),
               'hasil', hasil, 'alasan', COALESCE(alasan, '')) ORDER BY tanggal_masuk DESC, id_sampel DESC)
      FROM SAMPEL_QC), '[]'::json),

  'KAS', CASE WHEN $2 THEN COALESCE((
      SELECT json_agg(json_strip_nulls(json_build_object(
               'id', t.id_transaksi, 'tgl', t.tanggal, 'jenis', t.jenis, 'nom', t.nominal,
               'metode', t.metode_bayar, 'ket', COALESCE(t.keterangan, ''), 'ang', t.id_anggota,
               'p', COALESCE(t.id_proyek, ''),
               'sumber', pm.sumber_pemasukan,
               'inv', CASE WHEN pm.id_transaksi IS NOT NULL THEN COALESCE(pm.no_invoice, '') END,
               'kat', pk.kategori_biaya,
               'm', COALESCE(pm.id_mitra, pk.id_mitra, ''))) ORDER BY t.id_transaksi DESC)
      FROM TRANSAKSI_KAS t
      LEFT JOIN PEMASUKAN pm USING (id_transaksi)
      LEFT JOIN PENGELUARAN pk USING (id_transaksi)), '[]'::json)
    ELSE '[]'::json END
)
SQL
    , [$lihatHash, $lihatKas]);

    return [
        'hari_ini' => date('Y-m-d'),
        'data'     => json_decode($json, true),
    ];
});
