# Peta Peluang WiFi Bali (MapSales) — Sales Opportunity & Canvassing Route Planner

> **Aplikasi intelijen geospasial & perencanaan rute canvassing lapangan untuk penjualan WiFi fixed broadband (ICONNET / PLN Icon Plus) di seluruh Provinsi Bali berbasis grid hexagon Uber H3 (resolusi 8).**

Aplikasi ini membantu tim sales menjawab: *"Area mana yang paling potensial untuk didatangi minggu ini?"* dan langsung menghasilkan garis rute perjalanan optimal antar titik prospek di atas peta jalan nyata. Skor dihitung dari 6 layer data terbuka (*open data*) legal dan gratis.

---

## 📌 Model Skor Peluang (6 Layer Data Terbuka)

Grid menggunakan **H3 Resolusi 8** (~0,74 km² per cell, 8.700 hexagon daratan Bali). Tiap hexagon memiliki 6 komponen terkalibrasi (`log1p` untuk data hitungan, percentile untuk daya beli/Ookla):

| Komponen | Arti | Bobot Default | Sumber Data |
|---|---|---|---|
| **`building`** | Kepadatan bangunan fisik & komersial (`log1p`) | **0.25** (25%) | Overture Maps Foundation (`theme=buildings`) |
| **`population`** | Estimasi jumlah penduduk tetap (`log1p`) | **0.20** (20%) | WorldPop 100m High-Resolution Raster |
| **`trigger`** | Kepadatan POI pemicu ber-confidence tinggi (`log1p`) | **0.20** (20%) | Overture Maps (`theme=places`) — 34.265 tempat terverifikasi |
| **`internet_gap`** | Celah internet Ookla *(nonaktif default via `NEXT_PUBLIC_ENABLE_OOKLA=false`)* | **0.15** (0% saat off) | Ookla Speedtest® Open Data (`2026 Q3`, min 5 tes) |
| **`pln`** | Kesiapan infrastruktur tiang listrik & gardu PLN | **0.10** (10%) | Overture Maps (`theme=infrastructure`) |
| **`economy`** | Daya beli konsumsi per kapita bulanan (`bps_spending.csv`) | **0.10** (10%) | Badan Pusat Statistik (BPS) Provinsi Bali 2024 |

$$\text{Skor} = \left( \frac{\sum (\text{bobot} \times \text{komponen})}{\sum \text{bobot}} \right) \times 100$$

> *Catatan: Ranking wilayah tersedia di tingkat **Kabupaten & Kecamatan** (kolom `desa` dibiarkan `null` karena sumber geoBoundaries resmi belum menyertakan batas ADM4 Bali).*

---

## ✨ Fitur Utama

- **Heatmap H3 GPU & 4 Preset Strategi:** Pewarnaan langsung via shader MapLibre dengan ambang kuantil dinamis (`p50/p80/p95`) dan preset strategi (*Seimbang*, *Perumahan*, *Villa & Bisnis*, *Jalur PLN Padat*).
- **Ranking Kecamatan Titik Panas:** Urutkan kecamatan berdasarkan jumlah hexagon panas (`P90+`), penduduk di titik panas, atau skor rata-rata, lengkap dengan ekspor CSV.
- **Multi-Hexagon Canvassing (Maks. 5 Hexagon) + Kontak Tempat:** Klik hingga 5 hexagon sekaligus dan lihat prospek lengkap dengan alamat, tombol telepon (`tel:`), tautan situs web tervalidasi, serta log kunjungan lapangan opsional ber-PIN (`SALES_PIN`).
- **Garis Rute Canvassing GPS (2-Opt TSP + OSRM):** Mengurutkan hingga 15 stop berimbang lintas kategori/hexagon (prioritas `confidence` tertinggi) dengan polyline jalan raya nyata, ekspor Google Maps multi-stop, dan salin checklist WhatsApp beserta kontak.
- **Global Search (34.265 Tempat & Kecamatan) & Radar 1 km:** Pencarian cepat dengan indeks GIN trigram (`/api/search`) dan pindai area terdekat (`/api/nearby`).
- **Bot ICONNET AI (`/api/chat`):** Asisten strategi rute berbasis NVIDIA NIM (peta & rute GPS tetap berjalan penuh meski Bot AI nonaktif).
- **Info Last Update (`WITA`):** Menampilkan tanggal pembaruan data terbaru di footer dan panel detail.

---

## 🏗️ Arsitektur Sistem

```text
[Pipeline Data Python]
  Overture (Buildings, Places, Infrastructure) + WorldPop + Ookla + geoBoundaries + BPS CSV
      │
      ▼ (DuckDB / GeoPandas / rasterstats / h3 / log1p)
  Supabase (Postgres + PostGIS: tabel hex_scores, poi_places, visits)
      │
      ▼ (RPC get_hexes_compact() + Trigram/Spatial Indexes)
[Next.js 16 App Router (Turbopack + proxy.ts)]
  ├── /api/hexes      (Tuple kompak H3 + Single-layer cache + SHA-1 ETag + gzip)
  ├── /api/places     (Stratified balanced query + confidence ordering + kontak)
  ├── /api/search     (Pencarian 34k+ POI via pg_trgm)
  ├── /api/nearby     (Radar radius 1 km berbasis Haversine SQL)
  ├── /api/route      (NN + 2-Opt TSP + OSRM street geometry & legs)
  ├── /api/chat       (Bot ICONNET route advisor + runtime availability check)
  ├── /api/auth/pin   (Verifikasi PIN sales -> cookie sesi HttpOnly HMAC)
  ├── /api/visits     (Log status kunjungan sales dilindungi proxy.ts + PIN)
  └── /api/revalidate (Invalidasi tag cache on-demand dari pipeline)
      │
      ▼
  Klien Browser (React 19 + MapLibre GL JS + h3-js + OpenFreeMap tiles)
```

---

## 🚀 Memulai (Local Development)

### 1. Prasyarat
- Node.js v22.6+ (dibutuhkan untuk flag `--experimental-strip-types` pada `npm test`)
- Python 3.11+ (opsional jika menjalankan ulang pipeline data)
- Akun Supabase (dengan ekstensi `postgis` & `pg_trgm`)

### 2. Instalasi & Konfigurasi
```bash
git clone https://github.com/Sansv25/Map-Sales.git
cd Map-Sales

npm install
cp .env.example .env.local
```

Isi `.env.local` sesuai kredensial Anda (lihat `.env.example` untuk opsi lengkap):
```env
DATABASE_URL=postgresql://app_readonly.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:6543/postgres
DATABASE_URL_ADMIN=postgresql://postgres.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:5432/postgres
DATABASE_CA_CERT="-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----"
SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_ENABLE_OOKLA=false
NVIDIA_API_KEY=nvapi-...
NVIDIA_MODEL=nvidia/nemotron-3.5-bolt-e4b
```

### 3. Setup Database Supabase
Jalankan seluruh file migrasi di `supabase/migrations/` secara berurutan di Supabase SQL Editor (atau via skrip):
1. `20261123000001_create_hex_scores.sql`
2. `20261125000001_sync_full_schema.sql`
3. `20261125000002_include_updated_at_in_rpc.sql`
4. `20261125000003_add_search_and_nearby_indexes.sql`
5. `20261126000001_app_readonly_role.sql` *(setelahnya jalankan `ALTER ROLE app_readonly PASSWORD '...'` di SQL Editor)*
6. `20261126000002_get_hexes_compact.sql`
7. `20261126000003_poi_enrichment.sql`
8. `20261126000004_visits_tracking.sql`

> Dokumentasi desain lengkap tersedia di [`docs/`](docs/): [`PRD-peta-peluang-wifi-bali.md`](docs/PRD-peta-peluang-wifi-bali.md), [`RULES-peta-peluang-wifi-bali.md`](docs/RULES-peta-peluang-wifi-bali.md), dan [`EXECUTION-BRIEF-peta-peluang-wifi-bali.md`](docs/EXECUTION-BRIEF-peta-peluang-wifi-bali.md).

### 4. Verifikasi & Jalankan Web
```bash
npm test
npm run lint
npm run build
npm run dev
```
Buka [http://localhost:3000](http://localhost:3000).

---

## 🛠️ Menjalankan Pipeline Data (Python)

Jika ingin memperbarui dataset hexagon dan POI dari sumber asli Overture Maps, WorldPop, geoBoundaries, dan Ookla:

1. **Prasyarat & Dependensi:**
   - Python **3.11+**
   - Install paket geospasial:
     ```bash
     pip install -r requirements.txt
     ```
2. **Environment Variabel Tambahan (`.env.local`):**
   - `DATABASE_URL_ADMIN`: Koneksi writer (`postgres`) Supabase di port 5432 untuk skrip `07_load_supabase.py` dan `10_load_places_supabase.py`.
   - `OOKLA_YEAR` / `OOKLA_QUARTER` *(opsional)*: Paksa kuartal Ookla tertentu; bila kosong, `05_ookla.py` otomatis mencari kuartal terbaru yang tersedia di S3.
   - `APP_REVALIDATE_URL` & `REVALIDATE_SECRET` *(opsional)*: Memicu `POST /api/revalidate` otomatis setelah `07_load_supabase.py` selesai memperbarui database.
3. **Urutan Eksekusi Standar:**
   Gunakan orkestrator [`pipeline/run_all.py`](pipeline/run_all.py) agar urutan dependensi antar-skrip tidak tertukar (skrip `06` membutuhkan keluaran `08`):
   ```bash
   python pipeline/run_all.py
   # Atau jalankan subset tertentu, misal hanya langkah 04 hingga 06:
   python pipeline/run_all.py --from 04 --to 06
   ```
   Urutan penuh: `01_boundaries` -> `02_buildings` -> `03_population` -> `04_triggers` -> `05_ookla` -> `08_pln_infrastructure` -> `06_build_hex` -> `07_load_supabase` -> `09_extract_places_detail` -> `10_load_places_supabase`.
4. **Keluaran & Estimasi Unduhan:**
   - Seluruh file antara & hasil olahan (`.parquet` / `.geojson`) tersimpan di folder lokal [`data/`](data/) *(tidak di-commit ke git)*, sedangkan fallback ringan untuk aplikasi web diperbarui di [`data-fallback/bali_hexes.compact.json`](data-fallback/bali_hexes.compact.json) (`~1,74 MB`).
   - Estimasi pembacaan data jarak jauh (area bbox Bali): Overture Places streaming sekitar `125.415` baris mentah dalam ~`37 detik`; Ookla Open Data `2026 Q3` file Parquet global berukuran `348,2 MB` (fixed) & `~180,9 MB` (mobile) yang dibaca secara parsial via DuckDB `httpfs` dengan filter `quadkey LIKE '310102%'`.
5. **Invalidasi Cache Setelah Upload ke Supabase:**
   Jika `APP_REVALIDATE_URL` dan `REVALIDATE_SECRET` diset, `07_load_supabase.py` memanggil `POST /api/revalidate` secara otomatis agar server Next.js langsung menyajikan data terbaru tanpa menunggu TTL cache habis.

---

## ⚖️ Atribusi & Lisensi Data

- **Peta & Basemap**: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL) & [OpenFreeMap](https://openfreemap.org/).
- **Bangunan, POI & Infrastruktur**: [Overture Maps Foundation](https://overturemaps.org/) (CDLA-Permissive-2.0 & ODbL).
- **Populasi**: [WorldPop](https://www.worldpop.org/) (CC-BY-4.0).
- **Batas Administrasi**: [geoBoundaries](https://www.geoboundaries.org/) (CC-BY-4.0).
- **Data Ekonomi**: Badan Pusat Statistik (BPS) Provinsi Bali 2024.
- **Kecepatan Internet**: [Ookla Speedtest® Open Data](https://github.com/teamookla/ookla-open-data) (CC BY-NC-SA 4.0 — memerlukan lisensi komersial terpisah untuk penggunaan komersial penuh).

> **Penafian**: Skor adalah **estimasi peluang penjualan**, bukan data riil pemakaian kuota internet atau jaringan operator telekomunikasi tertentu.
