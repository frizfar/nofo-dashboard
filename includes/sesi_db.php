<?php
// =====================================================================
// Penyimpanan sesi login di database (tabel aplikasi.sesi_login).
// Dipakai saat jalan di Vercel (environment variable NOFO_SESI_DB=1):
// server serverless tidak menyimpan file sesi di antara request, jadi
// sesi biasa akan hilang dan pengguna terus ter-logout.
// Di XAMPP tidak dipakai (sesi tetap berupa file seperti biasa).
// =====================================================================

class SesiDatabase implements SessionHandlerInterface, SessionUpdateTimestampHandlerInterface
{
    public function open(string $path, string $name): bool
    {
        return true;
    }

    public function close(): bool
    {
        return true;
    }

    public function read(string $id): string|false
    {
        $r = @pg_query_params(db(), 'SELECT data FROM aplikasi.sesi_login
                                     WHERE id_sesi = $1 AND diubah > now() - make_interval(secs => $2)',
                              [$id, SESI_IDLE_DETIK]);
        return ($r && pg_num_rows($r)) ? pg_fetch_result($r, 0, 0) : '';
    }

    public function write(string $id, string $data): bool
    {
        return (bool) @pg_query_params(db(), 'INSERT INTO aplikasi.sesi_login (id_sesi, data, diubah) VALUES ($1, $2, now())
                                              ON CONFLICT (id_sesi) DO UPDATE SET data = EXCLUDED.data, diubah = now()',
                                       [$id, $data]);
    }

    public function destroy(string $id): bool
    {
        return (bool) @pg_query_params(db(), 'DELETE FROM aplikasi.sesi_login WHERE id_sesi = $1', [$id]);
    }

    public function gc(int $max_lifetime): int|false
    {
        $r = @pg_query_params(db(), 'DELETE FROM aplikasi.sesi_login WHERE diubah < now() - make_interval(secs => $1)',
                              [max($max_lifetime, SESI_IDLE_DETIK)]);
        return $r ? pg_affected_rows($r) : false;
    }

    /** Dipakai session.use_strict_mode: ID sesi yang tidak ada di database ditolak. */
    public function validateId(string $id): bool
    {
        $r = @pg_query_params(db(), 'SELECT 1 FROM aplikasi.sesi_login
                                     WHERE id_sesi = $1 AND diubah > now() - make_interval(secs => $2)',
                              [$id, SESI_IDLE_DETIK]);
        return $r && pg_num_rows($r) > 0;
    }

    public function updateTimestamp(string $id, string $data): bool
    {
        return (bool) @pg_query_params(db(), 'UPDATE aplikasi.sesi_login SET diubah = now() WHERE id_sesi = $1', [$id]);
    }
}
