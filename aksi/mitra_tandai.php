<?php
// =====================================================================
// POST api/index.php?ep=mitra_tandai
// Tandai mitra yang sudah ada sebagai klien atau supplier juga
// (supaya tidak ada data mitra ganda).
// Input: {id, peran: 'klien'|'supplier', segmen | lokasi}
// =====================================================================
require __DIR__ . '/../includes/mitra.php';

api_jalankan('POST', null, function (array $in, array $u) {
    $peran = pilihan($in, 'peran', 'peran mitra', ['klien', 'supplier']);
    wajib_hak_peran($u, $peran);
    $id = id_valid($in, 'id', 'Mitra', 'M');
    $m = mitra_kunci($id);

    if ($peran === 'klien') {
        if ($m['is_client']) {
            throw new GagalApi("{$m['nama_mitra']} sudah terdaftar sebagai klien.", 409);
        }
        $segmen = teks($in, 'segmen', 'Segmen pasar', 50, false);
        if ($segmen === '') {
            throw new GagalApi('Pilih segmen pasar dulu sebelum menandai sebagai klien.');
        }
        q('INSERT INTO client (id_mitra, segmen_pasar) VALUES ($1, $2)', [$id, $segmen]);
    } else {
        if ($m['is_supplier']) {
            throw new GagalApi("{$m['nama_mitra']} sudah terdaftar sebagai supplier.", 409);
        }
        $lokasi = teks($in, 'lokasi', 'Lokasi', 100, false);
        if ($lokasi === '') {
            throw new GagalApi('Isi lokasi/daerah dulu sebelum menandai sebagai supplier.');
        }
        q('INSERT INTO supplier (id_mitra, lokasi_sentra) VALUES ($1, $2)', [$id, $lokasi]);
    }

    return ['id' => $id, 'pesan' => "{$m['nama_mitra']} ($id) kini juga terdaftar sebagai $peran. Tidak ada data ganda."];
});
