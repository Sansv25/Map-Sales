import { NextResponse } from 'next/server';

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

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
}

interface OrderedStopContext extends PlaceItem {
  stopNumber: number;
  timeWindow?: string;
  legDistanceKm?: number;
  legDurationMin?: number;
}

interface RequestBody {
  messages: ChatMessage[];
  contextHex?: HexContextItem | null;
  contextHexes?: HexContextItem[];
  places?: PlaceItem[];
  routeStops?: OrderedStopContext[];
  routeInfo?: { totalDistanceKm: number; estimatedDurationMin: number } | null;
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.NVIDIA_API_KEY;
    const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-bolt-e4b';

    if (!apiKey) {
      return NextResponse.json(
        { error: 'NVIDIA_API_KEY belum dikonfigurasi di server.' },
        { status: 500 }
      );
    }

    const body: RequestBody = await req.json();
    const { messages, contextHex, contextHexes, places, routeStops, routeInfo } = body;
    const safeMessages = Array.isArray(messages) ? messages.slice(-12) : [];

    // Consolidate selected hexagons (support array of up to 5 hexagons or single)
    const activeHexes: HexContextItem[] = contextHexes && contextHexes.length > 0
      ? contextHexes
      : contextHex ? [contextHex] : [];

    // Build context-aware prompt about selected area & places
    let contextPrompt = '';
    if (activeHexes.length > 0) {
      const hexSummaries = activeHexes.map((h, i) => {
        const tbStr = h.trigger_breakdown
          ? Object.entries(h.trigger_breakdown)
              .filter(([, count]) => count > 0)
              .map(([cat, count]) => `${count} ${cat}`)
              .join(', ')
          : 'Umum';

        const speedStr = h.ookla_avg_down_kbps
          ? `${(h.ookla_avg_down_kbps / 1000).toFixed(1)} Mbps`
          : 'Netral (minim data)';

        return `Hexagon ${i + 1} (${h.kecamatan || 'Bali'}, ${h.kabupaten || ''} - ID: ${h.h3_index}):
- Skor Potensi: ${h.score ?? '—'} / 100
- Bangunan: ${h.building_count.toLocaleString('id-ID')} unit | Penduduk: ${Math.round(h.population).toLocaleString('id-ID')} jiwa
- Fasilitas Pemicu (POI): ${h.trigger_count} (${tbStr})
- Tiang Listrik PLN: ${h.pln_infra_count ?? 0} aset | Kecepatan Internet Eksisting: ${speedStr}`;
      }).join('\n\n');

      let routeContext = '';
      if (routeStops && routeStops.length > 0) {
        const stopLines = routeStops.map((s) => {
          const legStr = s.legDistanceKm !== undefined ? ` | +${s.legDistanceKm}km (${s.legDurationMin} mnt)` : '';
          return `- Stop ${s.stopNumber}: ${s.name} [${s.category}] (${s.timeWindow || 'Fleksibel'}${legStr})`;
        }).join('\n');
        const distInfo = routeInfo ? `Total ${routeInfo.totalDistanceKm} km, ~${routeInfo.estimatedDurationMin} menit berkendara.` : '';
        routeContext = `\n[URUTAN GARIS RUTE GPS AKTIF DI PETA] (${distInfo}):\n${stopLines}`;
      }

      const placeSample = places && places.length > 0 && (!routeStops || routeStops.length === 0)
        ? `\nDaftar Tempat Usaha Terdeteksi di Area Terpilih (${places.length} tempat):\n` +
          places.slice(0, 30).map((p, idx) => `${idx + 1}. ${p.name} [Kategori: ${p.category}] (GPS: ${p.lat}, ${p.lon})`).join('\n') +
          (places.length > 30 ? `\n...dan ${places.length - 30} tempat usaha lainnya di area ini.` : '')
        : '';

      contextPrompt = `
[AREA & TEMPAT USAHA TERPILIH UNTUK CANVASSING]:
Total ${activeHexes.length} hexagon dipilih oleh sales:
${hexSummaries}
${routeContext}
${placeSample}

Gunakan data rute geografis, urutan Stop GPS aktif, nama tempat riil, dan koridor jalan di atas untuk merancang strategi kunjungan canvassing yang terstruktur, logis, dan efisien!`;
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
3. **EFISIENSI JALUR TIANG LISTRIK PLN:**
   - Arahkan rute menyusuri koridor jalan utama dan tiang PLN yang sudah ada agar pemasangan kabel drop-core fiber lebih cepat dan mudah disetujui.

PEDOMAN FORMAT TEKS (SANGAT PENTING):
- Buat rencana rute dengan format tabel atau poin bernomor yang sangat rapi dan mudah dibaca di layar HP saat berkendara/berjalan.
- Cantumkan: **Nomor Stop**, **Nama Tempat**, **Waktu Kunjungan**, **Paket Rekomendasi**, dan **Catatan Taktis Singkat**.
- Gunakan bahasa Indonesia profesional, ringkas, taktis, dan langsung pada inti rute lapangan.
- HINDARI membuat draf skrip dialog/percakapan panjang karena sales sudah mahir berbicara.

${contextPrompt}`;

    const apiMessages = [
      { role: 'system', content: systemPrompt },
      ...safeMessages,
    ];

    const resp = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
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
      const errText = await resp.text();
      console.error('NVIDIA API Error:', resp.status, errText);
      return NextResponse.json(
        { error: `Gagal memanggil model AI (${resp.status}): ${errText}` },
        { status: resp.status }
      );
    }

    const data = await resp.json();
    const reply = data.choices?.[0]?.message?.content || 'Maaf, tidak ada respon dari Bot.';

    return NextResponse.json({ reply });
  } catch (err) {
    console.error('Chat API Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}