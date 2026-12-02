<?php
// =====================================================================
// POST api/index.php?ep=produk_hapus  (CEO, COO)
// Hapus penawaran dari katalog supplier, kecuali yang sudah dipakai sampel QC.
// Input: {s, k, g}
// =====================================================================
require __DIR__ . '/../includes/api.php';

api_jalankan('POST', 'kelola_qc', function (array $in, array $u) {
    $s = id_valid($in, 's', 'supplier', 'M');
    $k = id_valid($in, 'k', 'komoditas', 'K');
    $g = pilihan($in, 'g', 'grade', GRADE_LIST);

    $x = q_satu('SELECT m.nama_mitra, km.nama_komoditas
                 FROM produk_supplier ps
                 JOIN mitra m USING (id_mitra)
                 JOIN komoditas km USING (id_komoditas)
                 WHERE ps.id_mitra = $1 AND ps.id_komoditas = $2 AND ps.grade = $3 FOR UPDATE OF ps', [$s, $k, $g]);
    if ($x === null) {
        throw new GagalApi('Produk katalog tidak ditemukan. Muat ulang halaman.', 404);
    }
    if (q_nilai('SELECT 1 FROM sampel_qc WHERE id_mitra = $1 AND id_komoditas = $2 AND grade = $3 LIMIT 1', [$s, $k, $g])) {
        throw new GagalApi("{$x['nama_mitra']} · {$x['nama_komoditas']} · Grade $g sudah dipakai di riwayat sampel QC.", 409);
    }
    q('DELETE FROM produk_supplier WHERE id_mitra = $1 AND id_komoditas = $2 AND grade = $3', [$s, $k, $g]);
    return ['pesan' => 'Produk dihapus dari katalog.'];
});
