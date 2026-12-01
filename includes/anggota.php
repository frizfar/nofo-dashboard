<?php
// =====================================================================
// Fungsi bersama untuk akun anggota tim (khusus CTO).
// =====================================================================
require_once __DIR__ . '/api.php';

/** Password sementara acak, contoh: NOFO-7KX2QM (tanpa huruf/angka yang mirip seperti O/0, I/1). */
function password_sementara()
{
    $huruf = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $s = '';
    for ($i = 0; $i < 6; $i++) {
        $s .= $huruf[random_int(0, strlen($huruf) - 1)];
    }
    return 'NOFO-' . $s;
}

/** Minimal harus ada satu CTO aktif, supaya akun tim tetap bisa dikelola. */
function cek_masih_ada_cto()
{
    if ((int) q_nilai("SELECT COUNT(*) FROM anggota_tim WHERE jabatan = 'CTO' AND status_akun = 'Aktif'") < 1) {
        throw new GagalApi('Minimal harus ada 1 CTO aktif supaya akun tim tetap bisa dikelola.', 409);
    }
}
