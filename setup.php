<?php
// =====================================================================
// Setup database sekali klik (alternatif dari cara DBeaver di README).
// Buka: http://localhost/nofo/setup.php
//
// Pengaman:
//   - hanya bisa dibuka dari komputer itu sendiri (localhost)
//   - hanya jalan kalau database masih kosong, jadi tidak pernah menghapus data
//   - seluruh isi database/nofo.sql dijalankan sebagai satu transaksi:
//     kalau ada satu error, semuanya dibatalkan
// =====================================================================
require __DIR__ . '/config/db.php';

if (!in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) {
    http_response_code(403);
    exit('Setup hanya bisa dibuka dari komputer server (localhost).');
}

$TABEL = ['mitra', 'client', 'supplier', 'anggota_tim', 'komoditas', 'proyek', 'riwayat_proyek',
          'item_proyek', 'produk_supplier', 'sampel_qc', 'transaksi_kas', 'pemasukan', 'pengeluaran'];

$log = [];        // [berhasil?, pesan]
$selesai = false;

/** Cek kondisi sekarang: database ada? berapa tabel NOFO yang sudah ada? */
function kondisi(array $tabel)
{
    $admin = db_buka('postgres');
    $ada = pg_fetch_result(pg_query_params($admin, 'SELECT COUNT(*) FROM pg_database WHERE datname = $1', [DB_NAME]), 0, 0) === '1';
    pg_close($admin);
    if (!$ada) {
        return [false, 0];
    }
    $jml = (int) pg_fetch_result(pg_query_params(db(),
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1)",
        ['{' . implode(',', $tabel) . '}']), 0, 0);
    return [true, $jml];
}

try {
    [$dbAda, $jmlTabel] = kondisi($TABEL);

    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        if ($jmlTabel > 0) {
            $log[] = [false, 'Database ' . DB_NAME . ' sudah berisi tabel, setup tidak dijalankan supaya data tidak tertimpa. '
                . 'Kalau mau mengulang dari awal, jalankan database/nofo.sql di DBeaver.'];
        } else {
            if (!$dbAda) {
                $admin = db_buka('postgres');
                if (!@pg_query($admin, 'CREATE DATABASE ' . pg_escape_identifier($admin, DB_NAME))) {
                    throw new RuntimeException('Gagal membuat database: ' . pg_last_error($admin));
                }
                pg_close($admin);
                $log[] = [true, 'Database ' . DB_NAME . ' dibuat.'];
            }

            $sql = file_get_contents(__DIR__ . '/database/nofo.sql');
            if ($sql === false) {
                throw new RuntimeException('File database/nofo.sql tidak ditemukan.');
            }
            set_time_limit(120);
            if (!@pg_query(db(), $sql)) {
                throw new RuntimeException('Import dibatalkan, tidak ada yang tersimpan. Pesan dari PostgreSQL: ' . pg_last_error(db()));
            }
            $log[] = [true, 'Isi database/nofo.sql berhasil dijalankan (tabel, aturan bisnis, data awal).'];
            [$dbAda, $jmlTabel] = kondisi($TABEL);
            $selesai = $jmlTabel === count($TABEL);
        }
    }
} catch (RuntimeException $e) {
    $log[] = [false, $e->getMessage()];
    $dbAda = $dbAda ?? false;
    $jmlTabel = $jmlTabel ?? 0;
}

function e($s) { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); }
?>
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Setup Database · NOFO</title>
<style>
body{margin:0;background:#F3F6F2;color:#16241D;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;padding:32px 16px}
.wrap{max-width:720px;margin:0 auto;display:grid;gap:16px}
h1{margin:0;font-size:22px;color:#0F3D2E}
.card{background:#fff;border:1px solid #E0E7E1;border-radius:14px;padding:18px 20px}
.status{padding:12px 14px;border-radius:10px;font-weight:600}
.ok{background:#E3F3EA;color:#1F8A5B}.no{background:#FBE7E5;color:#C0392B}.info{background:#EEF3EF;color:#16241D}
button{background:#1F8A5B;color:#fff;border:0;border-radius:10px;padding:10px 16px;font:inherit;font-weight:600;cursor:pointer}
.mut{color:#5A6A61}
a{color:#1F8A5B}
</style>
</head>
<body>
<main class="wrap">
  <h1>Setup Database NOFO</h1>

  <?php foreach ($log as [$ok, $pesan]): ?>
    <div class="status <?= $ok ? 'ok' : 'no' ?>"><?= $ok ? '✓' : '✗' ?> <?= e($pesan) ?></div>
  <?php endforeach; ?>

  <section class="card">
    <?php if ($selesai): ?>
      <p><b>Setup selesai.</b> Lanjut cek di <a href="cek_koneksi.php">halaman Cek Koneksi</a>.</p>
    <?php elseif ($jmlTabel > 0): ?>
      <p>Database <b><?= e(DB_NAME) ?></b> sudah berisi <?= $jmlTabel ?> dari 13 tabel. Setup tidak perlu dijalankan.</p>
      <p><a href="cek_koneksi.php">Buka halaman Cek Koneksi</a></p>
    <?php else: ?>
      <p>Database <b><?= e(DB_NAME) ?></b> <?= $dbAda ? 'sudah ada tapi masih kosong' : 'belum ada' ?>.
         Tombol di bawah akan <?= $dbAda ? '' : 'membuat database, lalu ' ?>menjalankan <code>database/nofo.sql</code>
         (13 tabel, aturan bisnis, dan data awal).</p>
      <form method="post"><button type="submit">Jalankan setup</button></form>
    <?php endif; ?>
  </section>

  <p class="mut">Server: <?= e(DB_HOST) ?>:<?= e(DB_PORT) ?> · user <?= e(DB_USER) ?>. Ubah di <code>config/db.php</code> kalau berbeda.</p>
</main>
</body>
</html>
