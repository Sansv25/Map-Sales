'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { HexProperties } from '@/lib/types';
import { OOKLA_ENABLED } from '@/lib/scoring';
import {
  PlaceItem,
  OrderedStop,
  RouteResponse,
  buildGoogleMapsMultiStopUrl,
  formatRouteWhatsAppSummary,
  sanitizeTelHref,
  getSafeHttpUrl,
} from '@/lib/routing';
import ReactMarkdown from 'react-markdown';
import {
  X,
  Building2,
  Users,
  Flame,
  MapPin,
  School,
  GraduationCap,
  Briefcase,
  Hotel,
  Utensils,
  Zap,
  Navigation,
  Search,
  ExternalLink,
  Loader2,
  Send,
  Trash2,
  ArrowUpRight,
  Route,
  Clock,
  Wifi,
  Coins,
  Car,
  Copy,
  Check,
  Radio,
  Phone,
  Globe,
} from 'lucide-react';

export type { PlaceItem };

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface HexDetailProps {
  selectedHexes: HexProperties[];
  onRemoveHex: (h3Index: string) => void;
  onClearAll: () => void;
  isOpen: boolean;
  initialTab?: 'metrics' | 'places' | 'chat';
  onClose: () => void;
  externalPrompt?: string | null;
  onClearExternalPrompt?: () => void;
  onRouteGenerated?: (
    routeGeoJson: GeoJSON.Feature<GeoJSON.LineString>,
    stops: OrderedStop[],
    info: { totalDistanceKm: number; estimatedDurationMin: number }
  ) => void;
  activeRouteStops?: OrderedStop[];
  routeInfo?: { totalDistanceKm: number; estimatedDurationMin: number } | null;
  onClearRoute?: () => void;
  userLocation?: { lat: number; lon: number } | null;
}

const INITIAL_BOT_MESSAGE: Message = {
  role: 'assistant',
  content:
    'Halo Rekan Sales! Saya **Bot ICONNET**, AI perencana rute canvassing door-to-door untuk **ICONNET Bali (PLN Icon Plus)**.\n\nSaya siap membantu Anda:\n- 🗺️ **Garis Rute Canvassing:** Menghubungkan titik kunjungan di peta tanpa bolak-balik (algoritma 2-Opt anti-zigzag)\n- ⏱️ **Jadwal Efisien:** Pembagian sesi kunjungan + estimasi jarak antar stop\n- 🎯 **Target Paket per Titik:** Rekomendasi bandwidth 35 Mbps s/d 100 Mbps sesuai jenis tempat usaha\n- ⚡ **Jalur Tiang PLN:** Memanfaatkan jalur tiang listrik terdekat untuk kemudahan instalasi fiber\n\nPilih 1 hingga 5 hexagon di peta, lalu klik tombol **"Buatkan Garis Rute Canvassing"** untuk memulai!',
};

function formatLastUpdateWita(iso?: string): string {
  if (!iso) return 'Belum tercatat';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Belum tercatat';
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
  return `${formatted} WITA`;
}

export default function HexDetail({
  selectedHexes,
  onRemoveHex,
  onClearAll,
  isOpen,
  initialTab = 'places',
  onClose,
  externalPrompt,
  onClearExternalPrompt,
  onRouteGenerated,
  activeRouteStops = [],
  routeInfo = null,
  onClearRoute,
  userLocation = null,
}: HexDetailProps) {
  const [activeTab, setActiveTab] = useState<'metrics' | 'places' | 'chat'>(initialTab);
  const [generatingRoute, setGeneratingRoute] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [listMode, setListMode] = useState<'route' | 'all'>('route');
  const [copiedWa, setCopiedWa] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Places state
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  const [totalInArea, setTotalInArea] = useState<number>(0);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [searchPlace, setSearchPlace] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // AI Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([INITIAL_BOT_MESSAGE]);
  const messagesRef = useRef<Message[]>(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const chatMessagesEndRef = useRef<HTMLDivElement>(null);

  const scrollChatToBottom = () => {
    chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (activeTab === 'chat') {
      scrollChatToBottom();
    }
  }, [messages, activeTab]);

  const selectedH3Key = useMemo(
    () => selectedHexes.map((h) => h.h3_index).join(','),
    [selectedHexes]
  );

  // Fetch places for all selected hexagons
  useEffect(() => {
    if (!selectedH3Key) {
      setPlaces([]);
      setTotalInArea(0);
      return;
    }

    let isMounted = true;
    setLoadingPlaces(true);
    setRouteError(null);

    fetch(`/api/places?h3=${encodeURIComponent(selectedH3Key)}`)
      .then((res) => {
        if (!res.ok) throw new Error('Gagal mengambil data tempat');
        return res.json();
      })
      .then((data) => {
        if (isMounted) {
          const loaded: PlaceItem[] = data.places || [];
          setPlaces(loaded);
          setTotalInArea(typeof data.total_in_area === 'number' ? data.total_in_area : loaded.length);
          setLoadingPlaces(false);
        }
      })
      .catch((err) => {
        console.error('Error loading places:', err);
        if (isMounted) {
          setPlaces([]);
          setTotalInArea(0);
          setLoadingPlaces(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [selectedH3Key]);

  // Handle Send Chat with functional state + latest refs to eliminate stale closures
  const handleSendChat = useCallback(
    async (
      textToSend?: string,
      overrideStops?: OrderedStop[],
      overrideInfo?: { totalDistanceKm: number; estimatedDurationMin: number } | null
    ) => {
      const text = (textToSend || chatInput).trim();
      if (!text || chatLoading) return;

      const userMsg: Message = { role: 'user', content: text };
      const historySnapshot = [...messagesRef.current, userMsg];
      setMessages(historySnapshot);
      if (!textToSend) setChatInput('');
      setChatLoading(true);

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: historySnapshot,
            contextHexes: selectedHexes,
            places: places.slice(0, 40),
            routeStops: overrideStops ?? activeRouteStops,
            routeInfo: overrideInfo ?? routeInfo,
          }),
        });

        const data = await res.json();
        if (res.status === 429) {
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: '⏳ Terlalu banyak permintaan ke Bot AI. Tunggu sebentar lalu coba kirim ulang pesan Anda.',
            },
          ]);
          return;
        }
        if (res.status === 502 || res.status === 503) {
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: '⚠️ Layanan Bot AI sedang sibuk atau belum siap. Anda tetap dapat menggambar garis rute dan memakai navigasi peta seperti biasa.',
            },
          ]);
          return;
        }
        if (!res.ok) {
          throw new Error(data.error || 'Gagal memproses pesan');
        }

        setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `⚠️ Maaf, terjadi kendala saat menghubungi AI: ${err instanceof Error ? err.message : 'Error koneksi'}.`,
          },
        ]);
      } finally {
        setChatLoading(false);
      }
    },
    [chatInput, chatLoading, selectedHexes, places, activeRouteStops, routeInfo]
  );

  // Filtered base places matching user search & category
  const filteredBasePlaces = useMemo(() => {
    return places.filter((p) => {
      const matchCat = categoryFilter === 'ALL'
        ? true
        : categoryFilter === 'edu'
        ? p.category === 'sekolah' || p.category === 'kampus'
        : p.category === categoryFilter;
      const matchSearch = p.name.toLowerCase().includes(searchPlace.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [places, categoryFilter, searchPlace]);

  // Generate Canvassing Route & Draw Route Line on Map!
  const handleGenerateCanvassingRoute = async () => {
    const candidates = filteredBasePlaces.length > 0 ? filteredBasePlaces : places;
    if (candidates.length === 0) return;

    setGeneratingRoute(true);
    setRouteError(null);

    try {
      const res = await fetch('/api/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          places: candidates,
          startLocation: userLocation,
          maxStops: 15,
        }),
      });

      const data: RouteResponse & { error?: string } = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal merancang rute GPS');
      }

      const info = {
        totalDistanceKm: data.totalDistanceKm,
        estimatedDurationMin: data.estimatedDurationMin,
      };

      onRouteGenerated?.(data.routeGeoJson, data.orderedStops, info);
      setListMode('route');

      // Request concise tactical briefing for the exact generated stops
      const kecList = Array.from(new Set(selectedHexes.map((h) => h.kecamatan).filter(Boolean))).join(', ');
      const prompt = `Garis rute canvassing untuk ${data.orderedStops.length} stop di area ${kecList || 'Bali'} telah digambar di peta (Total ${data.totalDistanceKm} km, ~${data.estimatedDurationMin} menit berkendara). Berikan ringkasan strategi lapangan singkat untuk Stop 1 s/d Stop ${data.orderedStops.length}!`;
      void handleSendChat(prompt, data.orderedStops, info);
    } catch (err) {
      console.error('Error generating route:', err);
      setRouteError(err instanceof Error ? err.message : 'Gagal membuat garis rute');
    } finally {
      setGeneratingRoute(false);
    }
  };

  // Handle external prompt cleanly
  useEffect(() => {
    if (externalPrompt) {
      setActiveTab('chat');
      void handleSendChat(externalPrompt);
      onClearExternalPrompt?.();
    }
  }, [externalPrompt, handleSendChat, onClearExternalPrompt]);

  if (!isOpen) return null;

  // Aggregate metrics across selected hexagons
  const totalBuildings = selectedHexes.reduce((acc, h) => acc + h.building_count, 0);
  const totalPopulation = Math.round(selectedHexes.reduce((acc, h) => acc + h.population, 0));
  const totalTriggers = selectedHexes.reduce((acc, h) => acc + h.trigger_count, 0);
  const totalPln = selectedHexes.reduce((acc, h) => acc + (h.pln_infra_count || 0), 0);
  const totalCellTowers = selectedHexes.reduce((acc, h) => acc + (h.cell_tower_count || 0), 0);
  const avgScore = selectedHexes.length > 0
    ? Math.round((selectedHexes.reduce((acc, h) => acc + (h.score || 0), 0) / selectedHexes.length) * 10) / 10
    : 0;

  const ooklaSpeeds = selectedHexes
    .filter((h) => !h.ookla_missing && h.ookla_avg_down_kbps)
    .map((h) => (h.ookla_avg_down_kbps as number) / 1000);
  const avgSpeedMbps = ooklaSpeeds.length > 0
    ? Math.round((ooklaSpeeds.reduce((a, b) => a + b, 0) / ooklaSpeeds.length) * 10) / 10
    : null;

  const bpsValues = selectedHexes
    .map((h) => h.bps_spending)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const avgBpsJuta = bpsValues.length > 0
    ? (bpsValues.reduce((a, b) => a + b, 0) / bpsValues.length / 1_000_000).toFixed(2)
    : null;

  const uniqueKecamatans = Array.from(
    new Set(selectedHexes.map((h) => h.kecamatan).filter(Boolean))
  );

  // Latest updated_at timestamp across currently selected hexagons
  const latestHexUpdateIso = selectedHexes.reduce<string | undefined>((latest, h) => {
    if (!h.updated_at) return latest;
    if (!latest) return h.updated_at;
    return new Date(h.updated_at).getTime() > new Date(latest).getTime() ? h.updated_at : latest;
  }, undefined);

  // Allow switching between route sequence stops and full prospect list even when route is active
  const showRouteStops = activeRouteStops.length > 0 && listMode === 'route';
  const filteredRouteStops = activeRouteStops.filter((p) => {
    const matchCat = categoryFilter === 'ALL'
      ? true
      : categoryFilter === 'edu'
      ? p.category === 'sekolah' || p.category === 'kampus'
      : p.category === categoryFilter;
    const matchSearch = p.name.toLowerCase().includes(searchPlace.toLowerCase());
    return matchCat && matchSearch;
  });

  const displayPlaces = showRouteStops ? filteredRouteStops : filteredBasePlaces;

  const getCategoryDetails = (cat: PlaceItem['category']) => {
    switch (cat) {
      case 'hotel':
        return {
          label: 'Hotel / Villa / Kos',
          icon: <Hotel className="w-3.5 h-3.5 text-rose-600" />,
          badge: 'bg-rose-50 text-rose-700 border-rose-200',
          need: 'Paket 50–100 Mbps (WiFi Tamu & CCTV)',
        };
      case 'kuliner':
        return {
          label: 'Kafe / Ruko / Resto',
          icon: <Utensils className="w-3.5 h-3.5 text-orange-600" />,
          badge: 'bg-orange-50 text-orange-700 border-orange-200',
          need: 'Paket 35–50 Mbps (Kasir POS, QRIS & Pengunjung)',
        };
      case 'kantor':
        return {
          label: 'Perkantoran / Usaha',
          icon: <Briefcase className="w-3.5 h-3.5 text-amber-600" />,
          badge: 'bg-amber-50 text-amber-800 border-amber-200',
          need: 'Paket 50–100 Mbps (Operasional Kerja & Cloud)',
        };
      case 'kampus':
        return {
          label: 'Kampus / Akademi',
          icon: <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />,
          badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          need: 'Paket 100 Mbps (Lab Komputer & Mahasiswa)',
        };
      case 'sekolah':
        return {
          label: 'Sekolah (SD-SMK)',
          icon: <School className="w-3.5 h-3.5 text-blue-600" />,
          badge: 'bg-blue-50 text-blue-700 border-blue-200',
          need: 'Paket 50–100 Mbps (Lab & Tata Usaha)',
        };
    }
  };

  const quickPrompts = [
    {
      label: '🗺️ Buat Rute Canvassing Hari Ini',
      prompt: `Rancang rute canvassing harian yang paling efektif untuk ${selectedHexes.length} hexagon terpilih (${uniqueKecamatans.join(', ')}). Kelompokkan urutan Stop dari pagi hingga sore tanpa zigzag.`,
    },
    {
      label: '⏱️ Urutan Kunjungan Pagi - Sore',
      prompt: `Bagikan jadwal kunjungan canvassing untuk prospek yang terpilih: pagi (kantor/sekolah), siang (kafe/kuliner), sore (villa/residensial).`,
    },
    {
      label: '⚡ Jalur Tiang Listrik PLN',
      prompt: `Berdasarkan ${totalPln} aset tiang PLN yang terdeteksi di area ini, bagaimana strategi mengarahkan sales agar target yang didatangi dekat dengan tarikan kabel fiber optik?`,
    },
    {
      label: '🎯 Prioritas Prospek Cepat Closing',
      prompt: `Dari daftar tempat usaha di area ini, pilihkan 5-7 tempat yang memiliki potensi closing tercepat untuk langganan internet ICONNET minggu ini.`,
    },
  ];

  const routeTargetCount = filteredBasePlaces.length > 0 ? Math.min(15, filteredBasePlaces.length) : Math.min(15, places.length);

  return (
    <div className="fixed bottom-0 left-0 right-0 sm:bottom-auto sm:left-auto sm:top-4 sm:right-4 z-30 w-full sm:w-[440px] max-w-full sm:max-w-[calc(100vw-2rem)] bg-white/95 backdrop-blur-xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[85vh] sm:max-h-[calc(100vh-4.5rem)] animate-in fade-in slide-in-from-right-4 duration-200">
      {/* 1. Header Workspace */}
      <div className="p-3 sm:p-3.5 border-b border-slate-200/80 bg-slate-900 text-white flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-cyan-400 shrink-0">
            <Route className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs sm:text-sm font-extrabold text-white truncate">
                {selectedHexes.length === 0
                  ? 'Perencana Canvassing Bali'
                  : selectedHexes.length === 1
                  ? `Kec. ${selectedHexes[0].kecamatan || 'Area'}`
                  : `Zona Canvassing (${selectedHexes.length} Hexagon)`}
              </h3>
              {selectedHexes.length > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-cyan-500/25 text-cyan-300 font-bold shrink-0">
                  {selectedHexes.length}/5 Hex
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-300 truncate">
              {uniqueKecamatans.length > 0
                ? `${uniqueKecamatans.join(', ')} • ${totalInArea > places.length ? `${places.length} dari ${totalInArea} Tempat` : `${places.length} Tempat`}`
                : 'Pilih 1-5 hexagon di peta untuk membuat rute'}
            </p>
            {selectedHexes.length > 0 && (
              <p className="text-[10px] text-cyan-300/90 flex items-center gap-1 mt-0.5 truncate" title="Cache server disinkronkan tiap 1 jam dari Supabase PostGIS; dataset sumber Overture/Ookla/BPS diperbarui berkala lewat pipeline.">
                <Clock className="w-2.5 h-2.5 shrink-0" />
                <span>Update Data: {formatLastUpdateWita(latestHexUpdateIso)}</span>
                <span className="text-slate-400">• Sync server: tiap 1 jam</span>
              </p>
            )}
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          aria-label="Tutup panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Selected Hexagons Tag Bar */}
      {selectedHexes.length > 0 && (
        <div className="px-3 py-1.5 bg-slate-800 text-white flex items-center justify-between gap-1 text-[11px] shrink-0 overflow-x-auto border-b border-slate-700">
          <div className="flex items-center gap-1 overflow-x-auto py-0.5">
            {selectedHexes.map((h) => (
              <span
                key={h.h3_index}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-700 text-cyan-200 text-[10px] font-medium shrink-0 border border-slate-600"
              >
                <span>{h.kecamatan || h.h3_index.slice(0, 7)}</span>
                <button
                  onClick={() => onRemoveHex(h.h3_index)}
                  className="hover:text-white hover:bg-slate-600 rounded p-0.2"
                  title="Hapus hexagon ini"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
          </div>
          <button
            onClick={onClearAll}
            className="text-[10px] text-slate-400 hover:text-rose-300 underline shrink-0 ml-1"
          >
            Hapus Semua
          </button>
        </div>
      )}

      {/* 2. Unified 3-Tab Navigator */}
      <div className="flex items-center border-b border-slate-200 bg-slate-100 p-1 gap-1 shrink-0 text-xs font-bold">
        <button
          onClick={() => setActiveTab('places')}
          disabled={selectedHexes.length === 0}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all ${
            activeTab === 'places'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900 disabled:opacity-40'
          }`}
        >
          <MapPin className="w-3.5 h-3.5 text-rose-600" />
          <span>
            {activeRouteStops.length > 0 ? `Rute (${activeRouteStops.length})` : `Tempat (${places.length})`}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('chat')}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all ${
            activeTab === 'chat'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <Route className={`w-3.5 h-3.5 ${activeTab === 'chat' ? 'text-cyan-200' : 'text-blue-600'}`} />
          <span>Rute AI</span>
        </button>

        <button
          onClick={() => setActiveTab('metrics')}
          disabled={selectedHexes.length === 0}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1 transition-all ${
            activeTab === 'metrics'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900 disabled:opacity-40'
          }`}
        >
          <Building2 className="w-3.5 h-3.5 text-blue-600" />
          <span>Metrik Area</span>
        </button>
      </div>

      {/* 3. Tab Contents */}
      <div className="flex-1 overflow-y-auto">
        {/* ================= TAB 1: PLACES & ROUTE STOPS ================= */}
        {activeTab === 'places' && selectedHexes.length > 0 && (
          <div className="p-3.5 space-y-3">
            {routeError && (
              <div className="p-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px]">
                {routeError}
              </div>
            )}

            {/* Active Route Banner + Toggle Route vs All Prospects */}
            {activeRouteStops.length > 0 && routeInfo ? (
              <div className="p-2.5 bg-gradient-to-r from-blue-900 via-blue-950 to-indigo-950 text-white rounded-xl shadow-md border border-cyan-400/40 space-y-2 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-xs font-extrabold text-cyan-300">
                    <Route className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Garis Rute Aktif di Peta</span>
                  </span>
                  {onClearRoute && (
                    <button
                      onClick={onClearRoute}
                      className="text-[10px] text-cyan-200/80 hover:text-white underline"
                    >
                      Sembunyikan Garis
                    </button>
                  )}
                </div>
                <div className="text-[11px] text-slate-200 flex items-center justify-between">
                  <span>{activeRouteStops.length} Titik Stop Optimal</span>
                  <span className="font-mono text-cyan-300 font-bold">
                    {routeInfo.totalDistanceKm} km • ~{routeInfo.estimatedDurationMin} mnt
                  </span>
                </div>

                {/* Multi-Stop Export Actions: Google Maps + WhatsApp */}
                {(() => {
                  const { url: multiMapsUrl, includedCount } = buildGoogleMapsMultiStopUrl(
                    activeRouteStops,
                    userLocation
                  );
                  const areaText = uniqueKecamatans.join(', ') || 'Bali';
                  const handleCopyWa = async () => {
                    const summary = formatRouteWhatsAppSummary(activeRouteStops, routeInfo, areaText);
                    try {
                      await navigator.clipboard.writeText(summary);
                    } catch {
                      const ta = document.createElement('textarea');
                      ta.value = summary;
                      document.body.appendChild(ta);
                      ta.select();
                      document.execCommand('copy');
                      document.body.removeChild(ta);
                    }
                    setCopiedWa(true);
                    setTimeout(() => setCopiedWa(false), 2500);
                  };

                  return (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <a
                        href={multiMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold transition-colors shadow-xs"
                        title="Buka navigasi seluruh titik rute di aplikasi Google Maps"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>Google Maps ({includedCount} Stop)</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-80" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyWa()}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition-colors shadow-xs shrink-0"
                        title="Salin checklist rute lengkap untuk WhatsApp"
                      >
                        {copiedWa ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedWa ? 'Tersalin!' : 'Salin WA'}</span>
                      </button>
                    </div>
                  );
                })()}

                <div className="flex items-center gap-1 bg-slate-900/60 p-0.5 rounded-lg text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setListMode('route')}
                    className={`flex-1 py-1 rounded-md transition-colors ${
                      listMode === 'route' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Urutan Rute ({activeRouteStops.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setListMode('all')}
                    className={`flex-1 py-1 rounded-md transition-colors ${
                      listMode === 'all' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Semua Prospek ({places.length})
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGenerateCanvassingRoute}
                disabled={generatingRoute || places.length === 0}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
              >
                {generatingRoute ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-cyan-200" />
                    <span>Menghubungkan Garis Rute Jalan...</span>
                  </>
                ) : (
                  <>
                    <Route className="w-4 h-4 text-cyan-200" />
                    <span>
                      🗺️ Buatkan Garis Rute Canvassing ({routeTargetCount} Stop{userLocation ? ' dari GPS' : ''})
                    </span>
                  </>
                )}
              </button>
            )}

            {/* Search and Category Filter */}
            <div className="space-y-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Cari hotel, villa, kafe, kantor, sekolah..."
                  value={searchPlace}
                  onChange={(e) => setSearchPlace(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-cyan-500 focus:bg-white text-slate-800 transition-all"
                />
              </div>

              {/* Category Pills (All 5 categories covered!) */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[10px] font-semibold">
                <button
                  onClick={() => setCategoryFilter('ALL')}
                  className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
                    categoryFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Semua ({places.length})
                </button>
                <button
                  onClick={() => setCategoryFilter('hotel')}
                  className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
                    categoryFilter === 'hotel' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                  }`}
                >
                  Hotel/Villa ({places.filter((p) => p.category === 'hotel').length})
                </button>
                <button
                  onClick={() => setCategoryFilter('kuliner')}
                  className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
                    categoryFilter === 'kuliner' ? 'bg-orange-600 text-white' : 'bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200'
                  }`}
                >
                  Kafe ({places.filter((p) => p.category === 'kuliner').length})
                </button>
                <button
                  onClick={() => setCategoryFilter('kantor')}
                  className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
                    categoryFilter === 'kantor' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                  }`}
                >
                  Kantor ({places.filter((p) => p.category === 'kantor').length})
                </button>
                <button
                  onClick={() => setCategoryFilter('edu')}
                  className={`px-2 py-0.5 rounded-lg transition-colors shrink-0 ${
                    categoryFilter === 'edu' ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200'
                  }`}
                >
                  Sekolah/Kampus ({places.filter((p) => p.category === 'sekolah' || p.category === 'kampus').length})
                </button>
              </div>
            </div>

            {loadingPlaces && (
              <div className="p-6 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
                <Loader2 className="w-5 h-5 animate-spin text-cyan-600" />
                <span>Memuat data tempat dari {selectedHexes.length} hexagon...</span>
              </div>
            )}

            {!loadingPlaces && displayPlaces.length === 0 && (
              <div className="p-6 text-center text-slate-500 text-xs border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                <p className="font-semibold text-slate-700">Tidak ada tempat ditemukan</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {places.length > 0
                    ? 'Coba ubah kata kunci atau pilih tab "Semua" kategori.'
                    : 'Area ini didominasi perumahan tapak / lahan kosong.'}
                </p>
              </div>
            )}

            {!loadingPlaces && displayPlaces.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] text-slate-500 font-medium">
                  {showRouteStops
                    ? `Urutan Kunjungan Rute Canvassing (${displayPlaces.length} Stop Optimal):`
                    : `Menampilkan ${displayPlaces.length}${totalInArea > places.length ? ` dari ${totalInArea}` : ''} target prospek:`}
                </p>
                {displayPlaces.map((place, idx) => {
                  const details = getCategoryDetails(place.category);
                  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.lat},${place.lon}`)}`;
                  const orderedPlace = showRouteStops ? (place as OrderedStop) : null;
                  const stopNumber = orderedPlace?.stopNumber || idx + 1;
                  const timeWindow = orderedPlace?.timeWindow;
                  const legKm = orderedPlace?.legDistanceKm;
                  const legMin = orderedPlace?.legDurationMin;

                  return (
                    <div
                      key={place.id}
                      className="p-2.5 bg-white border border-slate-200/90 rounded-xl shadow-xs space-y-1.5 hover:border-cyan-400 transition-all"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="flex items-start gap-2">
                          {showRouteStops && (
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black text-white shrink-0 mt-0.5 ${
                                stopNumber === 1 ? 'bg-emerald-600' : 'bg-blue-600'
                              }`}
                            >
                              {stopNumber}
                            </span>
                          )}
                          <div className="space-y-0.5">
                            <h4 className="text-xs font-bold text-slate-900 leading-snug">{place.name}</h4>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-semibold border ${details.badge}`}>
                                {details.icon}
                                <span>{details.label}</span>
                              </span>
                              {place.operating_status === 'temporarily_closed' && (
                                <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                  Tutup sementara
                                </span>
                              )}
                              {timeWindow && (
                                <span className="text-[10px] text-slate-500 flex items-center gap-0.5 font-mono">
                                  <Clock className="w-2.5 h-2.5" />
                                  <span>{timeWindow}</span>
                                </span>
                              )}
                              {legKm !== undefined && legMin !== undefined && (
                                <span className="text-[10px] text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded flex items-center gap-0.5 font-mono">
                                  <Car className="w-2.5 h-2.5" />
                                  <span>+{legKm} km ({legMin}m)</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {(place.address || place.phone || getSafeHttpUrl(place.website)) && (
                        <div className="space-y-1 text-[10px] text-slate-600">
                          {place.address && (
                            <p className="text-slate-500 leading-snug truncate" title={place.address}>
                              📍 {place.address}
                            </p>
                          )}
                          {(place.phone || getSafeHttpUrl(place.website)) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(() => {
                                const telHref = sanitizeTelHref(place.phone);
                                if (!place.phone) return null;
                                return telHref ? (
                                  <a
                                    href={telHref}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold transition-colors"
                                  >
                                    <Phone className="w-2.5 h-2.5" />
                                    <span>{place.phone}</span>
                                  </a>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-slate-600">
                                    <Phone className="w-2.5 h-2.5" />
                                    <span>{place.phone}</span>
                                  </span>
                                );
                              })()}
                              {(() => {
                                const safeWeb = getSafeHttpUrl(place.website);
                                if (!safeWeb) return null;
                                return (
                                  <a
                                    href={safeWeb}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-semibold transition-colors"
                                  >
                                    <Globe className="w-2.5 h-2.5" />
                                    <span>Situs Web</span>
                                    <ExternalLink className="w-2 h-2 opacity-70" />
                                  </a>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="p-1 bg-slate-50 rounded-lg border border-slate-100 text-[10px] text-slate-600">
                        <span className="font-bold text-slate-700">💡 Kebutuhan:</span> {details.need}
                      </div>

                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof window !== 'undefined') {
                              (window as unknown as {
                                __highlightPlace?: (
                                  lat: number,
                                  lon: number,
                                  name: string,
                                  cat: string,
                                  meta?: Partial<PlaceItem>
                                ) => void;
                              }).__highlightPlace?.(place.lat, place.lon, place.name, place.category, {
                                phone: place.phone,
                                website: place.website,
                                address: place.address,
                                operating_status: place.operating_status,
                                confidence: place.confidence,
                              });
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition-colors"
                          title="Sorot titik ini di peta"
                        >
                          <MapPin className="w-3 h-3 text-cyan-600" />
                          <span>Sorot Peta</span>
                        </button>

                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-[10px] font-bold transition-colors"
                        >
                          <Navigation className="w-3 h-3 text-blue-600" />
                          <span>Rute Google Maps</span>
                          <ExternalLink className="w-2.5 h-2.5 opacity-60 ml-0.5" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: BOT ICONNET (CANVASSING ROUTE PLANNER) ================= */}
        {activeTab === 'chat' && (
          <div className="flex flex-col h-full min-h-[440px]">
            <div className="px-3 py-2 bg-gradient-to-r from-blue-50 to-cyan-50 border-b border-cyan-100 flex items-center justify-between text-[11px] text-slate-800 shrink-0">
              <div className="flex items-center gap-1.5 truncate">
                <Route className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="truncate">
                  {selectedHexes.length > 0 ? (
                    <>
                      Area: <strong className="text-blue-900">{selectedHexes.length} Hexagon ({uniqueKecamatans.join(', ') || 'Bali'})</strong>
                    </>
                  ) : (
                    'Pilih hexagon di peta untuk perencanaan rute canvassing'
                  )}
                </span>
              </div>
              <button
                onClick={() =>
                  setMessages([
                    {
                      role: 'assistant',
                      content: 'Riwayat percakapan telah dibersihkan. Silakan klik "Buatkan Garis Rute Canvassing" untuk memulai rute baru!',
                    },
                  ])
                }
                title="Hapus riwayat chat"
                className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {selectedHexes.length > 0 && (
              <div className="p-2.5 bg-white border-b border-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={handleGenerateCanvassingRoute}
                  disabled={generatingRoute || chatLoading || places.length === 0}
                  className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all"
                >
                  <Route className="w-3.5 h-3.5 text-cyan-300" />
                  <span>
                    {generatingRoute
                      ? 'Sedang Menggambar Garis Rute...'
                      : `Gambar Garis Rute Canvassing (${routeTargetCount} Stop)`}
                  </span>
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs bg-slate-50/60 max-h-[380px] sm:max-h-[460px]">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role === 'assistant' && (
                    <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-blue-700 to-cyan-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                      <Route className="w-3.5 h-3.5 text-white" />
                    </div>
                  )}

                  <div
                    className={`max-w-[88%] rounded-2xl px-3 py-2 shadow-xs ${
                      m.role === 'user'
                        ? 'bg-slate-900 text-white rounded-br-none text-[11px] leading-relaxed whitespace-pre-wrap'
                        : 'bg-white text-slate-800 border border-slate-200/80 rounded-bl-none text-[11px] shadow-xs'
                    }`}
                  >
                    {m.role === 'user' ? (
                      m.content
                    ) : (
                      <div className="prose prose-xs max-w-none prose-slate">
                        <ReactMarkdown
                          components={{
                            p: ({ children }) => <p className="mb-1.5 last:mb-0 leading-relaxed text-slate-700">{children}</p>,
                            strong: ({ children }) => <strong className="font-bold text-slate-900">{children}</strong>,
                            ul: ({ children }) => <ul className="my-1.5 ml-3.5 space-y-1 list-disc text-slate-700">{children}</ul>,
                            ol: ({ children }) => <ol className="my-1.5 ml-3.5 space-y-1 list-decimal font-semibold text-slate-800">{children}</ol>,
                            li: ({ children }) => <li className="leading-relaxed pl-0.5 text-slate-700 font-normal">{children}</li>,
                            h2: ({ children }) => <h2 className="text-xs font-extrabold text-slate-900 mt-2 mb-1">{children}</h2>,
                            h3: ({ children }) => <h3 className="text-[11px] font-bold text-blue-900 mt-1.5 mb-0.5">{children}</h3>,
                            blockquote: ({ children }) => (
                              <blockquote className="border-l-2 border-blue-500 pl-2 my-1.5 italic text-slate-600 bg-blue-50/50 py-0.5 rounded-r text-[10px]">
                                {children}
                              </blockquote>
                            ),
                          }}
                        >
                          {m.content}
                        </ReactMarkdown>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {chatLoading && (
                <div className="flex gap-2 justify-start">
                  <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-blue-700 to-cyan-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Route className="w-3.5 h-3.5 text-white" />
                  </div>
                  <div className="bg-white border border-slate-200/80 rounded-2xl rounded-bl-none px-3 py-2 flex items-center gap-2 text-slate-500 shadow-xs">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    <span className="text-[10px] font-medium text-slate-600">Bot ICONNET sedang menyusun analisis rute...</span>
                  </div>
                </div>
              )}
              <div ref={chatMessagesEndRef} />
            </div>

            <div className="p-1.5 border-t border-slate-200/70 bg-white shrink-0 overflow-x-auto">
              <div className="flex items-center gap-1 whitespace-nowrap pb-0.5">
                {quickPrompts.map((qp, qIdx) => (
                  <button
                    key={qIdx}
                    onClick={() => void handleSendChat(qp.prompt)}
                    disabled={chatLoading || selectedHexes.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-800 border border-slate-200 text-[10px] font-semibold text-slate-700 transition-all shrink-0 active:scale-95 disabled:opacity-40"
                  >
                    <span>{qp.label}</span>
                    <ArrowUpRight className="w-2.5 h-2.5 text-blue-600" />
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendChat();
              }}
              className="p-2 bg-white border-t border-slate-200 flex items-center gap-1.5 shrink-0"
            >
              <input
                type="text"
                placeholder={
                  selectedHexes.length > 0
                    ? `Tanya seputar rute canvassing di ${selectedHexes.length} hexagon ini...`
                    : 'Pilih hexagon di peta terlebih dahulu...'
                }
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={chatLoading}
                className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-blue-500 focus:bg-white text-slate-800 transition-all placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="p-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white shadow-xs transition-all shrink-0"
                aria-label="Kirim"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}

        {/* ================= TAB 3: AGGREGATE METRICS (ALL 6 LAYERS) ================= */}
        {activeTab === 'metrics' && selectedHexes.length > 0 && (
          <div className="p-3.5 space-y-3">
            <div className="p-3 rounded-xl bg-gradient-to-br from-slate-900 via-blue-950 to-slate-800 text-white shadow-inner flex items-center justify-between border border-cyan-500/20">
              <div>
                <p className="text-[11px] font-medium text-slate-300">Rerata Skor Peluang Canvassing</p>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-3xl font-black text-white">{avgScore}</span>
                  <span className="text-xs text-slate-400 font-bold">/ 100</span>
                </div>
              </div>
              <div className="text-right flex flex-col items-end gap-1">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-cyan-300 border border-cyan-400/30">
                  {selectedHexes.length} Hexagon Digabung
                </span>
                <span className="text-[10px] text-slate-400 font-mono">Estimasi Potensi</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateCanvassingRoute}
              disabled={generatingRoute || places.length === 0}
              className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all"
            >
              <Route className="w-3.5 h-3.5 text-cyan-200" />
              <span>Gambar Garis Rute Canvassing di Peta</span>
            </button>

            {/* 6 Summary Cards matching all 6 weighted layers */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                <span className="flex items-center gap-1 text-[11px] text-slate-600 font-semibold">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" /> Total Bangunan
                </span>
                <p className="text-base font-black text-slate-900">{totalBuildings.toLocaleString('id-ID')} unit</p>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                <span className="flex items-center gap-1 text-[11px] text-slate-600 font-semibold">
                  <Users className="w-3.5 h-3.5 text-emerald-600" /> Total Penduduk
                </span>
                <p className="text-base font-black text-slate-900">{totalPopulation.toLocaleString('id-ID')} jiwa</p>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                <span className="flex items-center gap-1 text-[11px] text-slate-600 font-semibold">
                  <Flame className="w-3.5 h-3.5 text-orange-600" /> Fasilitas Bisnis (POI)
                </span>
                <p className="text-base font-black text-slate-900">{totalTriggers.toLocaleString('id-ID')} POI</p>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                <span className="flex items-center gap-1 text-[11px] text-slate-600 font-semibold">
                  <Zap className="w-3.5 h-3.5 text-cyan-600 fill-cyan-600" /> Tiang Listrik PLN
                </span>
                <p className="text-base font-black text-slate-900">{totalPln.toLocaleString('id-ID')} aset</p>
              </div>

              {OOKLA_ENABLED && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5">
                  <span className="flex items-center gap-1 text-[11px] text-slate-600 font-semibold">
                    <Wifi className="w-3.5 h-3.5 text-purple-600" /> Speed Eksisting
                  </span>
                  <p className="text-base font-black text-slate-900">
                    {avgSpeedMbps !== null ? `${avgSpeedMbps} Mbps` : 'Minim Data'}
                  </p>
                </div>
              )}

              <div className={`p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5 ${!OOKLA_ENABLED ? 'col-span-2' : ''}`}>
                <span className="flex items-center gap-1 text-[11px] text-slate-600 font-semibold">
                  <Coins className="w-3.5 h-3.5 text-amber-600" /> Daya Beli BPS
                </span>
                <p className="text-base font-black text-slate-900">
                  {avgBpsJuta ? `Rp ${avgBpsJuta} jt/bln` : '—'}
                </p>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-0.5 col-span-2 flex items-center justify-between">
                <div>
                  <span className="flex items-center gap-1 text-[11px] text-slate-600 font-semibold">
                    <Radio className="w-3.5 h-3.5 text-indigo-600" /> Menara BTS / Seluler
                  </span>
                  <p className="text-[10px] text-slate-400">Kompetitor sinyal mobile di area terpilih</p>
                </div>
                <p className="text-base font-black text-slate-900">
                  {totalCellTowers.toLocaleString('id-ID')} menara
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                Hexagon dalam Zona Canvassing ({selectedHexes.length})
              </p>
              <div className="space-y-1">
                {selectedHexes.map((h, idx) => (
                  <div
                    key={h.h3_index}
                    className="p-2 bg-slate-50 rounded-lg border border-slate-100 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-800">
                        {idx + 1}. Kec. {h.kecamatan || 'Bali'} {h.desa ? `(${h.desa})` : ''}
                      </span>
                      <p className="text-[10px] text-slate-400 font-mono">
                        ID: {h.h3_index.slice(0, 10)}... • Update: {formatLastUpdateWita(h.updated_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-blue-700 bg-blue-100/70 px-1.5 py-0.5 rounded text-[10px]">
                        Skor {h.score ?? '—'}
                      </span>
                      <button
                        onClick={() => onRemoveHex(h.h3_index)}
                        className="text-slate-400 hover:text-rose-600 p-0.5 rounded"
                        title="Hapus dari zona"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
