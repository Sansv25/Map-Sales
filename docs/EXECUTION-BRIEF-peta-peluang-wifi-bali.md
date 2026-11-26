# Execution Brief: Peta Peluang WiFi Bali (Status Terkini v2)

Dokumen ini mencatat riwayat fase implementasi dari MVP hingga perbaikan produksi v2:

- **MVP Awal (Fase 0–5 MVP):** Grid H3 res 8 Bali, PostGIS RPC, pipeline 6-layer, MapLibre + OpenFreeMap, radar 1 km, rute 2-Opt + OSRM, Global Search, dan Bot ICONNET AI (`394bed6`).
- **Perbaikan Produksi Fase 0–4:**
  - **Fase 0:** CI GitHub Actions (`.github/workflows/ci.yml`), prasyarat `node >= 22.6` (`package.json`).
  - **Fase 1:** Feature flag lisensi Ookla (`NEXT_PUBLIC_ENABLE_OOKLA=false`), sanitasi `/api/chat`, rate limiter Upstash, koneksi TLS pooler `app_readonly` port 6543, validasi query `h3` & escape `ILIKE`, kredit OSRM & caching rute.
  - **Fase 2:** Pewarnaan GPU via `lib/scoreExpression.ts` (tanpa re-tiling `setData`), payload kompak `get_hexes_compact(include_ookla)` + rekonstruksi H3 di klien (`h3-js`), cache satu lapis + SHA-1 ETag penuh, endpoint `/api/revalidate` + banner cadangan WITA.
  - **Fase 3:** `overture_utils.iter_places` (`confidence >= 0.5`, tanpa `permanently_closed`), normalisasi `log1p` (`log_scale`), kalibrasi kuantil dinamis (`p50/p80/p95`), penyempitan kategori POI (`34.265` POI paritas 1:1), pengayaan kontak & pengurutan `confidence DESC, md5(id)`, serta `pipeline/run_all.py` + `pipeline/report_v2.md`.
  - **Fase 4:** Ranking kecamatan berbasis jumlah titik panas (`'hot' | 'hotPop' | 'avg'`), tampilan kontak/alamat aman di popup & daftar tempat, prioritas `confidence` kandidat rute, dan kontak dalam ringkasan WhatsApp.
  - **Fase 5:** Pencatatan kunjungan opsional `visits` ber-PIN (`proxy.ts` + cookie `HttpOnly` HMAC + migrasi `20261126000004`), graceful fallback UI Bot AI (`GET /api/chat`), pemecahan modul `components/map/*` & `components/hex-detail/*`, tes validasi API (`test/test-api.mjs`), CI pipeline Python, dan sinkronisasi dokumen ke `docs/`.
