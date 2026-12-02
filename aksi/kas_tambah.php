<?php
// =====================================================================
// POST api/index.php?ep=kas_tambah  (CEO, CFO)
// Catat transaksi kas: TRANSAKSI_KAS + tepat satu subtype (PEMASUKAN atau
// PENGELUARAN) dalam satu transaksi. Pencatat = anggota yang sedang login.
// Input: {jenis, tanggal, nominal, metode, keterangan, id_proyek?,
//         PEMASUKAN: sumber, no_invoice, id_mitra (klien) | PENGELUARAN: kategori, id_mitra (supplier)}
// =====================================================================
require __DIR__ . '/../includes/api.php';

api_jalankan('POST', 'kelola_kas', function (array $in, array $u) {
    $jenis = pilihan($in, 'jenis', 'jenis transaksi', ['PEMASUKAN', 'PENGELUARAN']);
    $tgl = tanggal($in, 'tanggal', 'Tanggal transaksi');
    $nom = angka($in, 'nominal', 'Nominal', true, 0, true, 9999999999999);
    $metode = pilihan($in, 'metode', 'metode bayar', METODE_BAYAR);
    $ket = teks($in, 'keterangan', 'Keterangan', 255, false);
    $proyek = id_valid($in, 'id_proyek', 'Proyek', 'P', false);
    $mitra = id_valid($in, 'id_mitra', 'Mitra', 'M', false);

    $p = null;
    if ($proyek !== null) {
        $p = q_satu('SELECT id_proyek, id_mitra FROM proyek WHERE id_proyek = $1', [$proyek]);
        if ($p === null) {
            throw new GagalApi("Proyek $proyek tidak ditemukan.");
        }
    }

    if ($jenis === 'PEMASUKAN') {
        $sumber = pilihan($in, 'sumber', 'sumber pemasukan', SUMBER_MASUK);
        $inv = null;
        if ($sumber === 'Pembayaran Client') {
            $inv = teks($in, 'no_invoice', 'Nomor invoice', 30, false);
            if ($inv === '') {
                throw new GagalApi('Nomor invoice wajib diisi untuk Pembayaran Client.');
            }
            if (q_nilai('SELECT 1 FROM pemasukan WHERE lower(no_invoice) = lower($1)', [$inv])) {
                throw new GagalApi("Nomor invoice $inv sudah dipakai pada transaksi lain.", 409);
            }
            if ($p === null) {
                throw new GagalApi('Pembayaran client wajib terkait proyek.');
            }
            if ($mitra === null) {
                throw new GagalApi('Klien pembayar wajib dipilih.');
            }
            if ($p['id_mitra'] !== $mitra) {
                $nm = q_semua('SELECT id_mitra, nama_mitra FROM mitra WHERE id_mitra = ANY($1::varchar[])', [pg_array([$mitra, $p['id_mitra']])]);
                $nm = array_column($nm, 'nama_mitra', 'id_mitra');
                throw new GagalApi('Klien (' . ($nm[$mitra] ?? $mitra) . ") bukan pemilik proyek $proyek (" . ($nm[$p['id_mitra']] ?? $p['id_mitra']) . ').');
            }
        } else {
            $mitra = null;   // sumber selain Pembayaran Client tidak punya klien & invoice
        }
    } else {
        $kategori = pilihan($in, 'kategori', 'kategori biaya', KAT_BIAYA);
        if (in_array($kategori, KAT_WAJIB_SUPPLIER, true) && $mitra === null) {
            throw new GagalApi("Kategori $kategori wajib dibayar ke supplier.");
        }
        if ($mitra !== null && q_nilai('SELECT 1 FROM supplier WHERE id_mitra = $1', [$mitra]) === null) {
            throw new GagalApi('Mitra yang dipilih bukan supplier.');
        }
    }

    $id = id_baru('transaksi_kas', 'id_transaksi', 'T', 3);
    q('INSERT INTO transaksi_kas (id_transaksi, tanggal, jenis, nominal, metode_bayar, keterangan, id_anggota, id_proyek)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [$id, $tgl, $jenis, $nom, $metode, $ket === '' ? null : $ket, $u['id_anggota'], $proyek]);
    if ($jenis === 'PEMASUKAN') {
        q('INSERT INTO pemasukan (id_transaksi, sumber_pemasukan, no_invoice, id_mitra) VALUES ($1, $2, $3, $4)',
          [$id, $sumber, $inv, $mitra]);
    } else {
        q('INSERT INTO pengeluaran (id_transaksi, kategori_biaya, id_mitra) VALUES ($1, $2, $3)',
          [$id, $kategori, $mitra]);
    }

    return ['id' => $id, 'pesan' => "Transaksi $id (" . strtolower($jenis) . ' ' . rupiah($nom) . ") dicatat oleh {$u['nama']}."];
});
