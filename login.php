<?php
// =====================================================================
// Halaman login: cek username & password ke tabel ANGGOTA_TIM.
// Password dicek dengan password_verify() terhadap hash bcrypt di database.
// =====================================================================
require __DIR__ . '/includes/auth.php';

// hash bcrypt acak: dipakai kalau username tidak ditemukan, supaya waktu
// prosesnya sama dan orang tidak bisa menebak username mana yang terdaftar
const HASH_PALSU = '$2y$10$vIQ9HhsI4iIxmRqi4930e.BSg/0iGdSFr1qmC97O8ifDAaweeUcgW';

mulai_sesi();
header_aman();
header('Cache-Control: no-store');

$username = '';
$error = '';
$info = '';

try {
    if (pengguna() !== null) {          // sudah login, langsung ke dashboard
        header('Location: index.php');
        exit;
    }
} catch (RuntimeException $ex) {
    $error = $ex->getMessage();
}

if (isset($_GET['keluar'])) {
    $info = 'Kamu sudah logout.';
} elseif (isset($_GET['habis']) || !empty($GLOBALS['SESI_HABIS'])) {
    $info = 'Sesi berakhir karena terlalu lama tidak aktif. Silakan masuk lagi.';
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $error === '') {
    $info = '';
    $username = strtolower(trim((string) ($_POST['username'] ?? '')));
    $password = (string) ($_POST['password'] ?? '');
    $sisa = ($_SESSION['kunci_sampai'] ?? 0) - time();

    if (!csrf_valid($_POST['csrf'] ?? null)) {
        $error = 'Halaman login sudah kedaluwarsa. Silakan coba lagi.';
    } elseif ($sisa > 0) {
        $error = "Terlalu banyak percobaan gagal. Coba lagi dalam $sisa detik.";
    } elseif ($username === '' && $password === '') {
        $error = 'Username dan password wajib diisi.';
    } elseif ($username === '') {
        $error = 'Username belum diisi.';
    } elseif ($password === '') {
        $error = 'Password belum diisi.';
    } else {
        try {
            $r = pg_query_params(db(),
                'SELECT id_anggota, password_hash, status_akun FROM anggota_tim WHERE username = $1',
                [$username]);
            $akun = pg_fetch_assoc($r);
            $cocok = password_verify($password, $akun ? $akun['password_hash'] : HASH_PALSU);

            if ($akun && $cocok && $akun['status_akun'] === 'Aktif') {
                // hash lama (mis. dari pgcrypto) diperbarui ke format bcrypt PHP terbaru
                if (password_needs_rehash($akun['password_hash'], PASSWORD_DEFAULT)) {
                    pg_query_params(db(), 'UPDATE anggota_tim SET password_hash = $1 WHERE id_anggota = $2',
                        [password_hash($password, PASSWORD_DEFAULT), $akun['id_anggota']]);
                }
                session_regenerate_id(true);    // ID sesi baru setelah login
                $_SESSION = [
                    'id_anggota'     => $akun['id_anggota'],
                    'aktif_terakhir' => time(),
                    'csrf'           => bin2hex(random_bytes(32)),
                ];
                header('Location: index.php');
                exit;
            }

            if ($akun && $cocok) {
                $error = 'Akun ini sedang nonaktif. Hubungi CTO untuk mengaktifkan kembali.';
            } else {
                $_SESSION['gagal'] = ($_SESSION['gagal'] ?? 0) + 1;
                if ($_SESSION['gagal'] >= MAKS_GAGAL) {
                    $_SESSION['gagal'] = 0;
                    $_SESSION['kunci_sampai'] = time() + KUNCI_DETIK;
                    $error = 'Terlalu banyak percobaan gagal. Coba lagi dalam ' . KUNCI_DETIK . ' detik.';
                } else {
                    $error = 'Username tidak dikenali atau password salah. Periksa kembali data masuk Anda.';
                }
            }
        } catch (RuntimeException $ex) {
            $error = $ex->getMessage();
        }
    }
}
?>
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Masuk · NOFO Internal Management System</title>
<link rel="stylesheet" href="assets/css/login.css?v=<?= @filemtime(__DIR__ . '/assets/css/login.css') ?: 1 ?>">
</head>
<body>
<main class="wrap">
  <div class="brand">
    <div class="brand-mark" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 34 34">
        <path d="M17 31C6 25 5 12 15 3c4 9 3 19 2 28Z" fill="#3FB37F"/>
        <path d="M18 31c9-5 12-14 9-23-6 5-9 14-9 23Z" fill="#7FD3A8"/>
      </svg>
    </div>
    <div>
      <b>NOFO</b>
      <small>Not Only For Ourselves</small>
    </div>
  </div>

  <section class="card" aria-labelledby="loginTitle">
    <div class="card-head">
      <h1 id="loginTitle">Masuk ke Dashboard</h1>
      <p>Gunakan akun internal tim NOFO Anda untuk melanjutkan.</p>
    </div>

    <form id="loginForm" method="post" action="login.php" novalidate>
      <input type="hidden" name="csrf" value="<?= e(token_csrf()) ?>">

      <div class="fld">
        <label for="username">Username</label>
        <input id="username" name="username" type="text" autocomplete="username" placeholder="contoh: arya.ceo"
               value="<?= e($username) ?>"<?= $error && $username === '' ? ' class="invalid"' : '' ?> autofocus>
      </div>

      <div class="fld">
        <label for="password">Password</label>
        <div class="pw-wrap">
          <input id="password" name="password" type="password" autocomplete="current-password" placeholder="Masukkan password"<?= $error && $username !== '' ? ' class="invalid"' : '' ?>>
          <button type="button" class="pw-toggle" id="togglePw" aria-label="Tampilkan password" aria-pressed="false" title="Tampilkan / sembunyikan password">
            <svg id="eyeOpen" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
            <svg id="eyeClosed" class="hidden" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/>
              <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/>
              <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/>
              <line x1="2" y1="2" x2="22" y2="22"/>
            </svg>
          </button>
        </div>
      </div>

      <div id="infoBox" class="msg i<?= $info ? '' : ' hidden' ?>" role="status"><?= e($info) ?></div>
      <div id="errBox" class="msg w<?= $error ? '' : ' hidden' ?>" role="alert" aria-live="polite"><?= e($error) ?></div>

      <button type="submit" class="btn">Masuk</button>
    </form>
  </section>

  <p class="foot">NOFO Internal Management System · Akses Khusus Tim</p>
</main>

<script>
// Cek isian kosong di browser supaya cepat; pengecekan utama tetap di server (login.php).
const form = document.getElementById('loginForm');
const idInput = document.getElementById('username');
const pwInput = document.getElementById('password');
const errBox = document.getElementById('errBox');
const infoBox = document.getElementById('infoBox');
const togglePw = document.getElementById('togglePw');

function clearError() {
  errBox.textContent = '';
  errBox.classList.add('hidden');
  idInput.classList.remove('invalid');
  pwInput.classList.remove('invalid');
}
function showError(message, fields) {
  infoBox.classList.add('hidden');
  errBox.textContent = message;
  errBox.classList.remove('hidden');
  fields.forEach(function (el) { el.classList.add('invalid'); });
  fields[0].focus();
}

idInput.addEventListener('input', clearError);
pwInput.addEventListener('input', clearError);

togglePw.addEventListener('click', function () {
  const show = pwInput.type === 'password';
  pwInput.type = show ? 'text' : 'password';
  document.getElementById('eyeOpen').classList.toggle('hidden', show);
  document.getElementById('eyeClosed').classList.toggle('hidden', !show);
  togglePw.setAttribute('aria-pressed', String(show));
  togglePw.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
});

form.addEventListener('submit', function (e) {
  clearError();
  const u = idInput.value.trim(), p = pwInput.value;
  if (!u && !p) { e.preventDefault(); showError('Username dan password wajib diisi.', [idInput, pwInput]); }
  else if (!u) { e.preventDefault(); showError('Username belum diisi.', [idInput]); }
  else if (!p) { e.preventDefault(); showError('Password belum diisi.', [pwInput]); }
});

if (idInput.value) pwInput.focus();
</script>
</body>
</html>
