<?php
// =====================================================================
// POST api/index.php?ep=anggota_simpan  (CTO)
// Tambah / ubah akun anggota tim. Password disimpan sebagai hash bcrypt
// (password_hash). Kalau password awal dikosongkan, server membuat password
// sementara acak yang ditampilkan SEKALI ke CTO.
// Input: {id?, nama, username, jabatan, status, password?}
// =====================================================================
require __DIR__ . '/../includes/anggota.php';

api_jalankan('POST', 'kelola_tim', function (array $in, array $u) {
    $id = id_valid($in, 'id', 'Anggota', 'A', false);
    $nama = teks($in, 'nama', 'Nama anggota', 100);
    $user = strtolower(teks($in, 'username', 'Username', 30));
    if (!preg_match('/^[a-z0-9._-]{3,30}$/', $user)) {
        throw new GagalApi('Format username tidak valid (gunakan 3–30 karakter huruf/angka/./_/- tanpa spasi).');
    }
    $jab = pilihan($in, 'jabatan', 'jabatan', JABATAN_LIST);
    $st = pilihan($in, 'status', 'status akun', ['Aktif', 'Nonaktif']);

    $dup = q_satu('SELECT id_anggota, nama FROM anggota_tim WHERE lower(nama) = lower($1) AND id_anggota IS DISTINCT FROM $2', [$nama, $id]);
    if ($dup) {
        throw new GagalApi("{$dup['nama']} sudah terdaftar sebagai {$dup['id_anggota']}.", 409);
    }
    $dup = q_satu('SELECT id_anggota, nama FROM anggota_tim WHERE username = $1 AND id_anggota IS DISTINCT FROM $2', [$user, $id]);
    if ($dup) {
        throw new GagalApi("Username @$user sudah dipakai oleh {$dup['nama']} ({$dup['id_anggota']}).", 409);
    }

    if ($id !== null) {
        if (q_nilai('SELECT 1 FROM anggota_tim WHERE id_anggota = $1 FOR UPDATE', [$id]) === null) {
            throw new GagalApi("Anggota $id tidak ditemukan.", 404);
        }
        q('UPDATE anggota_tim SET nama = $2, username = $3, jabatan = $4, status_akun = $5 WHERE id_anggota = $1',
          [$id, $nama, $user, $jab, $st]);
        cek_masih_ada_cto();
        return ['id' => $id, 'pesan' => "Data anggota $id ($nama · @$user) diperbarui."];
    }

    $pass = (string) ($in['password'] ?? '');
    $dibuatServer = $pass === '';
    if ($dibuatServer) {
        $pass = password_sementara();
    } elseif (strlen($pass) < 8 || strlen($pass) > 72) {
        throw new GagalApi('Password awal minimal 8 karakter (maksimal 72).');
    }
    $id = id_baru('anggota_tim', 'id_anggota', 'A', 2);
    q('INSERT INTO anggota_tim (id_anggota, nama, jabatan, username, password_hash, status_akun)
       VALUES ($1, $2, $3, $4, $5, $6)', [$id, $nama, $jab, $user, password_hash($pass, PASSWORD_DEFAULT), $st]);

    $hasil = ['id' => $id, 'pesan' => "Anggota baru $nama (@$user, $jab) ditambahkan sebagai $id."];
    if ($dibuatServer) {
        $hasil['password_sementara'] = $pass;   // hanya dikirim sekali, tidak disimpan dalam bentuk asli
    }
    return $hasil;
});
