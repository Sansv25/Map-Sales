# AI Execution Brief: Peta Peluang WiFi Bali

## Peran
Kamu engineer yang membangun MVP "Peta Peluang WiFi Bali". Ikuti `PRD-peta-peluang-wifi-bali.md` dan `RULES-peta-peluang-wifi-bali.md`. Kerjakan **per fase**, berhenti di akhir tiap fase, lalu laporkan hasil dan hal yang perlu diverifikasi manusia. Jika ada yang ambigu, tanya dulu.

## Hasil akhir
Web Next.js yang menampilkan heatmap hexagon H3 skor potensi WiFi seluruh Bali, ranking area, slider bobot, filter kabupaten, detail hexagon, dan export CSV. Data dari Supabase PostGIS, diisi oleh pipeline Python.

## Struktur repo yang diharapkan
```
/app                 # Next.js App Router
/components
/lib                 # tipe, scoring, util
/pipeline            # Python
  config.py
  01_boundaries.py
  02_buildings.py
  03_population.py
  04_triggers.py
  05_ookla.py
  06_build_hex.py
  07_load_supabase.py
/supabase/migrations
DATA_SOURCES.md
.env.example
```

---

## Fase 0: Setup dan verifikasi sumber data
Tugas:
1. Inisialisasi Next.js (TypeScript, Tailwind, App Router) dan folder `pipeline/`.
2. Verifikasi **setiap sumber data** di PRD: URL/akses terbaru, skema kolom, lisensi, cara mengunduh khusus Bali. Catat di `DATA_SOURCES.md`.
3. Tentukan bounding box Bali di `config.py`.
4. Tulis `.env.example`.

Selesai jika: `DATA_SOURCES.md` berisi tiap sumber lengkap dengan lisensi dan cara akses, dan app Next.js kosong bisa dijalankan.
**Berhenti dan laporkan** jika ada sumber yang ternyata tidak bisa dipakai gratis atau legal.

## Fase 1: Database
Tugas:
1. Migrasi: aktifkan PostGIS, buat tabel `hex_scores` sesuai PRD (bagian 8), indeks GIST, RLS dengan `SELECT` untuk `anon`.
2. Buat fungsi RPC `get_hexes_geojson()` yang mengembalikan satu FeatureCollection (tanpa terkena batas 1000 baris).
3. Tes dengan 2–3 baris contoh.

Selesai jika: RPC mengembalikan GeoJSON valid dan `anon` tidak bisa menulis.

## Fase 2: Pipeline data
Tugas (satu skrip per langkah, bisa dijalankan terpisah):
1. `01_boundaries`: ambil batas kabupaten dan kecamatan Bali. Desa bila sumber tersedia, kalau tidak, kosongkan dan laporkan.
2. `02_buildings`: hitung jumlah bangunan per hexagon H3 res 8.
3. `03_population`: agregasi raster WorldPop ke hexagon (jumlah penduduk).
4. `04_triggers`: hitung kampus, sekolah, kantor, hotel, kuliner per hexagon, simpan juga rinciannya (`trigger_breakdown`).
5. `05_ookla`: rata-rata kecepatan unduh per hexagon (utamakan fixed, fallback mobile). Jika tidak ada data, `ookla_missing = true`.
6. `06_build_hex`: gabungkan semua, hitung `c_*` (percentile rank), tandai excluded, cetak ringkasan statistik.
7. `07_load_supabase`: upsert ke `hex_scores`.

Selesai jika: tabel terisi untuk seluruh Bali dan ringkasan statistik masuk akal (lihat pemeriksaan di bawah).
Pemeriksaan manusia: tampilkan 10 hexagon teratas beserta komponennya, lalu minta saya konfirmasi bahwa areanya masuk akal (mis. sekitar Denpasar/Badung/kampus).

## Fase 3: Web, peta dan heatmap
Tugas:
1. Halaman utama dengan peta MapLibre (tile OpenFreeMap), terpusat di Bali.
2. Endpoint `/api/hexes` yang memanggil RPC, dengan header cache CDN.
3. Layer fill hexagon berwarna sesuai skor, dengan legenda.
4. Klik hexagon membuka panel detail (komponen, nilai mentah, rincian pemicu, status Ookla).
5. Footer atribusi sumber data dan keterangan "skor = estimasi".

Selesai jika: heatmap tampil < 3 detik dan klik hexagon menampilkan detail, di mobile dan desktop.

## Fase 4: Skor berbobot, filter, ranking
Tugas:
1. `lib/scoring.ts`: hitung skor dari `c_*` dan bobot (fungsi murni, ada unit test sederhana).
2. `WeightPanel`: 4 slider, normalisasi bobot, tombol reset ke default.
3. Filter kabupaten.
4. `RankingTable`: ranking per kecamatan (dan desa jika ada), tampilkan skor, jumlah hexagon, dan alasan singkat berbasis template. Hexagon excluded tidak dihitung.
5. Klik baris ranking: peta terbang ke area.
6. Export CSV ranking.

Selesai jika: menggeser slider mengubah warna peta dan urutan ranking secara instan, dan CSV bisa diunduh.

## Fase 5: Poles dan deploy
Tugas:
1. Keadaan loading, error, dan kosong.
2. Uji di lebar 360px, perbaiki tata letak.
3. Cek performa dan ukuran payload GeoJSON (gzip).
4. Set environment variable di Vercel dan deploy.
5. Tulis `README.md`: cara menjalankan pipeline, memperbarui data, dan deploy.

Selesai jika: semua poin "Kriteria Selesai MVP" di PRD tercentang dan URL produksi berfungsi.

---

## Hal yang harus kamu laporkan, bukan diputuskan sendiri
- Sumber data yang tidak bisa dipakai gratis atau legal
- Perubahan stack atau dependency besar
- Pilihan resolusi H3 selain 8
- Perubahan bobot default
- Kekhawatiran soal syarat Vercel Hobby untuk penggunaan komersial

## Di luar cakupan (jangan dikerjakan)
Login, AI/tanya jawab, input data oleh sales, laporan PDF, scraping Google Maps atau situs kos, data pelanggan internal.
