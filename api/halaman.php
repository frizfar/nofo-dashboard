<?php
// =====================================================================
// Khusus Vercel: hanya file di folder api/ yang dijalankan sebagai PHP,
// jadi halaman utama (index.php, login.php, logout.php di folder root)
// diteruskan lewat file ini sesuai aturan "routes" di vercel.json.
// Di XAMPP file ini tidak dipakai (halaman dibuka langsung).
// =====================================================================
$halaman = ['index' => 'index.php', 'login' => 'login.php', 'logout' => 'logout.php'];
$h = $_GET['h'] ?? '';

if (!getenv('VERCEL') || !isset($halaman[$h])) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Halaman tidak ditemukan.');
}
unset($_GET['h']);
require __DIR__ . '/../' . $halaman[$h];
