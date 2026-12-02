<?php
// =====================================================================
// POST api/index.php?ep=proyek_revisi  (CEO, COO, CMO, CFO)
// Revisi header proyek: nama, PIC, tanggal dibuat, tanggal MoU (khusus Deal).
// Proyek Deal wajib menyertakan alasan. Riwayat "Revisi Proyek" ditulis trigger.
// Input: {id, nama, pic, tanggal_dibuat, tanggal_mou, alasan}
// =====================================================================
require __DIR__ . '/../includes/proyek.php';

api_jalankan('POST', 'kelola_proyek', function (array $in, array $u) {
    $id = id_valid($in, 'id', 'Proyek', 'P');
    $p = proyek_kunci($id);
    $isDeal = $p['status'] === 'Deal';

    $nama = teks($in, 'nama', 'Nama proyek', 100);
    $pic = id_valid($in, 'pic', 'PIC', 'A');
    $dibuat = tanggal($in, 'tanggal_dibuat', 'Tanggal dibuat');
    $alasan = teks($in, 'alasan', 'Alasan perubahan', 255, false);
    $mou = $p['tanggal_mou'];

    $sampelPertama = q_nilai('SELECT MIN(tanggal_masuk) FROM sampel_qc WHERE id_proyek = $1', [$id]);
    if ($sampelPertama && $dibuat > $sampelPertama) {
        throw new GagalApi('Tanggal dibuat tidak boleh sesudah tanggal masuk sampel pertama (' . tgl_id($sampelPertama) . ').');
    }
    if ($isDeal) {
        $mou = tanggal($in, 'tanggal_mou', 'Tanggal MoU');
        if ($mou < $dibuat) {
            throw new GagalApi('Tanggal MoU (' . tgl_id($mou) . ') tidak boleh sebelum tanggal dibuat (' . tgl_id($dibuat) . ').');
        }
        if ($alasan === '') {
            throw new GagalApi('Alasan perubahan wajib diisi untuk revisi proyek berstatus Deal.');
        }
    }

    $beda = [];
    if ($p['nama_proyek'] !== $nama) {
        $beda[] = "Nama: {$p['nama_proyek']} → $nama";
    }
    if ($p['id_anggota'] !== $pic) {
        $baru = anggota_aktif($pic);
        $lama = q_nilai('SELECT nama FROM anggota_tim WHERE id_anggota = $1', [$p['id_anggota']]);
        $beda[] = "PIC: $lama → {$baru['nama']}";
    }
    if ($p['tanggal_dibuat'] !== $dibuat) {
        $beda[] = 'Tgl dibuat: ' . tgl_id($p['tanggal_dibuat']) . ' → ' . tgl_id($dibuat);
    }
    if ($p['tanggal_mou'] !== $mou) {
        $beda[] = 'Tgl MoU: ' . tgl_id($p['tanggal_mou']) . ' → ' . tgl_id($mou);
    }
    if (!$beda) {
        throw new GagalApi('Tidak ada perubahan pada header proyek.');
    }

    konteks($u, $alasan !== '' ? $alasan : 'Revisi data header proyek', implode('; ', $beda));
    q('UPDATE proyek SET nama_proyek = $2, id_anggota = $3, tanggal_dibuat = $4, tanggal_mou = $5
       WHERE id_proyek = $1', [$id, $nama, $pic, $dibuat, $mou]);

    return ['pesan' => "Header proyek $id direvisi dan dicatat di riwayat."];
});
