'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { HexProperties } from '@/lib/types';
import { PlaceItem, OrderedStop, RouteResponse } from '@/lib/routing';
import type { VisitStatus } from '@/lib/visitAuth';
import { formatLastUpdateWita, INITIAL_BOT_MESSAGE } from './hex-detail/utils';
import type { ChatMessage, VisitRecord, VisitAuthState } from './hex-detail/types';
import HexPlacesTab from './hex-detail/HexPlacesTab';
import HexChatTab from './hex-detail/HexChatTab';
import HexMetricsTab from './hex-detail/HexMetricsTab';
import { X, Building2, MapPin, Clock, Route } from 'lucide-react';

export type { PlaceItem };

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

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Places & Visits states
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  const [totalInArea, setTotalInArea] = useState<number>(0);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [searchPlace, setSearchPlace] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [visits, setVisits] = useState<Record<string, VisitRecord>>({});
  const [visitAuth, setVisitAuth] = useState<VisitAuthState>({
    configured: false,
    authenticated: false,
    repLabel: '',
  });

  // AI Chat states + graceful fallback indicators (D4)
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_BOT_MESSAGE]);
  const [botConfigured, setBotConfigured] = useState<boolean | null>(null);
  const [botDegraded, setBotDegraded] = useState(false);
  const messagesRef = useRef<ChatMessage[]>(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const chatMessagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'chat') {
      chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeTab]);

  // Check Bot AI & PIN auth status cleanly when panel opens
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetch('/api/chat')
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((d: { configured?: boolean }) => {
        if (active) setBotConfigured(Boolean(d.configured));
      })
      .catch(() => {
        if (active) setBotConfigured(false);
      });

    fetch('/api/auth/pin')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { configured?: boolean; authenticated?: boolean; repLabel?: string } | null) => {
        if (active && d) {
          setVisitAuth({
            configured: Boolean(d.configured),
            authenticated: Boolean(d.authenticated),
            repLabel: d.repLabel || '',
          });
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [isOpen]);

  const selectedH3Key = useMemo(
    () => selectedHexes.map((h) => h.h3_index).join(','),
    [selectedHexes]
  );

  // Fetch places and visits for selected hexagons
  useEffect(() => {
    if (!selectedH3Key) {
      setPlaces([]);
      setTotalInArea(0);
      setVisits({});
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

    fetch(`/api/visits?h3=${encodeURIComponent(selectedH3Key)}`)
      .then((res) => (res.ok ? res.json() : { visits: {} }))
      .then((data: { visits?: Record<string, VisitRecord> }) => {
        if (isMounted) {
          setVisits(data.visits || {});
        }
      })
      .catch(() => undefined);

    return () => {
      isMounted = false;
    };
  }, [selectedH3Key]);

  const handlePinLogin = async (pin: string, repLabel: string): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin, repLabel }),
      });
      const json = (await res.json()) as { error?: string; repLabel?: string };
      if (!res.ok) {
        return json.error || 'Gagal verifikasi PIN';
      }
      setVisitAuth((prev) => ({ ...prev, authenticated: true, repLabel: json.repLabel || repLabel }));
      return null;
    } catch {
      return 'Gagal terhubung ke server PIN.';
    }
  };

  const handlePinLogout = async () => {
    await fetch('/api/auth/pin', { method: 'DELETE' }).catch(() => undefined);
    setVisitAuth((prev) => ({ ...prev, authenticated: false, repLabel: '' }));
  };

  const handleSaveVisit = async (
    place: PlaceItem,
    status: VisitStatus,
    note: string = ''
  ): Promise<string | null> => {
    if (!place.h3_index) return 'Hexagon tempat tidak diketahui';
    try {
      const res = await fetch('/api/visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poi_id: place.id,
          h3_index: place.h3_index,
          status,
          note,
          rep_label: visitAuth.repLabel,
        }),
      });
      const json = (await res.json()) as { error?: string; visit?: VisitRecord };
      if (!res.ok) {
        if (res.status === 401) {
          setVisitAuth((prev) => ({ ...prev, authenticated: false }));
        }
        return json.error || 'Gagal menyimpan status kunjungan';
      }
      if (json.visit) {
        const saved = json.visit;
        setVisits((prev) => ({ ...prev, [saved.poi_id]: saved }));
      }
      return null;
    } catch {
      return 'Kendala jaringan saat menyimpan kunjungan.';
    }
  };

  const handleSendChat = useCallback(
    async (
      textToSend?: string,
      overrideStops?: OrderedStop[],
      overrideInfo?: { totalDistanceKm: number; estimatedDurationMin: number } | null
    ) => {
      const text = (textToSend || chatInput).trim();
      if (!text || chatLoading) return;

      const userMsg: MessageWithRole = { role: 'user', content: text };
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
          setBotDegraded(true);
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: '⏳ Terlalu banyak permintaan ke Bot AI. Peta dan rute GPS tetap aktif; tunggu sebentar sebelum bertanya lagi.',
            },
          ]);
          return;
        }
        if (res.status === 502 || res.status === 503) {
          setBotDegraded(true);
          if (res.status === 503) setBotConfigured(false);
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: '⚠️ Layanan Bot AI sedang sibuk atau belum aktif. Seluruh garis rute GPS 2-Opt, ekspor Google Maps, dan WhatsApp tetap berfungsi penuh.',
            },
          ]);
          return;
        }
        if (!res.ok) {
          throw new Error(data.error || 'Gagal memproses pesan');
        }

        setBotDegraded(false);
        setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
      } catch (err) {
        setBotDegraded(true);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `⚠️ Bot AI gagal merespons (${err instanceof Error ? err.message : 'Error koneksi'}). Rute peta dan navigasi tetap dapat digunakan.`,
          },
        ]);
      } finally {
        setChatLoading(false);
      }
    },
    [chatInput, chatLoading, selectedHexes, places, activeRouteStops, routeInfo]
  );

  const filteredBasePlaces = useMemo(() => {
    return places.filter((p) => {
      const matchCat =
        categoryFilter === 'ALL'
          ? true
          : categoryFilter === 'edu'
          ? p.category === 'sekolah' || p.category === 'kampus'
          : p.category === categoryFilter;
      const matchSearch = p.name.toLowerCase().includes(searchPlace.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [places, categoryFilter, searchPlace]);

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

      if (botConfigured !== false) {
        const kecList = Array.from(new Set(selectedHexes.map((h) => h.kecamatan).filter(Boolean))).join(', ');
        const prompt = `Garis rute canvassing untuk ${data.orderedStops.length} stop di area ${kecList || 'Bali'} telah digambar di peta (Total ${data.totalDistanceKm} km, ~${data.estimatedDurationMin} menit berkendara). Berikan ringkasan strategi lapangan singkat untuk Stop 1 s/d Stop ${data.orderedStops.length}!`;
        void handleSendChat(prompt, data.orderedStops, info);
      }
    } catch (err) {
      console.error('Error generating route:', err);
      setRouteError(err instanceof Error ? err.message : 'Gagal membuat garis rute');
    } finally {
      setGeneratingRoute(false);
    }
  };

  useEffect(() => {
    if (externalPrompt) {
      setActiveTab('chat');
      void handleSendChat(externalPrompt);
      onClearExternalPrompt?.();
    }
  }, [externalPrompt, handleSendChat, onClearExternalPrompt]);

  if (!isOpen) return null;

  const totalBuildings = selectedHexes.reduce((acc, h) => acc + h.building_count, 0);
  const totalPopulation = Math.round(selectedHexes.reduce((acc, h) => acc + h.population, 0));
  const totalTriggers = selectedHexes.reduce((acc, h) => acc + h.trigger_count, 0);
  const totalPln = selectedHexes.reduce((acc, h) => acc + (h.pln_infra_count || 0), 0);
  const totalCellTowers = selectedHexes.reduce((acc, h) => acc + (h.cell_tower_count || 0), 0);
  const avgScore =
    selectedHexes.length > 0
      ? Math.round((selectedHexes.reduce((acc, h) => acc + (h.score || 0), 0) / selectedHexes.length) * 10) / 10
      : 0;

  const ooklaSpeeds = selectedHexes
    .filter((h) => !h.ookla_missing && h.ookla_avg_down_kbps)
    .map((h) => (h.ookla_avg_down_kbps as number) / 1000);
  const avgSpeedMbps =
    ooklaSpeeds.length > 0
      ? Math.round((ooklaSpeeds.reduce((a, b) => a + b, 0) / ooklaSpeeds.length) * 10) / 10
      : null;

  const bpsValues = selectedHexes
    .map((h) => h.bps_spending)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const avgBpsJuta =
    bpsValues.length > 0
      ? (bpsValues.reduce((a, b) => a + b, 0) / bpsValues.length / 1_000_000).toFixed(2)
      : null;

  const uniqueKecamatans = Array.from(
    new Set(selectedHexes.map((h) => h.kecamatan).filter((v): v is string => Boolean(v)))
  );

  const latestHexUpdateIso = selectedHexes.reduce<string | undefined>((latest, h) => {
    if (!h.updated_at) return latest;
    if (!latest) return h.updated_at;
    return new Date(h.updated_at).getTime() > new Date(latest).getTime() ? h.updated_at : latest;
  }, undefined);

  const filteredRouteStops = activeRouteStops.filter((p) => {
    const matchCat =
      categoryFilter === 'ALL'
        ? true
        : categoryFilter === 'edu'
        ? p.category === 'sekolah' || p.category === 'kampus'
        : p.category === categoryFilter;
    const matchSearch = p.name.toLowerCase().includes(searchPlace.toLowerCase());
    return matchCat && matchSearch;
  });

  const displayPlaces =
    activeRouteStops.length > 0 && listMode === 'route' ? filteredRouteStops : filteredBasePlaces;

  const quickPrompts = [
    {
      label: '🗺️ Buat Rute Canvassing Hari Ini',
      prompt: `Rancang rute canvassing harian yang paling efektif untuk ${selectedHexes.length} hexagon terpilih (${uniqueKecamatans.join(', ')}). Kelompokkan urutan Stop dari pagi hingga sore tanpa zigzag.`,
    },
    {
      label: '⏱️ Urutan Kunjungan Pagi - Sore',
      prompt: 'Bagikan jadwal kunjungan canvassing untuk prospek yang terpilih: pagi (kantor/sekolah), siang (kafe/kuliner), sore (villa/residensial).',
    },
    {
      label: '⚡ Indikator Aset PLN',
      prompt: `Berdasarkan ${totalPln} aset PLN yang terdeteksi di area ini, bagaimana strategi memprioritaskan kluster canvassing yang siap layanan?`,
    },
    {
      label: '🎯 Prioritas Prospek Cepat Closing',
      prompt: 'Dari daftar tempat usaha di area ini, pilihkan 5-7 tempat yang memiliki potensi closing tercepat untuk langganan internet ICONNET minggu ini.',
    },
  ];

  const routeTargetCount =
    filteredBasePlaces.length > 0 ? Math.min(15, filteredBasePlaces.length) : Math.min(15, places.length);

  return (
    <div className="fixed bottom-0 left-0 right-0 sm:bottom-auto sm:left-auto sm:top-4 sm:right-4 z-30 w-full sm:w-[440px] max-w-full sm:max-w-[calc(100vw-2rem)] bg-white/95 backdrop-blur-xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col max-h-[85vh] sm:max-h-[calc(100vh-4.5rem)] animate-in fade-in slide-in-from-right-4 duration-200">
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
              <p className="text-[10px] text-cyan-300/90 flex items-center gap-1 mt-0.5 truncate">
                <Clock className="w-2.5 h-2.5 shrink-0" />
                <span>Update Data: {formatLastUpdateWita(latestHexUpdateIso)}</span>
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

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'places' && selectedHexes.length > 0 && (
          <HexPlacesTab
            places={places}
            filteredBasePlaces={filteredBasePlaces}
            displayPlaces={displayPlaces}
            totalInArea={totalInArea}
            loadingPlaces={loadingPlaces}
            searchPlace={searchPlace}
            onChangeSearchPlace={setSearchPlace}
            categoryFilter={categoryFilter}
            onChangeCategoryFilter={setCategoryFilter}
            routeError={routeError}
            activeRouteStops={activeRouteStops}
            routeInfo={routeInfo}
            listMode={listMode}
            onChangeListMode={setListMode}
            generatingRoute={generatingRoute}
            onGenerateRoute={() => void handleGenerateCanvassingRoute()}
            onClearRoute={onClearRoute}
            routeTargetCount={routeTargetCount}
            userLocation={userLocation}
            uniqueKecamatans={uniqueKecamatans}
            sitacWarningCount={selectedHexes.filter((h) => h.iconnet_status === 'sitac_issue').length}
            visits={visits}
            visitAuth={visitAuth}
            onPinLogin={handlePinLogin}
            onPinLogout={handlePinLogout}
            onSaveVisit={handleSaveVisit}
          />
        )}

        {activeTab === 'chat' && (
          <HexChatTab
            selectedHexes={selectedHexes}
            uniqueKecamatans={uniqueKecamatans}
            messages={messages}
            chatInput={chatInput}
            onChangeChatInput={setChatInput}
            chatLoading={chatLoading}
            botConfigured={botConfigured}
            botDegraded={botDegraded}
            onClearChat={() =>
              setMessages([
                {
                  role: 'assistant',
                  content:
                    'Riwayat percakapan telah dibersihkan. Silakan klik "Buatkan Garis Rute Canvassing" untuk memulai rute baru!',
                },
              ])
            }
            onSendChat={(text) => void handleSendChat(text)}
            generatingRoute={generatingRoute}
            placesCount={places.length}
            routeTargetCount={routeTargetCount}
            onGenerateRoute={() => void handleGenerateCanvassingRoute()}
            quickPrompts={quickPrompts}
            chatMessagesEndRef={chatMessagesEndRef}
          />
        )}

        {activeTab === 'metrics' && selectedHexes.length > 0 && (
          <HexMetricsTab
            selectedHexes={selectedHexes}
            onRemoveHex={onRemoveHex}
            avgScore={avgScore}
            totalBuildings={totalBuildings}
            totalPopulation={totalPopulation}
            totalTriggers={totalTriggers}
            totalPln={totalPln}
            totalCellTowers={totalCellTowers}
            avgSpeedMbps={avgSpeedMbps}
            avgBpsJuta={avgBpsJuta}
            generatingRoute={generatingRoute}
            placesCount={places.length}
            onGenerateRoute={() => void handleGenerateCanvassingRoute()}
          />
        )}
      </div>
    </div>
  );
}

type MessageWithRole = ChatMessage;
