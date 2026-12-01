<?php
// =====================================================================
// Sesi login & hak akses.
// Dipakai oleh index.php, login.php, logout.php, dan semua file di api/.
// =====================================================================
require_once __DIR__ . '/../config/db.php';

const SESI_NAMA       = 'NOFO_SESI';
const SESI_IDLE_DETIK = 2 * 60 * 60;   // otomatis logout setelah 2 jam tidak aktif
const MAKS_GAGAL      = 5;             // salah password 5 kali berturut-turut ...
const KUNCI_DETIK     = 60;            // ... form login dikunci 60 detik

/**
 * Hak akses per jabatan. Ini satu-satunya sumber aturan:
 * dashboard menerima daftar hak dari sini untuk menyembunyikan menu & tombol,
 * dan api/ memakai fungsi punya_hak() yang sama untuk menolak request.
 */
const HAK_AKSES = [
    'kelola_proyek' => ['CEO', 'COO', 'CMO', 'CFO'],  // proyek, item, status proyek, klien
    'kelola_qc'     => ['CEO', 'COO'],                // sampel QC, supplier, produk supplier, komoditas
    'kelola_kas'    => ['CEO', 'CFO'],                // lihat & catat transaksi kas
    'lihat_margin'  => ['CEO', 'CFO', 'CMO'],         // harga beli, ongkir, margin
    'lihat_laporan' => ['CEO', 'COO', 'CFO', 'CMO'],
    'kelola_tim'    => ['CTO'],                       // akun anggota tim
];

function e($s)
{
    return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');
}

function mulai_sesi()
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    ini_set('session.use_strict_mode', '1');      // tolak ID sesi buatan sendiri
    if (getenv('NOFO_SESI_DB') === '1') {          // online (Vercel): sesi disimpan di database
        require_once __DIR__ . '/sesi_db.php';
        session_set_save_handler(new SesiDatabase(), true);
    }
    session_name(SESI_NAMA);
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
          || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    session_set_cookie_params([
        'lifetime' => 0,                           // hilang saat browser ditutup
        'path'     => '/',
        'httponly' => true,                        // tidak bisa dibaca JavaScript
        'samesite' => 'Lax',
        'secure'   => $https,                      // di HTTPS, cookie hanya dikirim lewat HTTPS
    ]);
    session_start();
}

function akhiri_sesi()
{
    mulai_sesi();
    $_SESSION = [];
    $p = session_get_cookie_params();
    setcookie(session_name(), '', [
        'expires' => time() - 3600, 'path' => $p['path'],
        'httponly' => true, 'samesite' => 'Lax', 'secure' => $p['secure'],
    ]);
    session_destroy();
}

/** Header keamanan dasar untuk semua halaman. */
function header_aman()
{
    header('X-Frame-Options: DENY');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
}

/** Token anti-CSRF: dikirim ulang oleh setiap form / request simpan. */
function token_csrf()
{
    mulai_sesi();
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

function csrf_valid($token)
{
    mulai_sesi();
    return is_string($token) && !empty($_SESSION['csrf']) && hash_equals($_SESSION['csrf'], $token);
}

/**
 * Anggota yang sedang login, atau null.
 * Data dibaca ulang dari ANGGOTA_TIM di setiap request, jadi akun yang
 * dinonaktifkan atau diganti jabatannya langsung berlaku tanpa perlu login ulang.
 */
function pengguna()
{
    static $sudah = false, $u = null;
    if ($sudah) {
        return $u;
    }
    $sudah = true;
    mulai_sesi();

    if (empty($_SESSION['id_anggota'])) {
        return null;
    }
    if (time() - ($_SESSION['aktif_terakhir'] ?? 0) > SESI_IDLE_DETIK) {
        akhiri_sesi();
        $GLOBALS['SESI_HABIS'] = true;
        return null;
    }

    $r = pg_query_params(db(),
        'SELECT id_anggota, nama, jabatan, username FROM anggota_tim WHERE id_anggota = $1 AND status_akun = $2',
        [$_SESSION['id_anggota'], 'Aktif']);
    $row = $r ? pg_fetch_assoc($r) : false;
    if (!$row) {
        akhiri_sesi();       // akun sudah dinonaktifkan
        return null;
    }

    $_SESSION['aktif_terakhir'] = time();
    return $u = $row;
}

function punya_hak($kunci, $u = null)
{
    $u = $u ?? pengguna();
    return $u !== null && in_array($u['jabatan'], HAK_AKSES[$kunci] ?? [], true);
}

/** Daftar kunci hak yang dimiliki anggota (dikirim ke dashboard). */
function daftar_hak(array $u)
{
    return array_values(array_filter(array_keys(HAK_AKSES), function ($k) use ($u) {
        return punya_hak($k, $u);
    }));
}

/** Untuk halaman: belum login -> diarahkan ke login.php. */
function wajib_login_halaman()
{
    try {
        $u = pengguna();
    } catch (RuntimeException $ex) {
        halaman_error($ex->getMessage());
    }
    if ($u === null) {
        header('Location: login.php' . (!empty($GLOBALS['SESI_HABIS']) ? '?habis=1' : ''));
        exit;
    }
    return $u;
}

function halaman_error($pesan)
{
    http_response_code(500);
    echo '<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Error · NOFO</title></head>'
       . '<body style="font:14px/1.5 system-ui,sans-serif;background:#F3F6F2;color:#16241D;padding:32px">'
       . '<h1 style="font-size:20px;color:#C0392B">Aplikasi belum bisa dibuka</h1><p>' . e($pesan) . '</p>'
       . '<p><a href="cek_koneksi.php" style="color:#1F8A5B">Buka halaman Cek Koneksi</a></p></body></html>';
    exit;
}
