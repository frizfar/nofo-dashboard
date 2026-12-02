<?php
// =====================================================================
// POST api/index.php?ep=mitra_hapus  (CEO, COO, CMO, CFO)
// Hapus klien. Kalau mitra itu juga supplier, hanya peran kliennya yang dicabut.
// Klien yang punya proyek atau pembayaran tidak boleh dihapus.
// Input: {id}
// =====================================================================
require __DIR__ . '/../includes/mitra.php';

api_jalankan('POST', 'kelola_proyek', function (array $in, array $u) {
    $id = id_valid($in, 'id', 'Klien', 'M');
    $m = mitra_kunci($id);
    if (!$m['is_client']) {
        throw new GagalApi("{$m['nama_mitra']} bukan klien.", 409);
    }
    $proyek = array_column(q_semua('SELECT id_proyek FROM proyek WHERE id_mitra = $1 ORDER BY id_proyek', [$id]), 'id_proyek');
    if ($proyek) {
        throw new GagalApi("{$m['nama_mitra']} memiliki riwayat " . count($proyek) . ' proyek (' . implode(', ', $proyek)
            . '). Klien dengan riwayat proyek tidak boleh dihapus agar data proyek & kas tetap utuh.', 409);
    }
    if (q_nilai('SELECT 1 FROM pemasukan WHERE id_mitra = $1 LIMIT 1', [$id])) {
        throw new GagalApi("{$m['nama_mitra']} masih tercatat di transaksi kas.", 409);
    }

    if ($m['is_supplier']) {
        q('DELETE FROM client WHERE id_mitra = $1', [$id]);
    } else {
        q('DELETE FROM mitra WHERE id_mitra = $1', [$id]);   // CLIENT ikut terhapus (ON DELETE CASCADE)
    }
    return ['pesan' => "{$m['nama_mitra']} dihapus dari daftar klien."];
});
