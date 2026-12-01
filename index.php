<?php
// =====================================================================
// Dashboard NOFO (wajib login).
// Identitas & hak akses pengguna diambil dari sesi PHP lalu dikirim ke JavaScript.
// =====================================================================
require __DIR__ . '/includes/auth.php';

header_aman();
header('Cache-Control: no-store');   // setelah logout, tombol Back tidak menampilkan dashboard lagi
$u = wajib_login_halaman();

$konfig = [
    'user' => ['id' => $u['id_anggota'], 'nama' => $u['nama'], 'jabatan' => $u['jabatan'], 'username' => $u['username']],
    'hak'  => daftar_hak($u),
    'csrf' => token_csrf(),
];
$versi = function ($file) { return @filemtime(__DIR__ . '/' . $file) ?: 1; };
?>
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dashboard · NOFO Internal Management System</title>
<link rel="stylesheet" href="assets/css/dashboard.css?v=<?= $versi('assets/css/dashboard.css') ?>">
</head>
<body class="memuat">
<div class="app" id="app">
  <aside class="side">
    <div class="logo">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><path d="M17 31C6 25 5 12 15 3c4 9 3 19 2 28Z" fill="#3FB37F"/><path d="M18 31c9-5 12-14 9-23-6 5-9 14-9 23Z" fill="#7FD3A8"/></svg>
      <div><b>NOFO</b><small>Not Only For Ourselves</small></div>
    </div>
    <nav class="nav" aria-label="Menu">
      <a href="#dashboard" data-view="dashboard" class="on">Dashboard</a>
      <a href="#proyek" data-view="proyek">Proyek</a>
      <a href="#sampel" data-view="sampel">Sampel QC <span class="n" id="navQc"></span></a>
      <a href="#klien" data-view="klien">Klien</a>
      <a href="#supplier" data-view="supplier">Supplier</a>
      <a href="#komoditas" data-view="komoditas">Komoditas</a>
      <a href="#kas" data-view="kas" data-role="kas"<?= punya_hak('kelola_kas', $u) ? '' : ' class="hidden"' ?>>Kas</a>
      <a href="#laporan" data-view="laporan" data-role="report"<?= punya_hak('lihat_laporan', $u) ? '' : ' class="hidden"' ?>>Laporan</a>
      <a href="#tim" data-view="tim" data-role="cto"<?= punya_hak('kelola_tim', $u) ? '' : ' class="hidden"' ?>>Tim &amp; akun</a>
    </nav>
    <div class="who">
      <div><div class="nm" id="whoNm"><?= e($u['nama'] . ' — ' . $u['jabatan']) ?></div><div class="mut" style="color:var(--side-muted)" id="whoJab">ID <?= e($u['id_anggota']) ?> · @<?= e($u['username']) ?></div></div>
      <form method="post" action="logout.php">
        <input type="hidden" name="csrf" value="<?= e($konfig['csrf']) ?>">
        <button type="submit" class="btn dan" id="btnLogout" style="width:100%;justify-content:center">Logout</button>
      </form>
    </div>
  </aside>
  <div class="sback" id="sideBack"></div>

  <main>
    <div class="top">
      <div class="top-l">
        <button class="sbtn" id="sideToggle" type="button" title="Sembunyikan / tampilkan sidebar" aria-label="Sembunyikan / tampilkan sidebar" aria-expanded="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/><polyline points="15 10 13 12 15 14"/></svg>
        </button>
        <div>
          <h1 id="hello">Selamat datang</h1>
          <p id="helloSub">CEO · Ringkasan proyek, sampel, dan kas NOFO.</p>
        </div>
      </div>
      <div class="chips">
        <span class="chip" id="chipTgl">Memuat data…</span>
        <span class="bell">Perlu dicek <b id="bellN">0</b></span>
      </div>
    </div>

    <!-- ===== VIEW: DASHBOARD ===== -->
    <div class="view" id="view-dashboard">
    <section class="kpis">
      <div class="kpi"><div class="l">Proyek aktif</div><div class="v" id="kAktif">0</div><div class="s" id="kAktifS"></div></div>
      <div class="kpi"><div class="l">Sampel menunggu hasil</div><div class="v" id="kQc">0</div><div class="s" id="kQcS"></div></div>
      <div class="kpi" data-need="margin"><div class="l">Margin rencana proyek berjalan</div><div class="v" id="kMargin">0</div><div class="s" id="kMarginS"></div></div>
      <div class="kpi" data-need="kas"><div class="l" id="kSaldoL">Saldo kas bulan ini</div><div class="v" id="kSaldo">0</div><div class="s" id="kSaldoS"></div></div>
    </section>

    <div class="grid">
      <section class="card c8" id="cPipeline">
        <h2>Pipeline proyek</h2>
        <p class="sub">Sebaran tahapan negosiasi dan pemenuhan pesanan klien saat ini.</p>
        <div class="flow" id="flow"></div>
        <div class="side-out" id="sideOut"></div>
      </section>
      <section class="card c4" id="cAlert">
        <h2>Perlu dicek</h2>
        <p class="sub">Peringatan operasional terkait anomali margin dan keterlambatan uji sampel.</p>
        <div class="alert" id="alerts"></div>
      </section>

      <section class="card c8" id="cProyek">
        <h2>Proyek terbaru</h2>
        <p class="sub">Daftar pengadaan aktif beserta estimasi nilai margin per proyek.</p>
        <div class="tw"><table id="tProyek"></table></div>
      </section>
      <section class="card c4" id="cArus" data-need="kas">
        <h2>Arus kas 6 bulan</h2>
        <p class="sub">Perbandingan realisasi kas masuk dan kas keluar bulanan.</p>
        <div class="legend"><span><i style="background:var(--green)"></i>Pemasukan</span><span><i style="background:var(--orange)"></i>Pengeluaran</span></div>
        <div id="chart"></div>
      </section>

      <section class="card c7" id="cSampel">
        <h2>Sampel QC terbaru</h2>
        <p class="sub">Riwayat pengiriman sampel komoditas per item proyek dan status evaluasi kualitas.</p>
        <div class="tw"><table id="tSampel"></table></div>
      </section>
      <section class="card c5" id="cTawar">
        <h2>Penawaran supplier</h2>
        <p class="sub">Rekomendasi harga beli terbaik dari katalog mitra pemasok aktif.</p>
        <div class="tw"><table id="tTawar"></table></div>
      </section>

      <section class="card c7" id="cKas" data-need="kas">
        <h2>Transaksi kas terbaru</h2>
        <p class="sub">Catatan mutasi pemasukan (klien &amp; non-klien) dan pengeluaran operasional terbaru.</p>
        <div class="tw"><table id="tKas"></table></div>
      </section>
      <section class="card c5" id="cMarginKom" data-need="margin">
        <h2>Margin rencana per komoditas</h2>
        <p class="sub">Kontribusi estimasi keuntungan bersih berdasarkan jenis komoditas.</p>
        <div class="bars" id="bars"></div>
      </section>
    </div>
    </div>

    <!-- ===== VIEW LAIN ===== -->
    <div class="view hidden" id="view-proyek"></div>
    <div class="view hidden" id="view-sampel"></div>
    <div class="view hidden" id="view-klien"></div>
    <div class="view hidden" id="view-supplier"></div>
    <div class="view hidden" id="view-komoditas"></div>
    <div class="view hidden" id="view-kas"></div>
    <div class="view hidden" id="view-laporan"></div>
    <div class="view hidden" id="view-tim"></div>

    <p class="foot">NOFO Internal Management System · Terhubung ke database PostgreSQL (EERD 13 entitas).</p>
  </main>
</div>
<div id="modalRoot"></div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>

<script>window.NOFO = <?= json_encode($konfig, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE) ?>;</script>
<script src="assets/js/dashboard.js?v=<?= $versi('assets/js/dashboard.js') ?>"></script>
</body>
</html>
