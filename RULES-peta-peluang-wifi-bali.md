# Rules: Peta Peluang WiFi Bali
(Simpan sebagai `AGENTS.md` / `.cursorrules` / rules file sesuai AI IDE yang dipakai.)

## Konteks proyek
Web hanya-baca untuk tim sales yang menampilkan heatmap H3 dan ranking area potensi penjualan WiFi di Bali. Baca `PRD-peta-peluang-wifi-bali.md` sebelum mengerjakan apa pun.

## Stack (jangan ganti tanpa izin)
- Next.js (App Router) + TypeScript strict
- Tailwind CSS
- MapLibre GL JS (tanpa API key), tile OpenFreeMap
- Supabase (Postgres + PostGIS) di sisi data
- Vercel untuk deploy
- Pipeline data: Python 3.11+, DuckDB, GeoPandas, `h3`, rasterstats/rasterio

## Aturan umum
1. Bahasa UI: **Indonesia**. Kode, nama variabel, dan komentar: Inggris.
2. Mobile-first. Uji di lebar 360px dulu.
3. Jangan menambah fitur di luar PRD (tanpa login, tanpa AI, tanpa input data oleh sales di MVP).
4. Jangan menambah dependency besar tanpa alasan. Sebutkan alasannya di PR/commit.
5. Jika ada yang ambigu, **tanya dulu**, jangan berasumsi.
6. Kerjakan per fase di Execution Brief, dan berhenti di akhir tiap fase untuk verifikasi.

## Aturan data dan legal
- **Dilarang** scraping Google Maps, Mamikos, OLX, atau situs lain yang melanggar ToS.
- Hanya pakai sumber di PRD. Sebelum memakai sumber baru, cek lisensi dan catat di `DATA_SOURCES.md`.
- Hindari GADM dan Google Earth Engine (non-komersial).
- Jangan menyimpan data pribadi (nama, nomor HP pemilik kos).
- Atribusi sumber wajib tampil di footer peta.
- Skema dan URL dataset bisa berubah: **verifikasi dulu** (lihat dokumentasi resmi), jangan menulis dari ingatan.

## Aturan pipeline
- Folder `pipeline/`, terpisah dari app Next.js.
- Idempoten: menjalankan ulang menghasilkan hasil yang sama dan boleh menimpa data lama (upsert pada `h3_index`).
- Konfigurasi di satu file (`config.py`): resolusi H3, bobot default, ambang minimum bangunan, bounding box Bali.
- Normalisasi memakai **percentile rank** di seluruh Bali.
- Hexagon tanpa data Ookla: `c_internet_gap = 0.5` dan `ookla_missing = true`.
- Hexagon di bawah ambang bangunan minimum: tandai `excluded = true` dan jangan masukkan ke ranking.
- Cetak ringkasan di akhir (jumlah hexagon, persentase tanpa Ookla, min/median/maks tiap komponen).
- Kunci service role hanya lewat environment variable, tidak boleh masuk repo.

## Aturan database (Supabase)
- RLS aktif di semua tabel. `anon` hanya boleh `SELECT`.
- Jangan mengandalkan query tabel biasa untuk mengambil semua hexagon (batas default 1000 baris). Pakai fungsi RPC yang mengembalikan satu GeoJSON atau file statis.
- Indeks GIST pada kolom geometri.
- Migrasi sebagai file SQL berurutan di `supabase/migrations/`.

## Aturan frontend
- Skor berbobot dan ranking dihitung **di klien** dari kolom `c_*`, supaya slider bobot instan.
- Komponen kecil dan terpisah: `Map`, `Legend`, `WeightPanel`, `RankingTable`, `HexDetail`, `Filters`.
- Pakai tipe TypeScript yang jelas untuk `HexFeature` dan `AreaRank`.
- Tampilkan keadaan loading, error, dan kosong.
- Tampilkan keterangan "Skor = estimasi potensi, bukan data pemakaian asli" yang terlihat jelas.
- Warna heatmap: skala berurutan satu warna, aman untuk buta warna; hexagon excluded dibuat transparan/abu.
- Target performa: heatmap Bali < 3 detik (GeoJSON di-gzip, cache header CDN).

## Aturan keamanan
- Tidak ada rahasia di klien. Hanya `NEXT_PUBLIC_SUPABASE_URL` dan anon key.
- `.env.local` masuk `.gitignore`. Sediakan `.env.example`.
- Tidak ada endpoint tulis di MVP.

## Gaya kode
- Fungsi kecil, nama jelas, tanpa kode mati.
- Tidak ada `any` kecuali dijelaskan.
- Tangani error dengan pesan yang bisa dipahami sales, bukan stack trace.
- Commit kecil dengan pesan jelas.

## Definisi selesai tiap tugas
- Berjalan tanpa error di console.
- Sudah dites manual di mobile dan desktop.
- Sesuai PRD dan tidak menambah fitur di luar cakupan.
- Catatan singkat apa yang berubah dan apa yang perlu diverifikasi manusia.
