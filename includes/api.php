<?php
// =====================================================================
// Kerangka bersama untuk semua file di api/.
//
// Alur setiap request:
//   1. cek metode (GET untuk baca, POST untuk simpan)
//   2. cek login, token CSRF, dan hak akses jabatan
//   3. POST dijalankan dalam SATU transaksi database: kalau ada satu langkah
//      yang ditolak (oleh PHP atau trigger database), semuanya dibatalkan
//   4. balasan selalu JSON: {ok: true, pesan, ...} atau {ok: false, error}
//
// Semua query lewat q() = pg_send_query_params(): nilai dikirim terpisah
// dari teks SQL ($1, $2, ...), jadi aman dari SQL injection.
// =====================================================================
require_once __DIR__ . '/auth.php';

const GRADE_LIST     = ['A', 'B', 'C'];
const JABATAN_LIST   = ['CEO', 'COO', 'CMO', 'CFO', 'CTO', 'Anggota'];
const SUMBER_MASUK   = ['Pembayaran Client', 'Modal', 'Hibah', 'Hadiah Lomba', 'Lainnya'];
const KAT_BIAYA      = ['Pembelian Barang', 'Pembelian Sampel', 'Ongkir', 'Transport', 'Gaji', 'Sewa', 'Operasional', 'Lainnya'];
const KAT_WAJIB_SUPPLIER = ['Pembelian Barang', 'Pembelian Sampel'];
const METODE_BAYAR   = ['Tunai', 'Transfer', 'QRIS'];
const BULAN_PENDEK   = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Penolakan yang pesannya boleh langsung ditampilkan ke pengguna. */
class GagalApi extends RuntimeException
{
    public $kode;
    public function __construct($pesan, $kode = 400)
    {
        parent::__construct($pesan);
        $this->kode = $kode;
    }
}

/** Error dari PostgreSQL (aturan database menolak perubahan). */
class GagalDb extends RuntimeException
{
    public $sqlstate, $constraint;
    public function __construct($sqlstate, $pesan, $constraint)
    {
        parent::__construct($pesan);
        $this->sqlstate = (string) $sqlstate;
        $this->constraint = (string) $constraint;
    }
}

function kirim_json($kode, array $isi)
{
    http_response_code($kode);
    echo json_encode($isi, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Jalankan satu endpoint.
 * @param string      $metode 'GET' atau 'POST'
 * @param string|null $hak    kunci HAK_AKSES yang wajib dimiliki (null = cukup login)
 * @param callable    $aksi   function (array $input, array $pengguna): array
 */
function api_jalankan($metode, $hak, callable $aksi)
{
    header_aman();
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');

    try {
        if ($_SERVER['REQUEST_METHOD'] !== $metode) {
            header('Allow: ' . $metode);
            throw new GagalApi('Metode request tidak diizinkan.', 405);
        }
        $u = pengguna();
        if ($u === null) {
            throw new GagalApi('Sesi login berakhir. Silakan login lagi.', 401);
        }
        if ($metode === 'POST') {
            if (!csrf_valid($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null)) {
                throw new GagalApi('Token keamanan tidak valid. Muat ulang halaman lalu coba lagi.', 403);
            }
            if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
                throw new GagalApi('Data harus dikirim dalam format JSON.', 415);
            }
        }
        session_write_close();   // sesi cukup dibaca, request lain tidak perlu menunggu
        if ($hak !== null && !punya_hak($hak, $u)) {
            throw new GagalApi('Jabatan ' . $u['jabatan'] . ' tidak punya akses untuk aksi ini.', 403);
        }

        if ($metode === 'GET') {
            $hasil = $aksi($_GET, $u);
        } else {
            $input = json_decode(file_get_contents('php://input'), true);
            if (!is_array($input)) {
                throw new GagalApi('Isi request tidak bisa dibaca.', 400);
            }
            $hasil = transaksi(function () use ($aksi, $input, $u) {
                // siapa yang mengubah: dipakai trigger untuk mengisi RIWAYAT_PROYEK
                konteks($u, null, null);
                return $aksi($input, $u);
            });
        }
        kirim_json(200, ['ok' => true] + $hasil);
    } catch (GagalApi $e) {
        kirim_json($e->kode, ['ok' => false, 'error' => $e->getMessage()]);
    } catch (GagalDb $e) {
        kirim_json(409, ['ok' => false, 'error' => pesan_db($e)]);
    } catch (Throwable $e) {
        error_log('[NOFO API] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
        $pesan = $e instanceof RuntimeException && strpos($e->getMessage(), 'database') !== false
            ? $e->getMessage() : 'Terjadi kesalahan di server. Coba lagi.';
        kirim_json(500, ['ok' => false, 'error' => $pesan]);
    }
}

// ---------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------

/** Jalankan satu query berparameter. Error database dilempar sebagai GagalDb. */
function q($sql, array $param = [])
{
    $c = db();
    foreach ($param as $k => $v) {
        if (is_bool($v)) {
            $param[$k] = $v ? 't' : 'f';   // pg_query_params mengubah false jadi '' kalau tidak diubah dulu
        }
    }
    if (!pg_send_query_params($c, $sql, $param)) {
        throw new RuntimeException('Query gagal dikirim ke database.');
    }
    $r = pg_get_result($c);
    while (pg_get_result($c) !== false) {
        // kosongkan sisa hasil
    }
    $st = pg_result_status($r);
    if ($st === PGSQL_FATAL_ERROR || $st === PGSQL_BAD_RESPONSE || $st === PGSQL_NONFATAL_ERROR) {
        throw new GagalDb(pg_result_error_field($r, PGSQL_DIAG_SQLSTATE),
                          pg_result_error_field($r, PGSQL_DIAG_MESSAGE_PRIMARY),
                          pg_result_error_field($r, PGSQL_DIAG_CONSTRAINT_NAME));
    }
    return $r;
}

function q_satu($sql, array $param = [])
{
    $row = pg_fetch_assoc(q($sql, $param));
    return $row === false ? null : $row;
}

function q_semua($sql, array $param = [])
{
    return pg_fetch_all(q($sql, $param)) ?: [];
}

function q_nilai($sql, array $param = [])
{
    $r = q($sql, $param);
    return pg_num_rows($r) ? pg_fetch_result($r, 0, 0) : null;
}

/** Array PHP -> literal array PostgreSQL untuk dipakai dengan = ANY($n). */
function pg_array(array $nilai)
{
    return '{' . implode(',', array_map(function ($v) {
        return '"' . addcslashes((string) $v, '"\\') . '"';
    }, $nilai)) . '}';
}

function transaksi(callable $f)
{
    q('BEGIN');
    try {
        $hasil = $f();
        q('COMMIT');   // aturan yang dicek di akhir transaksi (DEFERRED) dijalankan di sini
        return $hasil;
    } catch (Throwable $e) {
        @pg_query(db(), 'ROLLBACK');
        throw $e;
    }
}

/** Isi konteks perubahan (siapa, alasan, detail) untuk trigger riwayat proyek. */
function konteks(array $u, $alasan, $detail)
{
    q('SELECT set_konteks($1, NULL, $2, $3)', [$u['id_anggota'], $alasan, $detail === null ? null : potong($detail, 255)]);
}

/** ID berikutnya (P011, S015, ...). Dikunci per tabel supaya dua orang tidak dapat ID yang sama. */
function id_baru($tabel, $kolom, $prefix, $lebar)
{
    q('SELECT pg_advisory_xact_lock(hashtext($1))', ['nofo_id_' . $tabel]);
    return q_nilai('SELECT id_berikut($1, $2, $3, $4)', [$tabel, $kolom, $prefix, $lebar]);
}

/** Terjemahkan error PostgreSQL jadi pesan yang mudah dipahami. */
function pesan_db(GagalDb $e)
{
    $c = $e->constraint;
    switch ($e->sqlstate) {
        case 'P0001':   // RAISE EXCEPTION dari trigger: pesannya sudah berbahasa Indonesia
            return $e->getMessage() . '.';
        case '23505':
            $peta = [
                'uq_sampel_menunggu' => 'Item ini masih punya sampel yang menunggu hasil QC.',
                'uq_sampel_lolos' => 'Item ini sudah punya sampel yang lolos QC.',
                'anggota_tim_username_key' => 'Username sudah dipakai anggota lain.',
                'komoditas_nama_komoditas_key' => 'Nama komoditas sudah terdaftar.',
                'pemasukan_no_invoice_key' => 'Nomor invoice sudah dipakai transaksi lain.',
                'item_proyek_id_proyek_id_komoditas_grade_key' => 'Komoditas dan grade yang sama sudah ada di item lain proyek ini.',
                'produk_supplier_pkey' => 'Supplier ini sudah punya penawaran untuk komoditas dan grade tersebut.',
            ];
            return $peta[$c] ?? 'Data yang sama sudah ada. Muat ulang halaman lalu coba lagi.';
        case '23503':
            return strpos($e->getMessage(), 'still referenced') !== false || strpos($e->getMessage(), 'masih') !== false
                ? 'Data ini masih dipakai di data lain, jadi tidak bisa dihapus atau diubah.'
                : 'Data rujukan tidak ditemukan. Muat ulang halaman lalu coba lagi.';
        case '23514':
        case '23502':
            $peta = [
                'mitra_kontak_wa_check' => 'Nomor WhatsApp harus diawali 62 dan berisi 10–15 digit.',
                'proyek_check' => 'Tanggal MoU tidak boleh sebelum tanggal dibuat proyek.',
                'proyek_check1' => 'Proyek berstatus Deal wajib punya tanggal MoU.',
                'sampel_qc_check' => 'Tanggal keluar sampel tidak boleh sebelum tanggal masuk.',
                'sampel_qc_check2' => 'Alasan wajib diisi untuk sampel yang Tidak Lolos.',
                'pengeluaran_check' => 'Pembelian barang / sampel wajib dibayar ke supplier.',
            ];
            return $peta[$c] ?? 'Isian tidak memenuhi aturan database (' . ($c ?: 'data wajib') . ').';
        case '22001':
            return 'Ada isian yang terlalu panjang.';
        case '22003':
        case '22P02':
        case '22007':
        case '22008':
            return 'Format angka atau tanggal tidak valid.';
        case '40001':
        case '40P01':
        case '55P03':
            return 'Data sedang diubah orang lain. Coba lagi sebentar.';
    }
    error_log('[NOFO DB] ' . $e->sqlstate . ' ' . $c . ' ' . $e->getMessage());
    return 'Perubahan ditolak oleh database.';
}

// ---------------------------------------------------------------------
// Validasi input (semua pesan sama dengan pesan di dashboard)
// ---------------------------------------------------------------------

function potong($s, $maks)
{
    return mb_substr((string) $s, 0, $maks, 'UTF-8');
}

/** Teks wajib/opsional dengan batas panjang. Kosong -> '' (opsional) atau error (wajib). */
function teks(array $in, $kunci, $label, $maks, $wajib = true)
{
    $v = $in[$kunci] ?? '';
    if (!is_string($v) && !is_numeric($v)) {
        throw new GagalApi("$label tidak valid.");
    }
    $v = trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', (string) $v));
    if ($v === '' && $wajib) {
        throw new GagalApi("$label wajib diisi.");
    }
    if (mb_strlen($v, 'UTF-8') > $maks) {
        throw new GagalApi("$label maksimal $maks karakter.");
    }
    return $v;
}

function tanggal(array $in, $kunci, $label, $wajib = true)
{
    $v = $in[$kunci] ?? '';
    if ($v === '' || $v === null) {
        if ($wajib) {
            throw new GagalApi("$label wajib diisi.");
        }
        return null;
    }
    if (!is_string($v) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
        throw new GagalApi("$label tidak valid.");
    }
    return $v;
}

/** Angka; $min dan $lebihDari menentukan batas bawah. Kosong -> null kalau tidak wajib. */
function angka(array $in, $kunci, $label, $wajib, $min = 0, $lebihDari = true, $maks = 9999999999999)
{
    $v = $in[$kunci] ?? null;
    if ($v === null || $v === '') {
        if ($wajib) {
            throw new GagalApi("$label wajib diisi.");
        }
        return null;
    }
    if (!is_numeric($v)) {
        throw new GagalApi("$label harus berupa angka.");
    }
    $n = $v + 0;
    if ($lebihDari ? !($n > $min) : !($n >= $min)) {
        throw new GagalApi("$label harus " . ($lebihDari ? 'lebih dari ' : 'minimal ') . $min . '.');
    }
    if ($n > $maks) {
        throw new GagalApi("$label terlalu besar.");
    }
    return $n;
}

function pilihan(array $in, $kunci, $label, array $daftar)
{
    $v = $in[$kunci] ?? '';
    if (!is_string($v) || !in_array($v, $daftar, true)) {
        throw new GagalApi("Pilih $label yang valid.");
    }
    return $v;
}

/** ID dengan awalan tertentu, contoh id_valid($in, 'id', 'Proyek', 'P') -> P001. */
function id_valid(array $in, $kunci, $label, $prefix, $wajib = true)
{
    $v = $in[$kunci] ?? '';
    if ($v === '' || $v === null) {
        if ($wajib) {
            throw new GagalApi("Pilih $label.");
        }
        return null;
    }
    if (!is_string($v) || !preg_match('/^' . $prefix . '\d{2,8}$/', $v)) {
        throw new GagalApi("$label tidak valid.");
    }
    return $v;
}

function bendera(array $in, $kunci)
{
    return !empty($in[$kunci]) && $in[$kunci] !== 'false';
}

/** Format tanggal seperti di dashboard: 26 Okt 2026. */
function tgl_id($s)
{
    if (!$s) {
        return '—';
    }
    [$y, $m, $d] = explode('-', $s);
    return (int) $d . ' ' . BULAN_PENDEK[(int) $m - 1] . ' ' . $y;
}

function rupiah($n)
{
    return ($n < 0 ? '−' : '') . 'Rp' . number_format(abs(round($n)), 0, ',', '.');
}

/** Angka dari database (NUMERIC) tanpa nol di belakang koma: "3500.00" -> 3500. */
function angka_db($v)
{
    return $v === null ? null : $v + 0;
}
