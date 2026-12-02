<?php
// =====================================================================
// Satu-satunya file PHP di folder api/.
// Di Vercel, setiap file PHP di api/ dihitung satu "fungsi serverless" dan
// paket gratis dibatasi 12, jadi semua request masuk lewat file ini:
//   api/index.php?ep=nama    -> endpoint di folder aksi/ (dipakai dashboard, juga di XAMPP)
//   api/index.php?h=halaman  -> index.php / login.php / logout.php (khusus Vercel, lewat vercel.json)
// =====================================================================

if (isset($_GET['h'])) {
    $halaman = ['index' => 'index.php', 'login' => 'login.php', 'logout' => 'logout.php'];
    $h = $_GET['h'];
    if (!getenv('VERCEL') || !is_string($h) || !isset($halaman[$h])) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=utf-8');
        exit('Halaman tidak ditemukan.');
    }
    unset($_GET['h']);
    require __DIR__ . '/../' . $halaman[$h];
    exit;
}

$ep = $_GET['ep'] ?? '';
// nama endpoint hanya huruf kecil & garis bawah, dan filenya harus ada di aksi/
if (!is_string($ep) || !preg_match('/^[a-z_]+$/', $ep) || !is_file(__DIR__ . '/../aksi/' . $ep . '.php')) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    exit('{"ok":false,"error":"Endpoint tidak ditemukan."}');
}
require __DIR__ . '/../aksi/' . $ep . '.php';
