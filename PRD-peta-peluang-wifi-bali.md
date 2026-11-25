# PRD: Peta Peluang WiFi Bali

## 1. Ringkasan
Web untuk tim sales yang menampilkan **heatmap skor potensi penjualan WiFi** di seluruh Bali dan **ranking area** (kecamatan/desa). Skor dihitung dari data pengganti (proxy) karena data pemakaian paket data per lokasi adalah milik operator seluler dan tidak publik.

Catatan penting: skor adalah **estimasi peluang**, bukan fakta pemakaian data. Label ini harus terlihat di UI.

## 2. Tujuan dan Non-Tujuan
**Tujuan**
- Sales bisa menjawab "area mana yang harus saya datangi minggu ini?" dalam < 1 menit.
- Semua data dari sumber gratis dan legal.
- Tanpa login, hanya baca.

**Non-tujuan (bukan MVP)**
- Tanya jawab AI (tahap 2)
- Input/penandaan data oleh sales
- Laporan PDF
- Data internal pelanggan dan area fiber
- Scraping Google Maps / Mamikos / OLX (dilarang)

## 3. Pengguna
Tim sales internal. Perangkat utama: HP (mobile-first), sekunder: laptop.

## 4. Sumber Data (gratis)
Semua skema dan lisensi harus diverifikasi saat implementasi, karena bisa berubah.

| Data | Sumber | Dipakai untuk |
|---|---|---|
| Bangunan | Overture Maps (buildings), alternatif Microsoft Building Footprints | Kepadatan bangunan hunian |
| Penduduk | WorldPop (raster Indonesia) | Kepadatan penduduk |
| Pemicu kos | Overture Places + OSM: kampus, SMA/SMK, kantor, hotel, pusat kuliner | Kepadatan pemicu |
| Kualitas internet | Ookla Open Data (tile kecepatan fixed dan mobile) | Celah kualitas internet |
| Batas wilayah | geoBoundaries (ADM2 kabupaten, ADM3 kecamatan) | Agregasi ranking |
| Kos tercatat | OSM + Overture Places | Pelengkap saja, cakupan Bali kemungkinan tidak lengkap |

Hindari GADM (lisensi non-komersial) dan Google Earth Engine (gratis hanya non-komersial).

## 5. Model Skor
Grid: **H3 resolusi 8** (sekitar 0,7 km² per hexagon, kurang lebih 8 ribu hexagon untuk Bali). Resolusi 9 opsional kalau performa mengizinkan.

Tiap hexagon punya 4 komponen, dinormalisasi ke 0–1 memakai **percentile rank** di seluruh Bali:

| Komponen | Arti | Bobot default |
|---|---|---|
| `building` | kepadatan bangunan | 0,30 |
| `population` | kepadatan penduduk | 0,25 |
| `trigger` | kepadatan kampus/SMK/kantor/hotel/kuliner | 0,25 |
| `internet_gap` | 1 − percentile rank kecepatan Ookla (lambat = tinggi) | 0,20 |

`score = Σ (bobot × komponen)`, dikali 100.

Aturan:
- Hexagon **tanpa data Ookla**: `internet_gap = 0.5` (netral), dan ditandai `ookla_missing = true`.
- Hexagon dengan bangunan di bawah ambang minimum (mis. < 10 bangunan) **dikeluarkan dari ranking** agar area sepi dengan internet lambat tidak naik ke atas.
- Bobot bisa diubah sales lewat slider; skor dihitung ulang **di sisi klien** dari komponen yang sudah tersimpan.

## 6. Fitur MVP
1. Peta Bali (MapLibre GL JS, tanpa API key)
2. Heatmap hexagon berwarna sesuai skor, dengan legenda
3. Slider bobot 4 komponen + tombol reset
4. Filter kabupaten
5. Ranking area per kecamatan dan desa: skor rata-rata/tertinggi, jumlah hexagon, alasan singkat otomatis (berbasis template, contoh: "3 kampus/SMK di sekitar, internet rata-rata 15 Mbps")
6. Klik hexagon: panel detail komponen skor dan nilai mentah
7. Klik baris ranking: peta terbang ke area tersebut
8. Export CSV ranking
9. Pipeline data sekali jalan (Python) yang mengisi Supabase

## 7. Arsitektur
```
[Pipeline Python, dijalankan manual]
  Overture + OSM + WorldPop + Ookla + geoBoundaries
      -> DuckDB/GeoPandas -> agregasi per H3 res 8
      -> tabel hex_scores di Supabase (PostGIS)

[Next.js di Vercel]
  /api/hexes  -> GeoJSON FeatureCollection (cache CDN)
  /api/areas  -> data ranking dasar
  Klien: hitung skor berbobot + ranking di browser
  MapLibre + tile OpenFreeMap
```

Alasan hitung skor di klien: ~8 ribu hexagon ringan untuk browser, slider bobot jadi instan, dan tidak perlu query ulang ke database.

Peringatan teknis: PostgREST Supabase membatasi baris per request (default 1000). Jangan ambil hexagon lewat query tabel biasa. Gunakan **fungsi RPC yang mengembalikan satu GeoJSON**, atau file GeoJSON statis hasil pipeline.

## 8. Skema Database (Supabase)
Tabel `hex_scores`:

| Kolom | Tipe |
|---|---|
| `h3_index` | text, primary key |
| `geom` | geometry(Polygon, 4326), indeks GIST |
| `kabupaten`, `kecamatan`, `desa` | text |
| `building_count`, `population`, `trigger_count` | numeric/int |
| `trigger_breakdown` | jsonb (kampus, sekolah, kantor, hotel, kuliner) |
| `ookla_avg_down_kbps` | numeric, nullable |
| `ookla_missing` | boolean |
| `c_building`, `c_population`, `c_trigger`, `c_internet_gap` | real (0–1) |
| `updated_at` | timestamptz |

Row Level Security: aktif, hanya `SELECT` untuk `anon`. Tidak ada kebijakan tulis.

## 9. Non-Fungsional
- Heatmap seluruh Bali tampil < 3 detik pada koneksi 4G normal.
- Mobile-first, responsif.
- Bahasa UI: Indonesia.
- Atribusi sumber data wajib ada di footer (OSM, Overture, Ookla, WorldPop, geoBoundaries, peta).
- Tanpa data pribadi. Tidak ada nama atau nomor pemilik kos.

## 10. Risiko dan Catatan
| Risiko | Mitigasi |
|---|---|
| Pipeline data lebih berat dari web | Kerjakan pipeline lebih dulu, validasi dengan beberapa area yang sales kenal |
| Ookla jarang di pedesaan | Skor netral + penanda `ookla_missing` |
| Skor tidak cocok dengan realita lapangan | Validasi dengan hasil penjualan, tala bobot default |
| **Vercel Hobby untuk penggunaan non-komersial** | Alat sales perusahaan termasuk komersial; cek syarat Vercel, mungkin perlu plan berbayar atau hosting lain |
| Supabase free tier menjeda proyek yang tidak aktif | Cek kebijakan terbaru; data bisa dibangun ulang dari pipeline |
| URL terbuka tanpa login | Data turunan dari sumber terbuka, tapi pertimbangkan URL tidak publik atau PIN sederhana nanti |
| Batas free tier tile/geocoding berubah | Pakai OpenFreeMap, cek lagi sebelum rilis |

## 11. Kriteria Selesai MVP
- [ ] Pipeline menghasilkan `hex_scores` untuk seluruh Bali
- [ ] Heatmap tampil < 3 detik
- [ ] Slider bobot mengubah warna dan ranking secara instan
- [ ] Ranking per kecamatan dan desa bisa dibuka dan diurutkan
- [ ] Export CSV berfungsi
- [ ] Dicek manual: top 10 area masuk akal menurut sales
- [ ] Atribusi data tampil
- [ ] Deploy di Vercel berhasil

## 12. Tahap 2 (di luar MVP)
Tanya jawab bahasa natural (Gemini/Groq free tier), penandaan area oleh sales (PIN bersama), data internal pelanggan dan area fiber, laporan PDF.
