<?php
// =====================================================================
// Konfigurasi koneksi database NOFO (PostgreSQL)
//
// Lokal (XAMPP): ubah nilai cadangan di bawah sesuai komputer masing-masing.
// Online (Vercel + Supabase): isi Environment Variables di Vercel
//   DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS, DB_SSLMODE=require, NOFO_SESI_DB=1
// Nilai dari environment variable selalu didahulukan, jadi password asli
// tidak pernah ditulis di kode (aman untuk repo GitHub public).
// =====================================================================

define('DB_HOST', getenv('DB_HOST') ?: 'localhost');
define('DB_PORT', getenv('DB_PORT') ?: '5432');
define('DB_NAME', getenv('DB_NAME') ?: 'nofo_fase4');
define('DB_USER', getenv('DB_USER') ?: 'postgres');
define('DB_PASS', getenv('DB_PASS') ?: 'passwordAnda');   // lokal: isi password PostgreSQL (diabaikan kalau mode trust)
define('DB_SSLMODE', getenv('DB_SSLMODE') ?: 'prefer');   // Supabase: require

// Semua tanggal & jam pakai waktu Indonesia bagian barat
date_default_timezone_set('Asia/Jakarta');

// Di server online, pesan error PHP tidak ditampilkan ke pengunjung (tetap tercatat di log)
if (getenv('VERCEL')) {
    ini_set('display_errors', '0');
}

/**
 * Buka koneksi baru ke database tertentu.
 * Dipakai db() untuk database aplikasi, dan setup.php untuk database bawaan "postgres".
 */
function db_buka($namaDb)
{
    if (!function_exists('pg_connect')) {
        throw new RuntimeException('Extension pgsql belum aktif. Aktifkan "extension=pgsql" di php.ini lalu restart Apache.');
    }

    // nilai diberi tanda kutip supaya password yang mengandung spasi tetap terbaca benar
    $q = function ($v) {
        return "'" . addcslashes((string) $v, "'\\") . "'";
    };
    $info = 'host=' . $q(DB_HOST) . ' port=' . $q(DB_PORT) . ' dbname=' . $q($namaDb)
          . ' user=' . $q(DB_USER) . ' password=' . $q(DB_PASS)
          . ' sslmode=' . $q(DB_SSLMODE) . ' connect_timeout=10';

    $conn = @pg_connect($info);
    if (!$conn) {
        throw new RuntimeException('Tidak bisa terhubung ke database "' . $namaDb . '". '
            . 'Pastikan PostgreSQL menyala, database sudah dibuat, dan isi config/db.php sudah benar.');
    }

    pg_set_client_encoding($conn, 'UTF8');
    pg_query($conn, "SET TIME ZONE 'Asia/Jakarta'");
    return $conn;
}

/**
 * Koneksi tunggal ke database aplikasi (dibuat sekali, dipakai ulang di satu request).
 * Query ke database selalu lewat pg_query_params() dengan parameter $1, $2, ...
 * jadi nilai dari pengguna tidak pernah ditempel langsung ke teks SQL.
 */
function db()
{
    static $conn = null;
    if ($conn === null) {
        $conn = db_buka(DB_NAME);
    }
    return $conn;
}
