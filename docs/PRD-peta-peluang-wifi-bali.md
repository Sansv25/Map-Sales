# PRD: Peta Peluang WiFi Bali (v2)

## 1. Ringkasan
Web geospasial untuk tim sales ICONNET Bali (PLN Icon Plus) yang menampilkan **heatmap skor potensi WiFi berbasis grid H3 resolusi 8**, **ranking kecamatan berbasis titik panas**, daftar **34.265 prospek tempat usaha beserta kontak**, **garis rute canvassing optimal (2-Opt TSP + OSRM)**, **Bot ICONNET AI**, dan **pencatatan status kunjungan opsional ber-PIN**.

Catatan penting: skor adalah **estimasi peluang**, bukan data pemakaian internet riil dari operator telekomunikasi. Label penafian ini wajib selalu tampil di UI.

## 2. Pengguna & Mode Akses
- **Pengguna:** Tim sales lapangan (prioritas mobile 360px dan desktop).
- **Akses baca:** Terbuka untuk seluruh komponen peta, ranking, dan prospek (`app_readonly` SELECT + RLS).
- **Akses tulis (Tahap 2 opsional):** Pencatatan status kunjungan lapangan (`visits`) hanya terbuka jika `SALES_PIN` dikonfigurasi di server dan terautentikasi lewat cookie sesi `HttpOnly`.

## 3. Sumber Data
Lihat [DATA_SOURCES.md](../DATA_SOURCES.md) untuk daftar lengkap sumber, skema, dan status lisensi:
- **Bangunan:** Overture Maps (`buildings`)
- **Penduduk:** WorldPop 100m Global Population Raster
- **Fasilitas Pemicu & Detail Tempat:** Overture Maps (`places`)
- **Infrastruktur PLN & BTS:** Overture Maps (`infrastructure`)
- **Daya Beli:** BPS Provinsi Bali 2024 (`pipeline/static/bps_spending.csv`)
- **Batas Administrasi:** geoBoundaries ADM2 (Kabupaten) & ADM3 (Kecamatan). *(Catatan: kolom `desa` dibiarkan `null` karena geoBoundaries tidak memiliki ADM4 dan cakupan batas desa publik tidak memadai).*
- **Kecepatan Internet (Feature-flagged):** Ookla Open Data (CC BY-NC-SA 4.0) dinonaktifkan secara default (`NEXT_PUBLIC_ENABLE_OOKLA=false`) sampai keputusan lisensi komersial ditetapkan.

## 4. Model Skor & Kalibrasi
Grid menggunakan **Uber H3 Resolusi 8** (`8.700` hexagon daratan Bali; `7.014` hexagon aktif `>= 10` bangunan).

| Komponen | Sumber & Normalisasi | Bobot Default |
|---|---|---|
| `c_building` | `log1p` jumlah bangunan (capped p99 aktif) | `0,25` |
| `c_population` | `log1p` penduduk raster WorldPop (capped p99 aktif) | `0,20` |
| `c_trigger` | `log1p` POI bernama tervalidasi (`confidence >= 0.5`) | `0,20` |
| `c_internet_gap` | Ookla `fixed`/`mobile` (`>= 5` tes, dinonaktifkan jika flag off) | `0,15` (atau `0` jika Ookla off) |
| `c_pln` | `0.5 + 0.5 * log1p` aset tiang/gardu PLN OSM (`0.5` bila kosong) | `0,10` |
| `c_economy` | Percentile rank konsumsi per kapita kabupaten (BPS Bali 2024) | `0,10` |

- Hexagon `< 10` bangunan ditandai `excluded = true` dan dikeluarkan dari ranking.
- Ambang prioritas (P1/P2/P3) dan stop warna peta dihitung dinamis memakai **kuantil (`p50`, `p80`, `p95`)** atas skor aktif sehingga pergeseran distribusi bobot tidak mematahkan kategori visual.

## 5. Fitur Terimplementasi
1. **Peta & Heatmap GPU:** MapLibre GL JS (OpenFreeMap) menghitung warna poligon langsung di shader via ekspresi tanpa `setData()` ulang; payload `/api/hexes` dikirim sebagai tuple kompak H3 + direkonstruksi di klien (`h3-js`).
2. **Multi-Hexagon & Filter:** Pilih hingga 5 hexagon, filter Kabupaten/Kota, preset strategi 1-klik, dan slider bobot.
3. **Ranking Area Per Kecamatan:** Pengurutan menurut jumlah hexagon titik panas (`>= p90`), jumlah penduduk di titik panas, atau skor rata-rata, plus ekspor CSV.
4. **Prospek & Kontak Aman:** `34.265` tempat terverifikasi dilengkapi telepon (`tel:`), situs web tervalidasi `http(s)`, alamat, dan status tutup sementara; pencarian global trigram dan radar radius `1 km`.
5. **Garis Rute & Bot ICONNET:** Algoritma Nearest-Neighbor + 2-Opt TSP (prioritas `confidence` tertinggi) dengan polyline OSRM, jadwal sesi, ekspor Google Maps multi-stop, ringkasan WhatsApp, serta Bot AI NVIDIA NIM dengan fallback non-blocking bila tidak aktif.
6. **Log Kunjungan Ber-PIN (Opsional):** Tabel `visits` dengan status `belum | dikunjungi | tertarik | closing | ditolak` dilindungi Next.js 16 `proxy.ts`, cookie HMAC `HttpOnly`, dan rate limit.

## 6. Skema Database Utama
- `hex_scores`: `8.700` cell H3 + RPC `get_hexes_compact(include_ookla)` & `get_hexes_geojson()`.
- `poi_places`: `34.265` tempat bernama dengan indeks `(h3_index, confidence DESC NULLS LAST)` dan indeks GIN trigram nama.
- `visits`: pencatatan status kunjungan sales per `poi_id`.
