<?php
// =====================================================================
// POST api/index.php?ep=sampel_hasil  (CEO, COO)
// Isi hasil QC sampel yang masih Menunggu. Hasil yang sudah final tidak bisa
// diubah lagi (dijaga trigger database).
// Input: {id, hasil: 'Lolos'|'Tidak Lolos', tanggal_keluar, alasan}
// =====================================================================
require __DIR__ . '/../includes/proyek.php';

api_jalankan('POST', 'kelola_qc', function (array $in, array $u) {
    $sid = id_valid($in, 'id', 'Sampel', 'S');
    $s = q_satu('SELECT s.id_sampel, s.id_proyek, s.no_item, s.tanggal_masuk, s.hasil, p.status AS status_proyek
                 FROM sampel_qc s JOIN proyek p USING (id_proyek)
                 WHERE s.id_sampel = $1 FOR UPDATE OF s', [$sid]);
    if ($s === null) {
        throw new GagalApi("Sampel $sid tidak ditemukan.", 404);
    }
    if ($s['hasil'] !== 'Menunggu') {
        throw new GagalApi('Hasil sampel sudah final dan bersifat permanen.', 409);
    }
    $hasil = pilihan($in, 'hasil', 'hasil QC', ['Lolos', 'Tidak Lolos']);
    $keluar = tanggal($in, 'tanggal_keluar', 'Tanggal keluar');
    if ($keluar < $s['tanggal_masuk']) {
        throw new GagalApi('Tanggal keluar tidak boleh sebelum tanggal masuk (' . tgl_id($s['tanggal_masuk']) . ').');
    }
    $alasan = $hasil === 'Tidak Lolos' ? teks($in, 'alasan', 'Alasan tidak lolos', 255) : null;

    q('UPDATE sampel_qc SET hasil = $2, tanggal_keluar = $3, alasan = $4 WHERE id_sampel = $1',
      [$sid, $hasil, $keluar, $alasan]);

    return [
        'pesan' => "Hasil $sid: $hasil.",
        'tawarkan_sampel_gagal' => $hasil === 'Tidak Lolos' && $s['status_proyek'] === 'Menunggu Hasil QC'
                                   && punya_hak('kelola_proyek', $u),
    ];
});
