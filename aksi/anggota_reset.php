<?php
// =====================================================================
// POST api/index.php?ep=anggota_reset  (CTO)
// Reset password anggota ke password sementara acak. Password sementara
// hanya dikirim sekali di balasan ini; yang tersimpan di database hanya hash bcrypt.
// Input: {id}
// =====================================================================
require __DIR__ . '/../includes/anggota.php';

api_jalankan('POST', 'kelola_tim', function (array $in, array $u) {
    $id = id_valid($in, 'id', 'Anggota', 'A');
    $a = q_satu('SELECT nama FROM anggota_tim WHERE id_anggota = $1 FOR UPDATE', [$id]);
    if ($a === null) {
        throw new GagalApi("Anggota $id tidak ditemukan.", 404);
    }
    $pass = password_sementara();
    q('UPDATE anggota_tim SET password_hash = $2 WHERE id_anggota = $1', [$id, password_hash($pass, PASSWORD_DEFAULT)]);
    return [
        'pesan' => "Password {$a['nama']} ($id) direset.",
        'password_sementara' => $pass,
    ];
});
