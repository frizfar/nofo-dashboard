<?php
// =====================================================================
// POST api/index.php?ep=komoditas_tambah  (CEO, COO)
// Tambah master komoditas. Nama tidak boleh kembar.
// Input: {nama}
// =====================================================================
require __DIR__ . '/../includes/api.php';

api_jalankan('POST', 'kelola_qc', function (array $in, array $u) {
    $nama = teks($in, 'nama', 'Nama komoditas', 100);
    $ada = q_satu('SELECT id_komoditas, nama_komoditas FROM komoditas WHERE lower(nama_komoditas) = lower($1)', [$nama]);
    if ($ada) {
        throw new GagalApi("{$ada['nama_komoditas']} sudah terdaftar sebagai {$ada['id_komoditas']}.", 409);
    }
    $id = id_baru('komoditas', 'id_komoditas', 'K', 2);
    q('INSERT INTO komoditas (id_komoditas, nama_komoditas) VALUES ($1, $2)', [$id, $nama]);
    return ['id' => $id, 'pesan' => "Komoditas $nama ditambahkan sebagai $id."];
});
