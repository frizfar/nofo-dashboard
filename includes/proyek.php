<?php
// =====================================================================
// Fungsi bersama untuk proses bisnis utama: Pengelolaan Proyek Pengadaan
// (dipakai api/proyek_*.php, api/item_simpan.php, api/sampel_*.php)
// =====================================================================
require_once __DIR__ . '/api.php';

/** Ambil proyek dan kunci barisnya sampai transaksi selesai (supaya tidak diubah dua orang sekaligus). */
function proyek_kunci($id)
{
    $p = q_satu('SELECT id_proyek, nama_proyek, tanggal_dibuat, tanggal_mou, status, id_mitra, id_anggota
                 FROM proyek WHERE id_proyek = $1 FOR UPDATE', [$id]);
    if ($p === null) {
        throw new GagalApi("Proyek $id tidak ditemukan. Muat ulang halaman.", 404);
    }
    return $p;
}

/** Peta id_komoditas => nama_komoditas. */
function daftar_komoditas()
{
    $peta = [];
    foreach (q_semua('SELECT id_komoditas, nama_komoditas FROM komoditas') as $r) {
        $peta[$r['id_komoditas']] = $r['nama_komoditas'];
    }
    return $peta;
}

function anggota_aktif($id, $label = 'PIC')
{
    $a = q_satu("SELECT id_anggota, nama FROM anggota_tim WHERE id_anggota = $1 AND status_akun = 'Aktif'", [$id]);
    if ($a === null) {
        throw new GagalApi("$label harus anggota tim yang aktif.");
    }
    return $a;
}

/**
 * Validasi daftar item dari editor item (sama dengan validateDraft() di dashboard).
 * @param array  $rows      [{no|null, k, grade, qty, beli, ongkir, jual}, ...]
 * @param array  $kom       daftar_komoditas()
 * @param bool   $wajibHarga true kalau proyek sudah Deal
 * @param bool   $okMinus   pengguna sudah centang "tetap simpan walau margin minus"
 * @return array item yang sudah dibersihkan
 */
function validasi_items($rows, array $kom, $wajibHarga, $okMinus)
{
    if (!is_array($rows) || !count($rows)) {
        throw new GagalApi('Minimal harus ada 1 item komoditas.');
    }
    if (count($rows) > 50) {
        throw new GagalApi('Maksimal 50 item per proyek.');
    }
    $hasil = [];
    $sudah = [];
    $minus = false;
    foreach (array_values($rows) as $n => $r) {
        if (!is_array($r)) {
            throw new GagalApi('Data item tidak valid.');
        }
        $no = isset($r['no']) && $r['no'] !== null && $r['no'] !== '' ? $r['no'] : null;
        if ($no !== null && (!is_numeric($no) || (int) $no != $no || $no < 1)) {
            throw new GagalApi('Nomor item tidak valid.');
        }
        $label = 'Item ' . ($no !== null ? '#' . (int) $no : $n + 1) . ': ';
        $k = $r['k'] ?? '';
        if (!is_string($k) || !isset($kom[$k])) {
            throw new GagalApi($label . 'pilih komoditas.');
        }
        $g = $r['grade'] ?? '';
        if (!in_array($g, GRADE_LIST, true)) {
            throw new GagalApi($label . 'pilih grade global (A, B, atau C).');
        }
        if (isset($sudah["$k|$g"])) {
            throw new GagalApi($label . $kom[$k] . ' Grade ' . $g . ' sudah ada di item lain. Gabungkan qty-nya atau gunakan grade berbeda.');
        }
        $sudah["$k|$g"] = true;

        try {
            $qty = angka($r, 'qty', 'qty', true, 0, true, 99999999);
            $beli = angka($r, 'beli', 'harga beli', false, 0, true, 9999999999);
            $ongkir = angka($r, 'ongkir', 'ongkir', false, 0, false, 9999999999);
            $jual = angka($r, 'jual', 'harga jual', false, 0, true, 9999999999);
        } catch (GagalApi $e) {
            throw new GagalApi($label . lcfirst($e->getMessage()));
        }
        if ($wajibHarga && ($beli === null || $ongkir === null || $jual === null)) {
            throw new GagalApi('Proyek sudah Deal: harga beli, ongkir, dan harga jual semua item wajib diisi (item '
                . ($no !== null ? '#' . (int) $no : 'baru') . ').');
        }
        if ($beli !== null && $ongkir !== null && $jual !== null && $jual - $beli - $ongkir < 0) {
            $minus = true;
        }
        $hasil[] = ['no' => $no === null ? null : (int) $no, 'k' => $k, 'grade' => $g,
                    'qty' => $qty, 'beli' => $beli, 'ongkir' => $ongkir, 'jual' => $jual];
    }
    if ($minus && !$okMinus) {
        throw new GagalApi('Ada item dengan margin minus. Centang "Saya sudah cek, tetap simpan walau ada margin minus" sebelum menyimpan.');
    }
    return $hasil;
}

/** Item yang masih bisa dikirimi sampel? '' kalau bisa, selain itu alasannya (sama dengan dashboard). */
function alasan_tak_bisa_sampel($idProyek, $no)
{
    $r = q_satu("SELECT bool_or(hasil = 'Lolos') AS lolos, bool_or(hasil = 'Menunggu') AS tunggu
                 FROM sampel_qc WHERE id_proyek = $1 AND no_item = $2", [$idProyek, $no]);
    if ($r && $r['lolos'] === 't') {
        return 'sudah lolos QC';
    }
    if ($r && $r['tunggu'] === 't') {
        return 'masih ada sampel menunggu';
    }
    return '';
}

/**
 * Validasi & simpan satu sampel baru untuk item proyek.
 * $produk = {s, k, g} dari katalog supplier. Mengembalikan [id_sampel, item, nama supplier].
 */
function sampel_baru(array $p, $no, $produk, $masuk, $hasil = 'Menunggu', $keluar = null, $alasan = null)
{
    $it = q_satu('SELECT no_item, id_komoditas, grade FROM item_proyek WHERE id_proyek = $1 AND no_item = $2',
                 [$p['id_proyek'], $no]);
    if ($it === null) {
        throw new GagalApi('Item proyek tidak valid.');
    }
    $tak = alasan_tak_bisa_sampel($p['id_proyek'], $no);
    if ($tak !== '') {
        throw new GagalApi("Item #$no $tak, jadi tidak bisa dikirimi sampel baru.");
    }
    if (!is_array($produk) || empty($produk['s']) || empty($produk['k']) || empty($produk['g'])) {
        throw new GagalApi('Pilih produk supplier yang sesuai komoditas & grade item.');
    }
    if ($masuk < $p['tanggal_dibuat']) {
        throw new GagalApi('Tanggal masuk sampel tidak boleh sebelum tanggal dibuat proyek (' . tgl_id($p['tanggal_dibuat']) . ').');
    }
    $x = q_satu('SELECT ps.id_mitra, ps.id_komoditas, ps.grade, m.nama_mitra
                 FROM produk_supplier ps JOIN mitra m USING (id_mitra)
                 WHERE ps.id_mitra = $1 AND ps.id_komoditas = $2 AND ps.grade = $3',
                [(string) $produk['s'], (string) $produk['k'], (string) $produk['g']]);
    if ($x === null || $x['id_komoditas'] !== $it['id_komoditas'] || $x['grade'] !== $it['grade']) {
        throw new GagalApi('Komoditas & grade produk supplier harus persis sama dengan item proyek.');
    }
    $sid = id_baru('sampel_qc', 'id_sampel', 'S', 3);
    q('INSERT INTO sampel_qc (id_sampel, id_proyek, no_item, id_mitra, id_komoditas, grade,
                              tanggal_masuk, tanggal_keluar, hasil, alasan)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
      [$sid, $p['id_proyek'], $no, $x['id_mitra'], $x['id_komoditas'], $x['grade'],
       $masuk, $keluar, $hasil, $alasan === '' ? null : $alasan]);
    return [$sid, $it, $x['nama_mitra']];
}
