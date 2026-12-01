<?php
// =====================================================================
// Logout: hanya lewat tombol Logout (POST + token CSRF), lalu sesi dihapus.
// =====================================================================
require __DIR__ . '/includes/auth.php';

mulai_sesi();
if ($_SERVER['REQUEST_METHOD'] === 'POST' && csrf_valid($_POST['csrf'] ?? null)) {
    akhiri_sesi();
    header('Location: login.php?keluar=1');
    exit;
}
header('Location: index.php');
