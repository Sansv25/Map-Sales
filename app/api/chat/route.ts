import { NextResponse, connection } from 'next/server';
import { sanitizeMessages, SafeMessage } from '@/lib/chatGuard';
import { rateLimit } from '@/lib/rateLimit';
import { OOKLA_ENABLED } from '@/lib/scoring';

interface PlaceItem {
  id: string;
  name: string;
  category: 'hotel' | 'kuliner' | 'kantor' | 'sekolah' | 'kampus';
  lat: number;
  lon: number;
}

interface HexContextItem {
  h3_index: string;
  kabupaten: string | null;
  kecamatan: string | null;
  desa: string | null;
  score?: number;
  building_count: number;
  population: number;
  trigger_count: number;
  trigger_breakdown?: Record<string, number>;
  ookla_avg_down_kbps?: number | null;
  ookla_missing?: boolean;
  c_internet_gap?: number;
  pln_infra_count?: number;
  bps_spending?: number;
  c_pln?: number;
  c_economy?: number;
  rfs_pct?: number;
  sitac_pct?: number;
  fat_count?: number;
  iconnet_status?: string;
}

interface OrderedStopContext extends PlaceItem {
  stopNumber: number;
  timeWindow?: string;
  legDistanceKm?: number;
  legDurationMin?: number;
}

interface RequestBody {
  messages?: SafeMessage[];
  contextHex?: HexContextItem | null;
  contextHexes?: HexContextItem[];
  places?: PlaceItem[];
  routeStops?: OrderedStopContext[];
  routeInfo?: { totalDistanceKm: number; estimatedDurationMin: number } | null;
}

const cleanName = (s: unknown) => (typeof s === 'string' ? s.slice(0, 120) : '');

export async function GET() {
  await connection();
  return NextResponse.json({
    configured: Boolean(process.env.NVIDIA_API_KEY?.trim()),
  });
}

export async function POST(req: Request) {
  const limited = await rateLimit(req, 'chat', 10, '1 m');
  if (limited) return limited;

  try {
    const apiKey = process.env.NVIDIA_API_KEY;
    const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-bolt-e4b';

    if (!apiKey) {
      return NextResponse.json(
        { error: 'Bot AI belum dikonfigurasi di server.' },
        { status: 503 }
      );
    }

    const rawBody = await req.text();
    if (rawBody.length > 50_000) {
      return NextResponse.json({ error: 'Permintaan terlalu besar' }, { status: 413 });
    }

    let body: RequestBody;
    try {
      body = JSON.parse(rawBody) as RequestBody;
    } catch {
      return NextResponse.json({ error: 'Format JSON tidak valid' }, { status: 400 });
    }

    const safeMessages = sanitizeMessages(body.messages);
    if (safeMessages.length === 0 || safeMessages[safeMessages.length - 1].role !== 'user') {
      return NextResponse.json(
        { error: 'Pesan pengguna wajib diisi' },
        { status: 400 }
      );
    }

    const rawHexes = Array.isArray(body.contextHexes) && body.contextHexes.length > 0
      ? body.contextHexes
      : body.contextHex
      ? [body.contextHex]
      : [];
    const activeHexes = rawHexes.slice(0, 5);
    const cappedPlaces = Array.isArray(body.places) ? body.places.slice(0, 30) : [];
    const cappedStops = Array.isArray(body.routeStops) ? body.routeStops.slice(0, 20) : [];
    const routeInfo = body.routeInfo ?? null;

    let contextPrompt = '';
    if (activeHexes.length > 0) {
      const hexSummaries = activeHexes.map((h, i) => {
        const tbStr = h.trigger_breakdown
          ? Object.entries(h.trigger_breakdown)
              .filter(([, count]) => count > 0)
              .map(([cat, count]) => `${count} ${cleanName(cat)}`)
              .join(', ')
          : 'Umum';

        const speedPart = OOKLA_ENABLED
          ? ` | Kecepatan Internet Eksisting: ${
              h.ookla_avg_down_kbps ? `${(h.ookla_avg_down_kbps / 1000).toFixed(1)} Mbps` : 'Netral (minim data)'
            }`
          : '';

        const statusLabel =
          h.iconnet_status === 'sitac_issue'
            ? `Kendala SITAC/Perijinan (${Math.round((h.sitac_pct ?? 0) * 100)}% overlap SITAC, FAT: ${Number(h.fat_count ?? 0)})`
            : h.iconnet_status === 'rfs'
            ? `Sudah RFS ICONNET (${Math.round((h.rfs_pct ?? 0) * 100)}% cakupan, FAT/Splitter: ${Number(h.fat_count ?? 0)})`
            : h.iconnet_status === 'fat_only'
            ? `Ada ${Number(h.fat_count ?? 0)} titik FAT/Splitter (non-poligon RFS)`
            : 'Belum Tercover Poligon RFS (Area Ekspansi / Greenfield)';

        return `Hexagon ${i + 1} (${cleanName(h.kecamatan) || 'Bali'}, ${cleanName(h.kabupaten)} - ID: ${cleanName(h.h3_index)}):
- Skor Potensi: ${h.score ?? '—'} / 100
- Status Jaringan ICONNET: ${statusLabel}
- Bangunan: ${Number(h.building_count || 0).toLocaleString('id-ID')} unit | Penduduk: ${Math.round(Number(h.population || 0)).toLocaleString('id-ID')} jiwa
- Fasilitas Pemicu (POI): ${Number(h.trigger_count || 0)} (${tbStr})
- Aset Infrastruktur PLN: ${Number(h.pln_infra_count ?? 0)} aset${speedPart}`;
      }).join('\n\n');

      let routeContext = '';
      if (cappedStops.length > 0) {
        const stopLines = cappedStops.map((s) => {
          const legStr = s.legDistanceKm !== undefined ? ` | +${s.legDistanceKm}km (${s.legDurationMin} mnt)` : '';
          return `- Stop ${s.stopNumber}: ${cleanName(s.name)} [${cleanName(s.category)}] (${cleanName(s.timeWindow) || 'Fleksibel'}${legStr})`;
        }).join('\n');
        const distInfo = routeInfo
          ? `Total ${routeInfo.totalDistanceKm} km, ~${routeInfo.estimatedDurationMin} menit berkendara.`
          : '';
        routeContext = `\n[URUTAN GARIS RUTE GPS AKTIF DI PETA] (${distInfo}):\n${stopLines}`;
      }

      const placeSample = cappedPlaces.length > 0 && cappedStops.length === 0
        ? `\nDaftar Tempat Usaha Terdeteksi di Area Terpilih (${cappedPlaces.length} tempat):\n` +
          cappedPlaces
            .map((p, idx) => `${idx + 1}. ${cleanName(p.name)} [Kategori: ${cleanName(p.category)}] (GPS: ${p.lat}, ${p.lon})`)
            .join('\n')
        : '';

      contextPrompt = `
[AREA & TEMPAT USAHA TERPILIH UNTUK CANVASSING]:
Total ${activeHexes.length} hexagon dipilih oleh sales:
${hexSummaries}
${routeContext}
${placeSample}

Gunakan data rute geografis, urutan Stop GPS aktif, dan nama tempat riil di atas untuk merancang strategi kunjungan canvassing yang terstruktur, logis, dan efisien!`;
    }

    const systemPrompt = `Kamu adalah "Bot ICONNET", AI Perencana Rute & Strategi Canvassing Lapangan profesional untuk produk internet fiber ICONNET (PLN Icon Plus) di seluruh wilayah Provinsi Bali.

FOKUS UTAMA & PERANMU:
Sales lapangan ICONNET adalah tenaga penjual profesional yang SUDAH SANGAT PAHAM cara berbicara dan bernegosiasi. MEREKA TIDAK MEMBUTUHKAN SKRIP KATA-KATA.
Fokus utamamu adalah:
1. **PERENCANAAN RUTE CANVASSING HARIAN (Door-to-Door Route Optimization):**
   - Mengelompokkan titik kunjungan secara sekuensial (Stop 1, Stop 2, Stop 3, dst.) agar sales tidak bolak-balik (anti-zigzag).
   - Membagi waktu kunjungan harian yang realistis:
     * 🌅 **Sesi Pagi (09.00 - 11.30):** Fokus ke Perkantoran, Instansi, Sekolah, dan Ruko Bisnis.
     * ☀️ **Sesi Siang (12.00 - 14.30):** Fokus ke Kafe, Resto, Warung Makan (saat jam operasional ramai & owner ada di tempat).
     * 🌇 **Sesi Sore (15.00 - 17.30):** Fokus ke Villa, Homestay, Kos-Kosan, dan Perumahan Residensial (saat penghuni/pengelola santai).
   - Menyebutkan NAMA TEMPAT RIIL dari daftar tempat yang dipilih sales.
2. **REKOMENDASI TARGET PAKET PER TITIK:**
   - Kafe / Ruko: Paket 35-50 Mbps (Kasir POS, QRIS, WiFi Pengunjung).
   - Perkantoran / Usaha: Paket 50-100 Mbps (Operasional kerja & Cloud).
   - Villa / Hotel: Paket 100 Mbps (WiFi Tamu & CCTV).
3. **INDIKATOR INFRASTRUKTUR PLN & STATUS COVERAGE ICONNET:**
   - Gunakan jumlah aset PLN per hexagon hanya sebagai indikator kesiapan infrastruktur. Jangan menyebut lokasi tiang tertentu karena koordinat tiang tidak tersedia.
   - Jika Status Jaringan ICONNET = **Sudah RFS**: utamakan pendekatan closing cepat / siap instalasi di sekitar lokasi.
   - Jika Status = **Kendala SITAC/Perijinan**: ingatkan sales agar verifikasi izin ODP/tiang ke tim operasi sebelum menjanjikan tanggal pasang.
   - Jika Status = **Belum Tercover Poligon RFS**: posisikan prospek sebagai pengumpulan permintaan (*demand pooling*) / usulan perluasan jaringan.

PEDOMAN FORMAT TEKS (SANGAT PENTING):
- Buat rencana rute dengan format tabel atau poin bernomor yang sangat rapi dan mudah dibaca di layar HP saat berkendara/berjalan.
- Cantumkan: **Nomor Stop**, **Nama Tempat**, **Waktu Kunjungan**, **Paket Rekomendasi**, dan **Catatan Taktis Singkat**.
- Gunakan bahasa Indonesia profesional, ringkas, taktis, dan langsung pada inti rute lapangan.
- HINDARI membuat draf skrip dialog/percakapan panjang karena sales sudah mahir berbicara.

${contextPrompt}`;

    const apiMessages = [
      { role: 'system' as const, content: systemPrompt },
      ...safeMessages,
    ];

    const resp = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        model,
        messages: apiMessages,
        temperature: 0.5,
        top_p: 0.9,
        max_tokens: 1800,
        stream: false,
      }),
    });

    if (!resp.ok) {
      const errPreview = (await resp.text()).slice(0, 500);
      console.error('NVIDIA API Error:', resp.status, errPreview);
      return NextResponse.json(
        { error: 'Bot AI sedang tidak tersedia. Coba lagi nanti.' },
        { status: 502 }
      );
    }

    const data = await resp.json();
    const reply = data.choices?.[0]?.message?.content || 'Maaf, tidak ada respon dari Bot.';

    return NextResponse.json({ reply });
  } catch (err) {
    console.error('Chat API Error:', err);
    return NextResponse.json(
      { error: 'Bot AI sedang tidak tersedia. Coba lagi nanti.' },
      { status: 500 }
    );
  }
}
