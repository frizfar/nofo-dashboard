<?php
// =====================================================================
// Fungsi bersama untuk MITRA (supertype) dan perannya CLIENT / SUPPLIER.
// Klien dikelola CEO/COO/CMO/CFO, supplier dikelola CEO/COO (sama dengan dashboard).
// =====================================================================
require_once __DIR__ . '/api.php';

function wajib_hak_peran(array $u, $peran)
{
    $hak = $peran === 'klien' ? 'kelola_proyek' : 'kelola_qc';
    if (!punya_hak($hak, $u)) {
        throw new GagalApi('Jabatan ' . $u['jabatan'] . ' tidak punya akses untuk mengelola ' . $peran . '.', 403);
    }
}

/** Ubah nomor WA ke format 628xxx (sama dengan normWA() di dashboard). */
function normalisasi_wa($v)
{
    $s = preg_replace('/[\s\-().]/', '', (string) $v);
    if (substr($s, 0, 1) === '+') {
        $s = substr($s, 1);
    }
    if (substr($s, 0, 1) === '0') {
        $s = '62' . substr($s, 1);
    } elseif (substr($s, 0, 1) === '8') {
        $s = '62' . $s;
    }
    if (!preg_match('/^628\d{7,11}$/', $s)) {
        throw new GagalApi('Nomor WhatsApp belum valid (harus 628 + 7–11 digit).');
    }
    return $s;
}

function mitra_kunci($id)
{
    $m = q_satu('SELECT m.id_mitra, m.nama_mitra, m.kontak_wa,
                        c.id_mitra IS NOT NULL AS is_client, c.segmen_pasar,
                        s.id_mitra IS NOT NULL AS is_supplier, s.lokasi_sentra
                 FROM mitra m
                 LEFT JOIN client c USING (id_mitra)
                 LEFT JOIN supplier s USING (id_mitra)
                 WHERE m.id_mitra = $1 FOR UPDATE OF m', [$id]);
    if ($m === null) {
        throw new GagalApi("Mitra $id tidak ditemukan. Muat ulang halaman.", 404);
    }
    $m['is_client'] = $m['is_client'] === 't';
    $m['is_supplier'] = $m['is_supplier'] === 't';
    return $m;
}

/** Nama mitra tidak boleh kembar (tanpa beda huruf besar/kecil). */
function cek_nama_mitra($nama, $kecuali = null)
{
    $ada = q_satu('SELECT m.id_mitra, m.nama_mitra,
                          EXISTS (SELECT 1 FROM client c WHERE c.id_mitra = m.id_mitra) AS c,
                          EXISTS (SELECT 1 FROM supplier s WHERE s.id_mitra = m.id_mitra) AS s
                   FROM mitra m WHERE lower(trim(m.nama_mitra)) = lower($1) AND m.id_mitra IS DISTINCT FROM $2',
                  [$nama, $kecuali]);
    if ($ada) {
        $peran = $ada['c'] === 't' && $ada['s'] === 't' ? 'klien & supplier' : ($ada['c'] === 't' ? 'klien' : 'supplier');
        throw new GagalApi("{$ada['nama_mitra']} sudah terdaftar sebagai $peran ({$ada['id_mitra']}). Gunakan data yang sudah ada.", 409);
    }
}

/** Pasang / perbarui / lepas peran klien & supplier sesuai isian. */
function simpan_peran($id, $isClient, $segmen, $isSupplier, $lokasi)
{
    if ($isClient) {
        q('INSERT INTO client (id_mitra, segmen_pasar) VALUES ($1, $2)
           ON CONFLICT (id_mitra) DO UPDATE SET segmen_pasar = EXCLUDED.segmen_pasar', [$id, $segmen]);
    } else {
        q('DELETE FROM client WHERE id_mitra = $1', [$id]);
    }
    if ($isSupplier) {
        q('INSERT INTO supplier (id_mitra, lokasi_sentra) VALUES ($1, $2)
           ON CONFLICT (id_mitra) DO UPDATE SET lokasi_sentra = EXCLUDED.lokasi_sentra', [$id, $lokasi]);
    } else {
        q('DELETE FROM supplier WHERE id_mitra = $1', [$id]);
    }
}
