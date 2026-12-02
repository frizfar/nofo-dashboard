<?php
// =====================================================================
// POST api/index.php?ep=item_simpan  (CEO, COO, CMO, CFO)
// Simpan seluruh daftar item satu proyek (ubah, tambah, hapus sekaligus).
// - no_item permanen: item lama tetap nomornya, item baru dapat nomor berikutnya
// - item yang sudah punya sampel QC: komoditas/grade terkunci & tidak bisa dihapus
// - proyek Deal: harga wajib lengkap + alasan wajib; tiap perubahan item
//   otomatis tercatat sebagai "Revisi Item" oleh trigger database
// Input: {id, items: [{no|null, k, grade, qty, beli, ongkir, jual}], alasan, konfirmasi_minus}
// =====================================================================
require __DIR__ . '/../includes/proyek.php';

api_jalankan('POST', 'kelola_proyek', function (array $in, array $u) {
    $id = id_valid($in, 'id', 'Proyek', 'P');
    $p = proyek_kunci($id);
    $isDeal = $p['status'] === 'Deal';
    $alasan = teks($in, 'alasan', 'Alasan perubahan', 255, false);
    $kom = daftar_komoditas();
    $items = validasi_items($in['items'] ?? null, $kom, $isDeal, bendera($in, 'konfirmasi_minus'));
    if ($isDeal && $alasan === '') {
        throw new GagalApi('Alasan perubahan wajib diisi untuk revisi item proyek berstatus Deal.');
    }

    $lama = [];
    foreach (q_semua('SELECT no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg
                      FROM item_proyek WHERE id_proyek = $1', [$id]) as $r) {
        $lama[(int) $r['no_item']] = $r;
    }
    $adaSampel = array_map('intval', array_column(
        q_semua('SELECT DISTINCT no_item FROM sampel_qc WHERE id_proyek = $1', [$id]), 'no_item'));

    $dipakai = [];
    foreach ($items as $it) {
        if ($it['no'] === null) {
            continue;
        }
        if (!isset($lama[$it['no']])) {
            throw new GagalApi("Item #{$it['no']} tidak ditemukan di proyek $id. Muat ulang halaman.");
        }
        if (isset($dipakai[$it['no']])) {
            throw new GagalApi("Item #{$it['no']} muncul dua kali.");
        }
        $dipakai[$it['no']] = true;
        $o = $lama[$it['no']];
        if (in_array($it['no'], $adaSampel, true) && ($o['id_komoditas'] !== $it['k'] || $o['grade'] !== $it['grade'])) {
            throw new GagalApi("Item #{$it['no']}: komoditas dan grade item yang sudah dipakai di Sampel QC tidak boleh diubah.");
        }
    }
    $hapus = array_values(array_diff(array_keys($lama), array_keys($dipakai)));
    foreach ($hapus as $no) {
        if (in_array($no, $adaSampel, true)) {
            throw new GagalApi("Item #$no ({$kom[$lama[$no]['id_komoditas']]}) sudah memiliki sampel QC dan tidak boleh dihapus.");
        }
    }

    // alasan berlaku untuk semua baris riwayat; detail tiap item dibuat trigger
    konteks($u, $alasan !== '' ? $alasan : null, null);

    if ($hapus) {
        q('DELETE FROM item_proyek WHERE id_proyek = $1 AND no_item = ANY($2::int[])', [$id, pg_array($hapus)]);
    }
    $berubah = 0;
    foreach ($items as $it) {
        if ($it['no'] === null) {
            continue;
        }
        $o = $lama[$it['no']];
        if ($o['id_komoditas'] === $it['k'] && $o['grade'] === $it['grade']
            && nilai_sama($o['qty_kg'], $it['qty']) && nilai_sama($o['harga_beli_kg'], $it['beli'])
            && nilai_sama($o['ongkir_kg'], $it['ongkir']) && nilai_sama($o['harga_jual_kg'], $it['jual'])) {
            continue;   // baris tidak berubah, tidak perlu di-UPDATE (dan tidak masuk riwayat)
        }
        q('UPDATE item_proyek SET id_komoditas = $3, grade = $4, qty_kg = $5,
                  harga_beli_kg = $6, ongkir_kg = $7, harga_jual_kg = $8
           WHERE id_proyek = $1 AND no_item = $2',
          [$id, $it['no'], $it['k'], $it['grade'], $it['qty'], $it['beli'], $it['ongkir'], $it['jual']]);
        $berubah++;
    }
    // nomor baru melanjutkan nomor terbesar yang pernah ada (termasuk item yang baru dihapus)
    $maxNo = max(array_merge([0], array_keys($lama), $adaSampel));
    $tambah = 0;
    foreach ($items as $it) {
        if ($it['no'] !== null) {
            continue;
        }
        q('INSERT INTO item_proyek (id_proyek, no_item, id_komoditas, grade, qty_kg, harga_beli_kg, ongkir_kg, harga_jual_kg)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
          [$id, ++$maxNo, $it['k'], $it['grade'], $it['qty'], $it['beli'], $it['ongkir'], $it['jual']]);
        $tambah++;
    }

    if (!$hapus && !$berubah && !$tambah) {
        return ['pesan' => "Tidak ada perubahan pada item proyek $id."];
    }
    return ['pesan' => "Item proyek $id disimpan (no_item permanen dipertahankan)."];
});

/** Bandingkan angka dari database ("3500.00" / null) dengan angka baru (3500 / null). */
function nilai_sama($db, $baru)
{
    if ($db === null || $baru === null) {
        return $db === null && $baru === null;
    }
    return abs(($db + 0) - $baru) < 0.005;
}
