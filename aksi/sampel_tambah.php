<?php
// =====================================================================
// POST api/index.php?ep=sampel_tambah  (CEO, COO)
// Catat sampel QC baru untuk satu item proyek, dari produk katalog supplier
// yang komoditas & grade-nya sama persis dengan item.
// Input: {id_proyek, no_item, produk: {s, k, g}, tanggal_masuk, hasil, tanggal_keluar, alasan}
// =====================================================================
require __DIR__ . '/../includes/proyek.php';

api_jalankan('POST', 'kelola_qc', function (array $in, array $u) {
    $idp = id_valid($in, 'id_proyek', 'proyek', 'P');
    $p = proyek_kunci($idp);
    $no = $in['no_item'] ?? null;
    if (!is_numeric($no) || (int) $no != $no) {
        throw new GagalApi('Pilih item proyek terlebih dahulu.');
    }
    $masuk = tanggal($in, 'tanggal_masuk', 'Tanggal masuk');
    $hasil = pilihan($in, 'hasil', 'hasil QC', ['Menunggu', 'Lolos', 'Tidak Lolos']);
    $keluar = null;
    $alasan = null;
    if ($hasil !== 'Menunggu') {
        $keluar = tanggal($in, 'tanggal_keluar', 'Tanggal keluar');
        if ($keluar < $masuk) {
            throw new GagalApi('Tanggal keluar tidak boleh sebelum tanggal masuk (' . tgl_id($masuk) . ').');
        }
        if ($hasil === 'Tidak Lolos') {
            $alasan = teks($in, 'alasan', 'Alasan tidak lolos', 255);
        }
    }

    [$sid, $it, $supplier] = sampel_baru($p, (int) $no, $in['produk'] ?? null, $masuk, $hasil, $keluar, $alasan);
    $kom = daftar_komoditas();

    return [
        'id'    => $sid,
        'pesan' => "Sampel $sid ($supplier · {$kom[$it['id_komoditas']]} · Grade {$it['grade']}) ditambahkan untuk $idp · #$no.",
        // dashboard menawarkan ubah status proyek ke Sampel Gagal
        'tawarkan_sampel_gagal' => $hasil === 'Tidak Lolos' && $p['status'] === 'Menunggu Hasil QC'
                                   && punya_hak('kelola_proyek', $u),
    ];
});
