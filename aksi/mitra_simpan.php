<?php
// =====================================================================
// POST api/index.php?ep=mitra_simpan
// Tambah / ubah klien atau supplier. Satu mitra boleh punya dua peran
// (MITRA -> CLIENT dan/atau SUPPLIER, minimal satu: dijaga trigger database).
// Input: {tipe: 'klien'|'supplier', id?, nama, wa, segmen, lokasi, peran_lain: bool}
//   peran_lain = "mitra ini juga supplier" (di form klien) / "juga klien" (di form supplier)
// =====================================================================
require __DIR__ . '/../includes/mitra.php';

api_jalankan('POST', null, function (array $in, array $u) {
    $tipe = pilihan($in, 'tipe', 'jenis mitra', ['klien', 'supplier']);
    wajib_hak_peran($u, $tipe);
    $id = id_valid($in, 'id', 'Mitra', 'M', false);

    $nama = teks($in, 'nama', 'Nama mitra', 100);
    $wa = normalisasi_wa($in['wa'] ?? '');
    $lain = bendera($in, 'peran_lain');
    $isClient = $tipe === 'klien' ? true : $lain;
    $isSupplier = $tipe === 'supplier' ? true : $lain;
    $segmen = $isClient ? teks($in, 'segmen', 'Segmen pasar klien', 50) : null;
    $lokasi = $isSupplier ? teks($in, 'lokasi', 'Lokasi/daerah supplier', 100) : null;

    if ($id !== null) {
        $m = mitra_kunci($id);
        cek_nama_mitra($nama, $id);
        if ($m['is_supplier'] && !$isSupplier
            && q_nilai('SELECT 1 WHERE EXISTS (SELECT 1 FROM produk_supplier WHERE id_mitra = $1)
                                   OR EXISTS (SELECT 1 FROM sampel_qc WHERE id_mitra = $1)
                                   OR EXISTS (SELECT 1 FROM pengeluaran WHERE id_mitra = $1)', [$id])) {
            throw new GagalApi('Mitra ini masih punya produk katalog / riwayat sampel / transaksi kas, jadi status supplier tidak bisa dilepas.', 409);
        }
        if ($m['is_client'] && !$isClient
            && q_nilai('SELECT 1 WHERE EXISTS (SELECT 1 FROM proyek WHERE id_mitra = $1)
                                   OR EXISTS (SELECT 1 FROM pemasukan WHERE id_mitra = $1)', [$id])) {
            throw new GagalApi('Mitra ini masih punya proyek / pembayaran, jadi status klien tidak bisa dilepas.', 409);
        }
        q('UPDATE mitra SET nama_mitra = $2, kontak_wa = $3 WHERE id_mitra = $1', [$id, $nama, $wa]);
        simpan_peran($id, $isClient, $segmen, $isSupplier, $lokasi);
        return ['id' => $id, 'pesan' => "Data $id diperbarui."];
    }

    cek_nama_mitra($nama);
    $id = id_baru('mitra', 'id_mitra', 'M', 3);
    q('INSERT INTO mitra (id_mitra, nama_mitra, kontak_wa) VALUES ($1, $2, $3)', [$id, $nama, $wa]);
    simpan_peran($id, $isClient, $segmen, $isSupplier, $lokasi);
    return ['id' => $id, 'pesan' => "$nama ditambahkan sebagai $id."];
});
