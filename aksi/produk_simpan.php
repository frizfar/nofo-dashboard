<?php
// =====================================================================
// POST api/index.php?ep=produk_simpan  (CEO, COO)
// Tambah / ubah penawaran di katalog supplier (PRODUK_SUPPLIER, entitas lemah
// dengan kunci supplier + komoditas + grade).
// Produk yang sudah dipakai sampel QC hanya boleh diubah harga & kapasitasnya.
// Input: {lama?: {s, k, g}, s, k, g, harga, kap}
// =====================================================================
require __DIR__ . '/../includes/api.php';

api_jalankan('POST', 'kelola_qc', function (array $in, array $u) {
    $s = id_valid($in, 's', 'supplier', 'M');
    $k = id_valid($in, 'k', 'komoditas', 'K');
    $g = pilihan($in, 'g', 'grade', GRADE_LIST);
    $harga = angka($in, 'harga', 'Harga/kg', true, 0, true, 9999999999);
    $kap = angka($in, 'kap', 'Kapasitas', true, 0, true, 99999999);

    $sup = q_satu('SELECT m.nama_mitra FROM supplier s JOIN mitra m USING (id_mitra) WHERE s.id_mitra = $1', [$s]);
    if ($sup === null) {
        throw new GagalApi('Supplier tidak ditemukan.');
    }
    $namaKom = q_nilai('SELECT nama_komoditas FROM komoditas WHERE id_komoditas = $1', [$k]);
    if ($namaKom === null) {
        throw new GagalApi('Komoditas tidak ditemukan.');
    }

    $lama = $in['lama'] ?? null;
    $kunciLama = is_array($lama) ? [(string) ($lama['s'] ?? ''), (string) ($lama['k'] ?? ''), (string) ($lama['g'] ?? '')] : null;
    $gantiKunci = $kunciLama !== null && $kunciLama !== [$s, $k, $g];

    if (($kunciLama === null || $gantiKunci)
        && q_nilai('SELECT 1 FROM produk_supplier WHERE id_mitra = $1 AND id_komoditas = $2 AND grade = $3', [$s, $k, $g])) {
        throw new GagalApi("{$sup['nama_mitra']} sudah punya penawaran $namaKom Grade $g. Ubah data yang sudah ada.", 409);
    }

    if ($kunciLama !== null) {
        if (q_nilai('SELECT 1 FROM produk_supplier WHERE id_mitra = $1 AND id_komoditas = $2 AND grade = $3 FOR UPDATE', $kunciLama) === null) {
            throw new GagalApi('Produk katalog tidak ditemukan. Muat ulang halaman.', 404);
        }
        if ($gantiKunci && q_nilai('SELECT 1 FROM sampel_qc WHERE id_mitra = $1 AND id_komoditas = $2 AND grade = $3 LIMIT 1', $kunciLama)) {
            throw new GagalApi('Produk ini sudah dipakai di riwayat sampel QC. Hanya harga dan kapasitas yang boleh diubah.', 409);
        }
        q('UPDATE produk_supplier SET id_mitra = $4, id_komoditas = $5, grade = $6, harga_beli_kg = $7, kapasitas_kg_minggu = $8
           WHERE id_mitra = $1 AND id_komoditas = $2 AND grade = $3',
          array_merge($kunciLama, [$s, $k, $g, $harga, $kap]));
    } else {
        q('INSERT INTO produk_supplier (id_mitra, id_komoditas, grade, harga_beli_kg, kapasitas_kg_minggu)
           VALUES ($1, $2, $3, $4, $5)', [$s, $k, $g, $harga, $kap]);
    }

    return ['pesan' => "Penawaran {$sup['nama_mitra']} · $namaKom · Grade $g disimpan."];
});
