# Rules: Peta Peluang WiFi Bali (v2)

## Konteks Proyek
Aplikasi intelijen spasial & rute canvassing ICONNET Bali (Next.js 16 App Router + TypeScript strict + MapLibre GL JS + Supabase PostGIS + Python geospatial pipeline). Baca `docs/PRD-peta-peluang-wifi-bali.md` sebelum mengubah skema atau logika skor.

## Stack Baku
- Next.js 16 (`cacheComponents`, `proxy.ts`, `'use cache'` + `revalidateTag(tag, { expire: 0 })`)
- Tailwind CSS v4
- MapLibre GL JS + OpenFreeMap tiles + `h3-js` rekonstruksi poligon di klien
- PostgreSQL / PostGIS Supabase (`app_readonly` untuk server web via Supavisor port 6543, `DATABASE_CA_CERT` opsional — disarankan di produksi untuk `verify-ca`; writer admin hanya untuk pipeline Python)
- Rate limit via Upstash Redis (`lib/rateLimit.ts`)

## Aturan Umum & Keamanan
1. **Bahasa UI:** Indonesia. **Kode, tipe, komentar:** Inggris. Mobile-first (uji di lebar 360px & desktop).
2. **Dilarang** scraping Google Maps, Mamikos, OLX, atau sumber non-komersial tanpa persetujuan.
3. **Database & RLS:**
   - RLS aktif di semua tabel (`hex_scores`, `poi_places`, `visits`). Role `anon` hanya boleh `SELECT`.
   - Role web `app_readonly` hanya boleh `SELECT` pada `hex_scores`/`poi_places`, dan `INSERT`/`UPDATE` pada `visits` hanya setelah `proxy.ts` + `/api/visits` memverifikasi cookie sesi HMAC `SALES_PIN`.
   - Rahasia (`.env.local`, PIN, DB admin URL, NVIDIA key) dilarang masuk git; tambah kunci baru ke `.env.example`.
4. **Next.js 16 Compliance:** Selalu cek `node_modules/next/dist/docs/` sebelum memakai API caching/routing/proxy baru.
5. **Pipeline & Validasi:**
   - Perubahan skor atau bobot default wajib disertai laporan komparasi sebelum/sesudah sebelum dimuat ke produksi.
   - `04_triggers.py` dan `09_extract_places_detail.py` wajib memakai shared iterator `overture_utils.iter_places` dan membuang baris lama di `10_load_places_supabase.py` agar `sum(hex_scores.trigger_count) == count(poi_places)`.
6. **XSS & URL Safety:** Semua teks eksternal masuk HTML popup di-escape (`escapeHtml`); nomor telepon hanya `tel:` terfilter dan tautan situs hanya `http://` atau `https://`.
7. **Verifikasi Wajib Sebelum Commit/Laporan:**
   - `npx tsc --noEmit`
   - `npm run lint`
   - `npm test`
   - `npm run build`
   - `python -m unittest -v pipeline/test_categorize_poi.py`
