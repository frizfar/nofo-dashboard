<?php
// =====================================================================
// POST api/index.php?ep=proyek_status  (CEO, COO, CMO, CFO)
// Ubah status proyek mengikuti alur yang diizinkan (fungsi transisi_valid()).
// Riwayat "Status" ditulis otomatis oleh trigger database.
//
// Input umum: {id, ke, alasan}
// Tambahan sesuai perpindahan:
//   Kirim Sampel -> Menunggu Hasil QC : {no_item, produk: {s, k, g}, tanggal_masuk}  atau  {tanpa_sampel: true}
//   Menunggu Hasil QC -> Deal         : {tanggal_mou, sampel: [id yang lolos], tanggal_keluar}
//   Menunggu Hasil QC -> Sampel Gagal : {sampel: [id yang tidak lolos], tanggal_keluar}
//                                       atau {setelah_sampel: id} (lanjutan dari input hasil QC)
// =====================================================================
require __DIR__ . '/../includes/proyek.php';

api_jalankan('POST', 'kelola_proyek', function (array $in, array $u) {
    $id = id_valid($in, 'id', 'Proyek', 'P');
    $p = proyek_kunci($id);
    $dari = $p['status'];
    $ke = is_string($in['ke'] ?? null) ? $in['ke'] : '';
    if ($ke === $dari || q_nilai('SELECT transisi_valid($1, $2)', [$dari, $ke]) !== 't') {
        throw new GagalApi('Perpindahan status ini tidak diizinkan.', 409);
    }
    $alasan = teks($in, 'alasan', 'Alasan', 255, false);

    // ---------- Belum Deal dibuka lagi ----------
    if ($dari === 'Belum Deal') {
        if ($alasan === '') {
            throw new GagalApi('Alasan buka ulang proyek wajib diisi.');
        }
        return ubah($u, $p, $ke, $alasan, "Proyek dibuka ulang dari Belum Deal ke $ke.",
                    "Proyek $id dibuka ulang ke tahap $ke.");
    }

    // ---------- tahap mana pun -> Belum Deal ----------
    if ($ke === 'Belum Deal') {
        return ubah($u, $p, $ke, $alasan, "Status proyek diubah dari $dari menjadi Belum Deal",
                    "Status $id diubah menjadi Belum Deal.");
    }

    // ---------- Kirim Sampel -> Menunggu Hasil QC (catat sampel yang dikirim) ----------
    if ($dari === 'Kirim Sampel' && $ke === 'Menunggu Hasil QC') {
        if (bendera($in, 'tanpa_sampel')) {
            $r = q_satu("SELECT EXISTS (SELECT 1 FROM sampel_qc WHERE id_proyek = $1 AND hasil = 'Menunggu') AS tunggu,
                                NOT EXISTS (SELECT 1 FROM item_proyek i WHERE i.id_proyek = $1 AND NOT EXISTS
                                    (SELECT 1 FROM sampel_qc s WHERE s.id_proyek = i.id_proyek
                                       AND s.no_item = i.no_item AND s.hasil = 'Lolos')) AS semua_lolos", [$id]);
            if ($r['tunggu'] !== 't' && $r['semua_lolos'] !== 't') {
                throw new GagalApi('Pilih item dan produk supplier: belum ada sampel yang sedang menunggu hasil.');
            }
            return ubah($u, $p, $ke, $alasan,
                'Status proyek diubah dari Kirim Sampel menjadi Menunggu Hasil QC tanpa sampel baru.',
                "$id kini Menunggu Hasil QC.");
        }
        $no = $in['no_item'] ?? null;
        if (!is_numeric($no) || (int) $no != $no) {
            throw new GagalApi('Pilih item proyek terlebih dahulu.');
        }
        $masuk = tanggal($in, 'tanggal_masuk', 'Tanggal masuk sampel');
        [$sid, $it, $supplier] = sampel_baru($p, (int) $no, $in['produk'] ?? null, $masuk);
        $kom = daftar_komoditas();
        return ubah($u, $p, $ke, $alasan,
            "Sampel $sid dikirim untuk item #$no ({$kom[$it['id_komoditas']]} Grade {$it['grade']} · $supplier).",
            "Sampel $sid dicatat untuk $id · #$no. $id kini Menunggu Hasil QC.", ['id_sampel' => $sid]);
    }

    // ---------- Menunggu Hasil QC -> Deal / Sampel Gagal ----------
    if ($dari === 'Menunggu Hasil QC') {
        $isDeal = $ke === 'Deal';

        // lanjutan dari halaman Sampel QC: sampel baru saja dinyatakan Tidak Lolos
        if (!$isDeal && !empty($in['setelah_sampel'])) {
            $sid = id_valid($in, 'setelah_sampel', 'Sampel', 'S');
            $s = q_satu("SELECT no_item, alasan FROM sampel_qc WHERE id_sampel = $1 AND id_proyek = $2 AND hasil = 'Tidak Lolos'",
                        [$sid, $id]);
            if ($s === null) {
                throw new GagalApi("Sampel $sid bukan sampel Tidak Lolos di proyek $id.");
            }
            return ubah($u, $p, $ke, $s['alasan'],
                "Proyek ditandai Sampel Gagal setelah sampel $sid (item #{$s['no_item']}) Tidak Lolos.",
                "Status proyek $id diubah menjadi Sampel Gagal.");
        }

        $pilih = $in['sampel'] ?? [];
        if (!is_array($pilih)) {
            throw new GagalApi('Daftar sampel tidak valid.');
        }
        $pilih = array_values(array_unique(array_filter($pilih, function ($v) {
            return is_string($v) && preg_match('/^S\d{2,8}$/', $v);
        })));
        $dipilih = $pilih ? q_semua("SELECT id_sampel, no_item, tanggal_masuk FROM sampel_qc
                                     WHERE id_proyek = $1 AND hasil = 'Menunggu' AND id_sampel = ANY($2::varchar[])
                                     ORDER BY id_sampel", [$id, pg_array($pilih)]) : [];
        if (count($dipilih) !== count($pilih)) {
            throw new GagalApi('Ada sampel yang sudah tidak berstatus Menunggu. Muat ulang halaman.');
        }

        $mou = null;
        if ($isDeal) {
            $mou = tanggal($in, 'tanggal_mou', 'Tanggal MoU');
            if ($mou < $p['tanggal_dibuat']) {
                throw new GagalApi('Tanggal MoU tidak boleh sebelum tanggal dibuat proyek (' . tgl_id($p['tanggal_dibuat']) . ').');
            }
            $noDipilih = array_map('intval', array_column($dipilih, 'no_item'));
            $kom = daftar_komoditas();
            $belum = [];
            $tanpaHarga = [];
            foreach (q_semua("SELECT i.no_item, i.id_komoditas, i.grade,
                                     (i.harga_beli_kg IS NOT NULL AND i.ongkir_kg IS NOT NULL AND i.harga_jual_kg IS NOT NULL) AS lengkap,
                                     EXISTS (SELECT 1 FROM sampel_qc s WHERE s.id_proyek = i.id_proyek
                                               AND s.no_item = i.no_item AND s.hasil = 'Lolos') AS lolos
                              FROM item_proyek i WHERE i.id_proyek = $1 ORDER BY i.no_item", [$id]) as $it) {
                if ($it['lolos'] !== 't' && !in_array((int) $it['no_item'], $noDipilih, true)) {
                    $belum[] = '#' . $it['no_item'] . ' ' . $kom[$it['id_komoditas']] . ' Grade ' . $it['grade'];
                }
                if ($it['lengkap'] !== 't') {
                    $tanpaHarga[] = '#' . $it['no_item'];
                }
            }
            if ($belum) {
                throw new GagalApi('Belum bisa Deal: item ' . implode(', ', $belum)
                    . ' belum lolos QC. Centang sampelnya kalau sudah lolos, atau kirim sampel dulu.');
            }
            if ($tanpaHarga) {
                throw new GagalApi('Belum bisa Deal: harga beli, ongkir, dan harga jual item ' . implode(', ', $tanpaHarga)
                    . ' belum lengkap. Lengkapi lewat "Ubah / Tambah Item".');
            }
        } elseif ($alasan === '') {
            throw new GagalApi('Alasan gagal QC / perubahan status wajib diisi.');
        }

        if ($dipilih) {
            $keluar = tanggal($in, 'tanggal_keluar', 'Tanggal keluar QC');
            foreach ($dipilih as $s) {
                if ($keluar < $s['tanggal_masuk']) {
                    throw new GagalApi("Tanggal keluar tidak boleh sebelum tanggal masuk sampel {$s['id_sampel']} ("
                        . tgl_id($s['tanggal_masuk']) . ').');
                }
            }
            q('UPDATE sampel_qc SET hasil = $2, tanggal_keluar = $3, alasan = $4
               WHERE id_sampel = ANY($1::varchar[])',
              [pg_array(array_column($dipilih, 'id_sampel')), $isDeal ? 'Lolos' : 'Tidak Lolos', $keluar, $isDeal ? null : $alasan]);
        }

        $detSam = $dipilih ? ' Sampel diperbarui: ' . implode(', ', array_column($dipilih, 'id_sampel')) . '.' : '';
        return ubah($u, $p, $ke, $alasan,
            "Status diubah ke $ke" . ($isDeal ? ' (MoU ' . tgl_id($mou) . ')' : '') . ".$detSam",
            "$id → $ke." . ($dipilih ? ' ' . count($dipilih) . ' sampel diperbarui.' : ''), [], $mou);
    }

    // ---------- perpindahan biasa (Approach -> Menerima Tawaran, dst) ----------
    return ubah($u, $p, $ke, $alasan, "Status proyek diubah dari $dari menjadi $ke", "Status $id diubah menjadi $ke.");
});

/** Simpan status baru; trigger mencatat riwayat dengan detail & alasan dari konteks. */
function ubah(array $u, array $p, $ke, $alasan, $detail, $pesan, array $tambahan = [], $mou = null)
{
    konteks($u, $alasan === '' ? null : $alasan, $detail);
    if ($ke === 'Deal') {
        q('UPDATE proyek SET status = $2, tanggal_mou = $3 WHERE id_proyek = $1', [$p['id_proyek'], $ke, $mou]);
    } else {
        q('UPDATE proyek SET status = $2 WHERE id_proyek = $1', [$p['id_proyek'], $ke]);
    }
    return ['pesan' => $pesan] + $tambahan;
}
