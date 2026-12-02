<?php
// =====================================================================
// POST api/index.php?ep=proyek_tambah  (CEO, COO, CMO, CFO)
// Proyek baru + item-itemnya dalam satu transaksi. Status awal Approach.
// Riwayat "proyek dibuat" ditulis otomatis oleh trigger database.
// Input: {nama, id_mitra, pic, tanggal_dibuat, items: [{k, grade, qty, beli, ongkir, jual}], konfirmasi_minus}
// =====================================================================
require __DIR__ . '/../includes/proyek.php';

api_jalankan('POST', 'kelola_proyek', function (array $in, array $u) {
    $nama = teks($in, 'nama', 'Nama proyek', 100);
    $klien = id_valid($in, 'id_mitra', 'klien', 'M');
    $pic = id_valid($in, 'pic', 'PIC', 'A');
    $dibuat = tanggal($in, 'tanggal_dibuat', 'Tanggal dibuat');

    if (q_nilai('SELECT 1 FROM client WHERE id_mitra = $1', [$klien]) === null) {
        throw new GagalApi('Klien yang dipilih tidak terdaftar sebagai klien.');
    }
    anggota_aktif($pic);
    $kom = daftar_komoditas();
    $items = validasi_items($in['items'] ?? null, $kom, false, bendera($in, 'konfirmasi_minus'));

    $id = id_baru('proyek', 'id_proyek', 'P', 3);
    $ringkas = [];
    foreach ($items as $i => $it) {
        $ringkas[] = '#' . ($i + 1) . ' ' . $kom[$it['k']] . ' ' . $it['grade'];
    }
    konteks($u, 'Inisiasi proyek baru',
        'Proyek baru dibuat dengan ' . count($items) . ' item (' . implode(', ', $ringkas) . ').');

    q('INSERT INTO proyek (id_proyek, nama_proyek, tanggal_dibuat, id_mitra, id_anggota)
       VALUES ($1, $2, $3, $4, $5)', [$id, $nama, $dibuat, $klien, $pic]);
    foreach ($items as $i => $it) {
        q('INSERT INTO item_proyek (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
          [$id, $i + 1, $it['k'], $it['grade'], $it['qty'], $it['beli'], $it['ongkir'], $it['jual']]);
    }

    return ['id' => $id, 'pesan' => "Proyek $id dibuat dengan status Approach."];
});
