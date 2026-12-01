<?php
// =====================================================================
// Halaman cek setup: PHP, extension pgsql, koneksi database, dan isi tabel.
// Buka: http://localhost/nofo/cek_koneksi.php
// =====================================================================
require __DIR__ . '/config/db.php';

$cek = [];          // [label, berhasil?, keterangan]
$tabel = [];        // [nama tabel, jumlah baris | null]
$conn = null;

$cek[] = ['Versi PHP', version_compare(PHP_VERSION, '7.4', '>='), PHP_VERSION];
$cek[] = ['Extension pgsql', extension_loaded('pgsql'),
          extension_loaded('pgsql') ? 'aktif' : 'belum aktif, buka php.ini lalu hapus ; di depan extension=pgsql'];

try {
    $conn = db();
    $ver = pg_fetch_result(pg_query($conn, 'SELECT version()'), 0, 0);
    $cek[] = ['Koneksi ke database ' . DB_NAME, true, strtok($ver, ',')];
} catch (RuntimeException $e) {
    $cek[] = ['Koneksi ke database ' . DB_NAME, false, $e->getMessage()
        . ' Kalau database belum dibuat, buka setup.php.'];
}

if ($conn) {
    $daftar = ['mitra', 'client', 'supplier', 'anggota_tim', 'komoditas', 'proyek', 'riwayat_proyek',
               'item_proyek', 'produk_supplier', 'sampel_qc', 'transaksi_kas', 'pemasukan', 'pengeluaran'];
    $ada = pg_fetch_all_columns(pg_query_params($conn,
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1)",
        ['{' . implode(',', $daftar) . '}']));
    foreach ($daftar as $t) {
        $tabel[] = [strtoupper($t), in_array($t, $ada, true)
            ? (int) pg_fetch_result(pg_query($conn, 'SELECT COUNT(*) FROM ' . pg_escape_identifier($conn, $t)), 0, 0)
            : null];
    }
    $lengkap = count($ada) === count($daftar);
    $cek[] = ['13 tabel EERD', $lengkap, count($ada) . ' dari 13 tabel ditemukan'
        . ($lengkap ? '' : ', buka setup.php atau jalankan database/nofo.sql di DBeaver')];

    $fungsi = (int) pg_fetch_result(pg_query($conn,
        "SELECT COUNT(*) FROM pg_proc WHERE proname IN ('set_konteks', 'id_berikut', 'transisi_valid')"), 0, 0);
    $cek[] = ['Fungsi & trigger aturan bisnis', $fungsi === 3, $fungsi === 3 ? 'terpasang' : 'belum lengkap, jalankan ulang database/nofo.sql'];
}

$semuaOk = !in_array(false, array_column($cek, 1), true);
function e($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); }
?>
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cek Koneksi · NOFO</title>
<style>
body{margin:0;background:#F3F6F2;color:#16241D;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;padding:32px 16px}
.wrap{max-width:720px;margin:0 auto;display:grid;gap:16px}
h1{margin:0;font-size:22px;color:#0F3D2E}
.card{background:#fff;border:1px solid #E0E7E1;border-radius:14px;padding:18px 20px}
.status{padding:12px 14px;border-radius:10px;font-weight:600}
.ok{background:#E3F3EA;color:#1F8A5B}.no{background:#FBE7E5;color:#C0392B}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #E0E7E1;vertical-align:top}
th{font-size:12px;color:#5A6A61;text-transform:uppercase;letter-spacing:.03em}
td.n{text-align:right;font-variant-numeric:tabular-nums}
.mut{color:#5A6A61}
a{color:#1F8A5B}
</style>
</head>
<body>
<main class="wrap">
  <h1>Cek Koneksi NOFO</h1>
  <div class="status <?= $semuaOk ? 'ok' : 'no' ?>">
    <?= $semuaOk ? 'Semua siap. Aplikasi bisa dibuka di halaman login.' : 'Masih ada yang perlu dibereskan, lihat baris bertanda ✗ di bawah.' ?>
  </div>

  <section class="card">
    <table>
      <tr><th>Pemeriksaan</th><th>Hasil</th><th>Keterangan</th></tr>
      <?php foreach ($cek as [$label, $ok, $ket]): ?>
        <tr><td><?= e($label) ?></td><td><?= $ok ? '✓' : '✗' ?></td><td class="mut"><?= e($ket) ?></td></tr>
      <?php endforeach; ?>
    </table>
  </section>

  <?php if ($tabel): ?>
  <section class="card">
    <table>
      <tr><th>Tabel</th><th style="text-align:right">Jumlah baris</th></tr>
      <?php foreach ($tabel as [$nama, $jumlah]): ?>
        <tr><td><?= e($nama) ?></td><td class="n"><?= $jumlah === null ? '<span class="mut">belum ada</span>' : $jumlah ?></td></tr>
      <?php endforeach; ?>
    </table>
  </section>
  <?php endif; ?>

  <p class="mut">Database: <b><?= e(DB_NAME) ?></b> di <?= e(DB_HOST) ?>:<?= e(DB_PORT) ?> · user <?= e(DB_USER) ?>.
    Ubah di <code>config/db.php</code> kalau berbeda.</p>
</main>
</body>
</html>
