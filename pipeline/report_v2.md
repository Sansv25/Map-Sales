# Laporan Evaluasi Scoring & Data Tempat v2 (Fase 3.8)

> **Status:** Menunggu persetujuan pemilik sebelum memuat (`07_load_supabase.py` & `10_load_places_supabase.py`) atau mengubah bobot default (`economy: 0.10 -> 0.05`). Database produksi saat ini masih memakai snapshot v1 (`baseline_v1`).

## 1. Sebaran Skor Hexagon Aktif (p5 – p99)
Total hexagon: **8,700** (Aktif >= 10 bangunan: **7,014**, Excluded: **1,686**).

| Skenario / Model | p5 | p25 | p50 | p75 | p95 | p99 |
|---|---:|---:|---:|---:|---:|---:|
| **v1 Lama (5-layer default, Ookla OFF)** | 30.7 | 41.0 | 53.6 | 71.1 | 89.0 | 92.4 |
| **v2 Baru (log1p, 5-layer, economy=0.10)** | 33.0 | 42.4 | 49.0 | 59.2 | 80.6 | 90.9 |
| **v2 Usulan (log1p, 5-layer, economy=0.05)** | 32.3 | 42.5 | 49.4 | 59.3 | 80.1 | 90.8 |
| v1 Lama (6-layer dgn Ookla 2024 Q4) | 33.6 | 42.9 | 54.1 | 68.1 | 79.6 | 83.2 |
| v2 Baru (6-layer dgn Ookla 2026 Q3, min tests=5, mobile x0.5) | 35.5 | 43.6 | 49.6 | 58.4 | 73.8 | 80.7 |

## 2. Top 15 Hexagon Teratas (Mode Default Aktif: 5 Layer Non-Ookla)

### Sebelum (v1 Persentil)
| # | H3 Index | Kabupaten | Kecamatan | Bgn | Pdk | POI | `c_bgn` | `c_pop` | `c_trg` | `c_pln` | `c_eco` | Skor |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `8895a4c24dfffff` | Kabupaten Badung | Kuta Utara | 2670 | 3570 | 74 | 0.993 | 0.976 | 0.979 | 0.991 | 0.964 | **98.2** |
| 2 | `8895a4c225fffff` | Kota Denpasar | Denpasar Barat | 2542 | 5348 | 86 | 0.991 | 0.992 | 0.983 | 1.000 | 0.917 | **98.2** |
| 3 | `8895a4c22dfffff` | Kota Denpasar | Denpasar Barat | 3278 | 5262 | 57 | 0.999 | 0.991 | 0.973 | 0.991 | 0.917 | **98.0** |
| 4 | `8895a4c263fffff` | Kota Denpasar | Denpasar Barat | 2696 | 5486 | 67 | 0.994 | 0.992 | 0.977 | 0.994 | 0.917 | **98.0** |
| 5 | `8895a4c069fffff` | Kota Denpasar | Denpasar Selatan | 2227 | 4795 | 100 | 0.984 | 0.988 | 0.987 | 0.999 | 0.917 | **98.0** |
| 6 | `8895a4c267fffff` | Kabupaten Badung | Kuta Utara | 2877 | 4204 | 33 | 0.996 | 0.983 | 0.955 | 0.990 | 0.964 | **97.9** |
| 7 | `8895a4c26bfffff` | Kabupaten Badung | Kuta Utara | 1720 | 4195 | 89 | 0.967 | 0.983 | 0.985 | 0.992 | 0.964 | **97.8** |
| 8 | `8895a4c015fffff` | Kota Denpasar | Denpasar Selatan | 2733 | 5387 | 110 | 0.994 | 0.992 | 0.988 | 0.952 | 0.917 | **97.8** |
| 9 | `8895a4c245fffff` | Kabupaten Badung | Kuta Utara | 1818 | 3472 | 122 | 0.971 | 0.975 | 0.990 | 0.994 | 0.964 | **97.8** |
| 10 | `8895a4c061fffff` | Kota Denpasar | Denpasar Selatan | 2214 | 4137 | 95 | 0.984 | 0.982 | 0.986 | 0.992 | 0.917 | **97.7** |
| 11 | `8895a4c249fffff` | Kabupaten Badung | Kuta Utara | 2439 | 3904 | 31 | 0.989 | 0.979 | 0.953 | 0.995 | 0.964 | **97.6** |
| 12 | `8895a4ca1bfffff` | Kabupaten Badung | Kuta Selatan | 2856 | 3108 | 84 | 0.996 | 0.970 | 0.982 | 0.934 | 0.964 | **97.6** |
| 13 | `8895a4c02dfffff` | Kota Denpasar | Denpasar Selatan | 2109 | 4189 | 80 | 0.982 | 0.983 | 0.981 | 0.995 | 0.917 | **97.6** |
| 14 | `8895a4c127fffff` | Kabupaten Badung | Kuta | 1797 | 2931 | 106 | 0.970 | 0.967 | 0.988 | 0.994 | 0.964 | **97.6** |
| 15 | `8895a4c247fffff` | Kota Denpasar | Denpasar Barat | 2399 | 5590 | 92 | 0.988 | 0.993 | 0.986 | 0.934 | 0.917 | **97.4** |

### Sesudah (v2 log1p, economy=0.10)
| # | H3 Index | Kabupaten | Kecamatan | Bgn | Pdk | POI | `c_bgn` | `c_pop` | `c_trg` | `c_pln` | `c_eco` | Skor |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | `8895a4c313fffff` | Kota Denpasar | Denpasar Barat | 1560 | 4335 | 110 | 0.935 | 0.974 | 1.000 | 1.000 | 0.917 | **96.5** |
| 2 | `8895a4c225fffff` | Kota Denpasar | Denpasar Barat | 2542 | 5348 | 51 | 0.998 | 0.998 | 0.882 | 1.000 | 0.917 | **96.2** |
| 3 | `8895a4c069fffff` | Kota Denpasar | Denpasar Selatan | 2227 | 4795 | 56 | 0.981 | 0.986 | 0.903 | 1.000 | 0.917 | **95.8** |
| 4 | `8895a4c109fffff` | Kabupaten Badung | Kuta | 1440 | 2739 | 113 | 0.925 | 0.920 | 1.000 | 1.000 | 0.964 | **95.5** |
| 5 | `8895a4c127fffff` | Kabupaten Badung | Kuta | 1797 | 2931 | 64 | 0.954 | 0.928 | 0.932 | 1.000 | 0.964 | **94.9** |
| 6 | `8895a4c061fffff` | Kota Denpasar | Denpasar Selatan | 2214 | 4137 | 50 | 0.980 | 0.968 | 0.878 | 1.000 | 0.917 | **94.8** |
| 7 | `8895a4c245fffff` | Kabupaten Badung | Kuta Utara | 1818 | 3472 | 54 | 0.955 | 0.948 | 0.895 | 1.000 | 0.964 | **94.6** |
| 8 | `8895a4c26bfffff` | Kabupaten Badung | Kuta Utara | 1720 | 4195 | 49 | 0.948 | 0.970 | 0.874 | 1.000 | 0.964 | **94.4** |
| 9 | `8895a4c24dfffff` | Kabupaten Badung | Kuta Utara | 2670 | 3570 | 43 | 1.000 | 0.951 | 0.845 | 0.942 | 0.964 | **94.1** |
| 10 | `8895a4c31bfffff` | Kota Denpasar | Denpasar Barat | 1579 | 4257 | 49 | 0.937 | 0.972 | 0.874 | 1.000 | 0.917 | **93.5** |
| 11 | `8895a4c02dfffff` | Kota Denpasar | Denpasar Selatan | 2109 | 4189 | 40 | 0.974 | 0.970 | 0.829 | 1.000 | 0.917 | **93.5** |
| 12 | `8895a4c147fffff` | Kabupaten Badung | Kuta | 1303 | 3076 | 181 | 0.913 | 0.934 | 1.000 | 0.824 | 0.964 | **93.4** |
| 13 | `8895a4c041fffff` | Kota Denpasar | Denpasar Barat | 2560 | 6003 | 99 | 0.999 | 1.000 | 1.000 | 0.500 | 0.917 | **93.1** |
| 14 | `8895a4c2edfffff` | Kota Denpasar | Denpasar Timur | 2648 | 6312 | 107 | 1.000 | 1.000 | 1.000 | 0.500 | 0.917 | **93.1** |
| 15 | `8895a4c233fffff` | Kota Denpasar | Denpasar Barat | 2543 | 6223 | 109 | 0.998 | 1.000 | 1.000 | 0.500 | 0.917 | **93.1** |

## 3. Perubahan Peringkat 10 Kecamatan Teratas (Rata-rata Skor Hexagon Aktif)

| Rank v2 | Rank v1 | Perubahan | Kecamatan | Kabupaten | Avg v1 | Avg v2 | Hex Aktif | POI v1 -> v2 |
|---:|---:|---:|---|---|---:|---:|---:|---:|
| 1 | 1 | 0 | Denpasar Barat | Kota Denpasar | 92.7 | 89.6 | 35 | 3937 -> 2076 |
| 2 | 2 | 0 | Kuta Utara | Kabupaten Badung | 90.8 | 86.9 | 56 | 6025 -> 4179 |
| 3 | 5 | +2 | Kuta | Kabupaten Badung | 87.9 | 85.5 | 32 | 6140 -> 4447 |
| 4 | 3 | -1 | Denpasar Utara | Kota Denpasar | 90.4 | 84.1 | 40 | 2611 -> 1299 |
| 5 | 4 | -1 | Denpasar Timur | Kota Denpasar | 89.6 | 82.3 | 44 | 2758 -> 1445 |
| 6 | 6 | 0 | Denpasar Selatan | Kota Denpasar | 86.5 | 82.0 | 70 | 5520 -> 3185 |
| 7 | 7 | 0 | Ubud | Kabupaten Gianyar | 83.7 | 77.7 | 68 | 4203 -> 3236 |
| 8 | 11 | +3 | Kuta Selatan | Kabupaten Badung | 78.0 | 71.9 | 158 | 4166 -> 2898 |
| 9 | 8 | -1 | Sukawati | Kabupaten Gianyar | 81.9 | 71.6 | 84 | 1189 -> 707 |
| 10 | 9 | -1 | Mengwi | Kabupaten Badung | 78.6 | 68.2 | 133 | 1762 -> 1085 |

## 4. Kasus Uji B1: Skala `log1p` vs Persentil pada POI Pemicu

| Kelompok POI (Hex Aktif) | Jumlah Hex v1 -> v2 | Avg `c_trigger` v1 | Avg `c_trigger` v2 | Avg Skor v1 | Avg Skor v2 |
|---|---:|---:|---:|---:|---:|
| `>= 250` POI (pusat bisnis padat) | 24 -> 12 | 0.9987 | 1.0000 | 91.6 | 91.6 |
| `20–30` POI (area sedang) | 161 -> 140 | 0.9432 | 0.7221 | 84.1 | 79.0 |
| `0` POI (tanpa fasilitas bisnis) | 3676 -> 4159 | 0.3070 (lantai) | 0.0000 | 42.8 | 43.6 |

- Selisih rata-rata `c_trigger` antara `>=250 POI` vs `20–30 POI`: **`0.0555` (v1)** meningkat menjadi **`0.2779` (v2)**.

## 5. Diagnostik Ookla v2 (Untuk Referensi Jika Lisensi Diaktifkan)

- Kuartal terbaru ditemukan otomatis oleh `05_ookla.py`: **2026 Q3** (sebelumnya hardcoded `2024 Q4`).
- Hexagon dengan data Ookla mentah (2026 Q3): **4,728** (`fixed`: 4,341, `mobile`: 387).
- Hexagon dibuang ke netral (`0.50`) karena jumlah tes `< 5`: **1,935** seluruh Bali (**1,905** pada hexagon aktif).
- Hexagon aktif dengan Ookla valid v2: **2,787** (`fixed`: 2,735, `mobile` dgn penyusutan `0.5`: 52).
- Catatan: Ookla tetap nonaktif di aplikasi web (`NEXT_PUBLIC_ENABLE_OOKLA=false`) sampai pemilik memutuskan lisensi komersialnya.

## 6. Kualitas Data Tempat & Konsistensi POI (B7, B9, D1)

- Total baris mentah Overture dalam bbox Bali: **125,415** (Di luar poligon hexagon daratan Bali: **3,645**; Di dalam 8.700 hexagon Bali: **121,770**).
- Filter status & kepercayaan (`MIN_POI_CONFIDENCE = 0.5`):
  - `permanently_closed` dibuang: **1** | `temporarily_closed` (tetap disimpan dengan status): **2**
  - `confidence < 0.5` dibuang: **39,151** dari 121,770 (32.2%)
  - Sebaran `confidence` di Bali: `p10=0.287`, `p25=0.442`, `p50=0.606`, `p75=0.772`, `p90=0.907`
- **Konsistensi 1:1 (B7):** `sum(hex_triggers.trigger_count)` = **34,265**, jumlah baris `places_detail.parquet` = **34,265** (sebelumnya v1: 53.798 vs 55.858).
- **Pengayaan Kontak (D1):** dari 34,265 POI v2, tersedia `phone`: **27,666** (80.7%), `website`: **12,911** (37.7%), `address`: **30,494** (89.0%).

### Hasil Audit Sampling 50 Tempat Kategori `kantor` & `sekolah` (B9)
- **Sebelum penyempitan (`v1`, 55.858 POI):**
  - **`kantor` (8.017 baris):** Gabungan tag `bank|financial|government` memasukkan `100` ATM (`atm`), `200` loket transfer (`money_transfer_service`), `882`+`163` bank/LPD, `223` koperasi kredit, `336` jasa keuangan mikro, `1.869` banjar/organisasi sosial/komunitas (`community_center`/`social_or_community_service`), serta `97` pos militer. Estimasi noise ATM/bank/loket/banjar mencapai **~24%–49% (>10%)**.
  - **`sekolah` (4.719 baris + sampling mentah 50 acak):** Pencocokan tag `education` dan kurangnya pengenalan `college_university` (karena underscore) memasukkan bimbel (`Bimbel BTW`, `Kumon`, `Ganesha Operation`, `Les Baca Anemone`), kursus bahasa/memasak (`language_school`, `cooking_school`), sanggar, perpustakaan, serta kampus/lab universitas (~26% salah kategori di sampel 50 acak).
- **Sesudah penyempitan (`v2`, 34.265 POI bernama dgn `confidence >= 0.5`):**
  - `kampus`: **563** | `sekolah`: **2.033** | `kantor`: **2.606** | `hotel`: **13.809** | `kuliner`: **15.254** (seluruh ATM, cabang bank/BPR/koperasi, transfer uang, bimbel, kursus, dan jasa tukang cukur/`barber` dikeluarkan).
  - Hasil sampling acak **50 tempat v2 per kategori**: `kantor` mencapai **46/50 (92%)** kantor dinas/swasta/notaris/coworking/telko yang sesuai (**0%** bank/ATM, ~**8%** salah tag Overture seperti homestay/sekolah yang oleh Overture sendiri diberi tag `government_office`/`property_management`); `sekolah` mencapai **45/50 (90%)** sekolah formal SD–SMK/MTs/MA (**2%** bimbel lolos [1 dari 50] dan ~8% salah tag Overture di sumber mentah — jauh di bawah ambang 10%).

## 7. Keputusan Pemilik Sebelum Eksekusi ke Produksi
1. Setujui hasil skor **v2 (`log1p`)** di atas untuk dimuat ke Supabase via `python pipeline/07_load_supabase.py` dan `python pipeline/10_load_places_supabase.py` (serta update fallback `data-fallback/bali_hexes.compact.json`)?
2. Usulan Fase 3.4: turunkan bobot default `economy` dari **`0.10` -> `0.05`** (karena nilai BPS masih seragam per kabupaten; tabel perbandingan sudah ada di Bagian 1)?
3. Isi kolom `sumber_url` yang masih bertanda `TODO` di `pipeline/static/bps_spending.csv` bila link tabel resmi BPS Provinsi Bali 2024 ingin ditautkan permanen.