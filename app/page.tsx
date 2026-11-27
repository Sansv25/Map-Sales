'use client';

import { useEffect, useState, useMemo, useDeferredValue } from 'react';
import dynamic from 'next/dynamic';
import Header from '@/components/Header';
import HexDetail from '@/components/HexDetail';
import Legend from '@/components/Legend';
import FooterAttribution from '@/components/FooterAttribution';
import WeightPanel from '@/components/WeightPanel';
import RankingTable from '@/components/RankingTable';
import CoverageMapModal from '@/components/CoverageMapModal';
import { CoverageFilter, HexFeatureCollection, HexProperties, ScoringWeights } from '@/lib/types';
import {
  DEFAULT_SCORING_WEIGHTS,
  calculateHexScore,
  calculateAreaRankings,
  computeScoreThresholds,
  quantile,
  AreaRankingItem,
  RankingSortMode,
} from '@/lib/scoring';
import { CompactHexPayload, compactToFeatureCollection } from '@/lib/hexData';
import { OrderedStop, PlaceItem } from '@/lib/routing';
import { Loader2, AlertTriangle, RefreshCw, Sliders, Trophy, Map as MapIcon, Eye, Route, LocateFixed, Wifi } from 'lucide-react';

function parseDataSourceHeader(headerVal: string | null): 'db' | 'static' | null {
  return headerVal === 'db' || headerVal === 'static' ? headerVal : null;
}

function decodeHexPayload(raw: unknown): { geojson: HexFeatureCollection; updatedAt: string | null } {
  if (
    raw &&
    typeof raw === 'object' &&
    'v' in raw &&
    ((raw as CompactHexPayload).v === 1 || (raw as CompactHexPayload).v === 2)
  ) {
    const compact = raw as CompactHexPayload;
    return {
      geojson: compactToFeatureCollection(compact),
      updatedAt: compact.updated_at ?? null,
    };
  }
  const fc = raw as HexFeatureCollection;
  const firstUpdatedAt = fc?.features?.[0]?.properties?.updated_at ?? null;
  return {
    geojson: fc,
    updatedAt: typeof firstUpdatedAt === 'string' ? firstUpdatedAt : null,
  };
}

const Map = dynamic(() => import('@/components/Map'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-100">
      <div className="flex items-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-orange-600" />
        Memuat mesin peta spasial...
      </div>
    </div>
  ),
});

export default function Home() {
  const [data, setData] = useState<HexFeatureCollection | null>(null);
  const [dataSource, setDataSource] = useState<'db' | 'static' | null>(null);
  const [dataUpdatedAt, setDataUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>('ALL');
  const [coverageFilter, setCoverageFilter] = useState<CoverageFilter>('ALL');
  const [showCoverageOverlay, setShowCoverageOverlay] = useState<boolean>(true);
  const [rankingSortBy, setRankingSortBy] = useState<RankingSortMode>('hot');
  const [weights, setWeights] = useState<ScoringWeights>(DEFAULT_SCORING_WEIGHTS);
  
  // Drawer & View visibility states
  const [isWeightPanelOpen, setIsWeightPanelOpen] = useState(false);
  const [isRankingTableOpen, setIsRankingTableOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isCoverageMapOpen, setIsCoverageMapOpen] = useState(false);
  const [mapStyle, setMapStyle] = useState<'liberty' | 'positron'>('liberty');
  const [heatmapOpacity, setHeatmapOpacity] = useState<number>(0.65);
  const [flyToCoords, setFlyToCoords] = useState<[number, number] | null>(null);
  const [flyToZoom, setFlyToZoom] = useState<number>(12.5);
  const [botExternalPrompt, setBotExternalPrompt] = useState<string | null>(null);

  // GPS Canvassing Route & Radar states
  const [routeGeoJson, setRouteGeoJson] = useState<GeoJSON.Feature<GeoJSON.LineString> | null>(null);
  const [routeStops, setRouteStops] = useState<OrderedStop[]>([]);
  const [routeInfo, setRouteInfo] = useState<{ totalDistanceKm: number; estimatedDurationMin: number } | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lon: number }>({ lat: -8.65, lon: 115.2167 });
  const [radarLoading, setRadarLoading] = useState(false);

  const handleClearRoute = () => {
    setRouteGeoJson(null);
    setRouteStops([]);
    setRouteInfo(null);
  };

  // Toggle selection of a hexagon by H3 ID (up to 5 max) and invalidate stale route lines
  const handleToggleSelectHex = (h3Index: string) => {
    const exists = selectedIds.includes(h3Index);
    if (!exists && selectedIds.length >= 5) {
      alert('Maksimal 5 hexagon dapat dipilih bersamaan untuk membuat zona canvassing.');
      return;
    }
    setSelectedIds((prev) =>
      exists ? prev.filter((id) => id !== h3Index) : [...prev, h3Index]
    );
    handleClearRoute();
    setIsChatOpen(false);
  };

  const handleRemoveHex = (h3Index: string) => {
    setSelectedIds((prev) => prev.filter((id) => id !== h3Index));
    handleClearRoute();
  };

  const handleClearAllHexes = () => {
    setSelectedIds([]);
    handleClearRoute();
  };

  // Fetch compact H3 payload from /api/hexes and reconstruct polygons on client
  useEffect(() => {
    let isMounted = true;

    async function fetchHexesWithCacheRecovery(): Promise<{
      geojson: HexFeatureCollection;
      source: 'db' | 'static' | null;
      updatedAt: string | null;
    }> {
      const res = await fetch('/api/hexes');
      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}: Gagal memuat data hexagon`);
      }
      try {
        const raw = await res.json();
        const { geojson, updatedAt } = decodeHexPayload(raw);
        return {
          geojson,
          source: parseDataSourceHeader(res.headers.get('x-data-source')),
          updatedAt,
        };
      } catch {
        // Recover automatically if browser HTTP cache held an older corrupted payload
        const freshRes = await fetch('/api/hexes', { cache: 'reload' });
        if (!freshRes.ok) {
          throw new Error(`HTTP error ${freshRes.status}: Gagal memuat data hexagon`);
        }
        const raw = await freshRes.json();
        const { geojson, updatedAt } = decodeHexPayload(raw);
        return {
          geojson,
          source: parseDataSourceHeader(freshRes.headers.get('x-data-source')),
          updatedAt,
        };
      }
    }

    async function loadHexes() {
      try {
        const { geojson, source, updatedAt } = await fetchHexesWithCacheRecovery();
        if (isMounted) {
          setData(geojson);
          setDataSource(source);
          setDataUpdatedAt(updatedAt);
          setLoading(false);
        }
      } catch (err) {
        if (isMounted) {
          console.error('Fetch error:', err);
          setError(err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.');
          setLoading(false);
        }
      }
    }

    loadHexes();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    fetch('/api/hexes', { cache: 'reload' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP error ${res.status}`);
        const raw = await res.json();
        const { geojson, updatedAt } = decodeHexPayload(raw);
        return {
          geojson,
          source: parseDataSourceHeader(res.headers.get('x-data-source')),
          updatedAt,
        };
      })
      .then(({ geojson, source, updatedAt }) => {
        setData(geojson);
        setDataSource(source);
        setDataUpdatedAt(updatedAt);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.');
        setLoading(false);
      });
  };

  // Extract unique Kabupaten list for filter dropdown
  const kabupatenList = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    for (const f of data.features) {
      if (f.properties.kabupaten) {
        set.add(f.properties.kabupaten);
      }
    }
    return Array.from(set).sort();
  }, [data]);

  const deferredWeights = useDeferredValue(weights);

  // Recalculate scores with deferred weights so slider stays smooth while GPU shaders update immediately
  const computedData = useMemo(() => {
    if (!data) return null;
    const features = data.features.map((f) => ({
      ...f,
      properties: {
        ...f.properties,
        score: calculateHexScore(f.properties, deferredWeights),
      },
    }));
    return {
      type: 'FeatureCollection' as const,
      features,
    };
  }, [data, deferredWeights]);

  // Index computed features by H3 ID so selectedHexes always reflects the active slider weights
  const featureById = useMemo(() => {
    const map = new globalThis.Map<string, HexProperties>();
    if (!computedData) return map;
    for (const f of computedData.features) {
      map.set(f.properties.h3_index, f.properties);
    }
    return map;
  }, [computedData]);

  const selectedHexes = useMemo(
    () => selectedIds.map((id) => featureById.get(id)).filter((p): p is HexProperties => Boolean(p)),
    [selectedIds, featureById]
  );

  // Quantile thresholds & p90 hotspot cutoff computed dynamically across active hexagons
  const { scoreThresholds, hotThreshold } = useMemo(() => {
    if (!computedData) return { scoreThresholds: undefined, hotThreshold: undefined };
    const activeScores = computedData.features
      .filter((f) => !f.properties.excluded)
      .map((f) => f.properties.score ?? 0)
      .sort((a, b) => a - b);
    return {
      scoreThresholds: computeScoreThresholds(activeScores),
      hotThreshold: quantile(activeScores, 0.9),
    };
  }, [computedData]);

  // Count non-excluded hexagons per internal ICONNET coverage status (scoped by selected Kabupaten)
  const coverageCounts = useMemo(() => {
    const counts = { all: 0, rfs: 0, uncovered: 0, sitac: 0 };
    if (!computedData) return counts;
    for (const f of computedData.features) {
      if (selectedKabupaten !== 'ALL' && f.properties.kabupaten !== selectedKabupaten) continue;
      const st = f.properties.iconnet_status ?? 'uncovered';
      if (st === 'sitac_issue') {
        counts.sitac += 1;
      }
      if (f.properties.excluded) continue;
      counts.all += 1;
      if (st === 'rfs') counts.rfs += 1;
      else if (st !== 'sitac_issue') counts.uncovered += 1;
    }
    return counts;
  }, [computedData, selectedKabupaten]);

  // Group all SITAC-issue hexagons by Kecamatan so users can jump straight to problem zones
  const sitacClusters = useMemo(() => {
    if (!computedData) return [];
    interface ClusterAcc {
      kecamatan: string;
      kabupaten: string;
      count: number;
      lngSum: number;
      latSum: number;
    }
    const groups: Record<string, ClusterAcc> = {};
    for (const f of computedData.features) {
      if (f.properties.iconnet_status !== 'sitac_issue') continue;
      if (selectedKabupaten !== 'ALL' && f.properties.kabupaten !== selectedKabupaten) continue;
      const kec = f.properties.kecamatan || 'Lainnya';
      const kab = f.properties.kabupaten || 'Bali';
      const key = `${kab}___${kec}`;
      if (!groups[key]) {
        groups[key] = { kecamatan: kec, kabupaten: kab, count: 0, lngSum: 0, latSum: 0 };
      }
      const ring = f.geometry?.coordinates?.[0];
      if (ring && ring.length > 0) {
        let sLng = 0;
        let sLat = 0;
        for (const pt of ring) {
          sLng += pt[0];
          sLat += pt[1];
        }
        groups[key].lngSum += sLng / ring.length;
        groups[key].latSum += sLat / ring.length;
      }
      groups[key].count += 1;
    }
    return Object.values(groups)
      .map((g) => ({
        kecamatan: g.kecamatan,
        kabupaten: g.kabupaten,
        count: g.count,
        centerLng: g.count > 0 ? g.lngSum / g.count : 115.2,
        centerLat: g.count > 0 ? g.latSum / g.count : -8.55,
      }))
      .sort((a, b) => b.count - a.count);
  }, [computedData, selectedKabupaten]);

  const handleChangeCoverageFilter = (next: CoverageFilter) => {
    setCoverageFilter(next);
    if (next === 'sitac_issue') {
      setShowCoverageOverlay(true);
      if (sitacClusters.length > 0) {
        setFlyToZoom(12.2);
        setFlyToCoords([sitacClusters[0].centerLng, sitacClusters[0].centerLat]);
      }
    }
  };

  // Recalculate Area Rankings instantly on client
  const areaRankings = useMemo(() => {
    if (!computedData) return [];
    return calculateAreaRankings(
      computedData.features,
      deferredWeights,
      selectedKabupaten,
      rankingSortBy,
      hotThreshold,
      coverageFilter
    );
  }, [computedData, deferredWeights, selectedKabupaten, rankingSortBy, hotThreshold, coverageFilter]);

  // Handle click on Area in Ranking Table or Search
  const handleSelectArea = (area: AreaRankingItem) => {
    setFlyToZoom(12.5);
    setFlyToCoords([area.centerLng, area.centerLat]);

    // Find the highest score active hex in this kecamatan and select it
    if (computedData) {
      const hexesInKec = computedData.features
        .filter(
          (f) =>
            !f.properties.excluded &&
            f.properties.kecamatan === area.kecamatan &&
            f.properties.kabupaten === area.kabupaten
        )
        .sort((a, b) => (b.properties.score || 0) - (a.properties.score || 0));

      if (hexesInKec.length > 0) {
        setSelectedIds([hexesInKec[0].properties.h3_index]);
        handleClearRoute();
      }
    }
  };

  // Handle selecting a specific place from Global Search Bar
  const handleSelectSearchPlace = (place: PlaceItem) => {
    setFlyToZoom(16.2);
    setFlyToCoords([place.lon, place.lat]);

    if (place.h3_index && featureById.has(place.h3_index)) {
      setSelectedIds([place.h3_index]);
      handleClearRoute();
      setIsChatOpen(false);
    }

    if (typeof window !== 'undefined') {
      setTimeout(() => {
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
      }, 350);
    }
  };

  // Handle 1km Nearby Radar (uses GPS if permitted, otherwise current map viewport center)
  const handleNearbyRadar = async () => {
    if (radarLoading || !computedData) return;
    setRadarLoading(true);

    const resolveCoordinates = (): Promise<{ lat: number; lon: number }> => {
      if (userLocation) return Promise.resolve(userLocation);
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        return new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const gps = { lat: pos.coords.latitude, lon: pos.coords.longitude };
              // Verify inside Bali bounds before using GPS; otherwise fall back to map center
              if (gps.lat >= -9.1 && gps.lat <= -7.8 && gps.lon >= 114.2 && gps.lon <= 116.0) {
                setUserLocation(gps);
                resolve(gps);
              } else {
                resolve(mapCenter);
              }
            },
            () => resolve(mapCenter),
            { timeout: 2500, enableHighAccuracy: false }
          );
        });
      }
      return Promise.resolve(mapCenter);
    };

    try {
      const target = await resolveCoordinates();
      const res = await fetch(`/api/nearby?lat=${target.lat}&lon=${target.lon}&radius=1000`);
      if (!res.ok) throw new Error('Gagal memindai prospek terdekat');
      const json = await res.json();
      const h3Ids: string[] = json.h3Indices || [];

      if (h3Ids.length === 0) {
        alert('Tidak ditemukan tempat usaha dalam radius 1 km dari titik peta ini. Geser peta ke area padat lalu coba lagi.');
        return;
      }

      const matchedIds = h3Ids
        .filter((id) => featureById.has(id))
        .slice(0, 5);

      if (matchedIds.length > 0) {
        setSelectedIds(matchedIds);
        handleClearRoute();
        setFlyToZoom(15.0);
        setFlyToCoords([target.lon, target.lat]);
        setIsChatOpen(false);
      }
    } catch (err) {
      console.error('Radar error:', err);
      alert('Gagal memindai radar 1 km di titik ini.');
    } finally {
      setRadarLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-100">
      {/* 1. Top Header */}
      <Header
        kabupatenList={kabupatenList}
        selectedKabupaten={selectedKabupaten}
        onSelectKabupaten={setSelectedKabupaten}
        totalHexCount={data?.features.length || 0}
        areaRankings={areaRankings}
        onSelectSearchPlace={handleSelectSearchPlace}
        onSelectSearchArea={handleSelectArea}
      />

      {/* Static Fallback Warning Banner */}
      {dataSource === 'static' && (
        <div
          role="status"
          className="w-full bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-center text-xs font-medium text-amber-900 flex items-center justify-center gap-2 shrink-0"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>Menampilkan data cadangan; mungkin bukan yang terbaru.</span>
        </div>
      )}

      {/* 2. Main Map Canvas Area */}
      <main className="relative flex-1 w-full h-full overflow-hidden">
        {loading && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/80 backdrop-blur-sm">
            <div className="flex flex-col items-center gap-3 p-6 rounded-2xl bg-white shadow-xl border border-slate-100 text-center">
              <Loader2 className="w-8 h-8 text-orange-600 animate-spin" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-800">Memuat Heatmap WiFi Bali...</p>
                <p className="text-xs text-slate-500">Mengambil 8.700 data hexagon H3 dari server</p>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/90 p-4">
            <div className="max-w-md w-full p-6 rounded-2xl bg-white shadow-2xl border border-red-100 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Gagal Memuat Peta</h3>
              <p className="text-xs text-slate-600">{error}</p>
              <button
                onClick={handleRetry}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold shadow-md shadow-orange-600/20 transition-all"
              >
                <RefreshCw className="w-4 h-4" />
                Coba Muat Ulang
              </button>
            </div>
          </div>
        )}

        {/* MapLibre Interactive Map */}
        <Map
          data={data}
          weights={weights}
          colorStops={scoreThresholds?.stops}
          selectedHexes={selectedHexes}
          onToggleSelectHex={handleToggleSelectHex}
          onClearSelection={handleClearAllHexes}
          filteredKabupaten={selectedKabupaten}
          flyToCoords={flyToCoords}
          flyToZoom={flyToZoom}
          mapStyle={mapStyle}
          heatmapOpacity={heatmapOpacity}
          coverageFilter={coverageFilter}
          showCoverageOverlay={showCoverageOverlay}
          maxSelected={5}
          routeGeoJson={routeGeoJson}
          routeStops={routeStops}
          routeInfo={routeInfo}
          onClearRoute={handleClearRoute}
          onUserLocationChange={setUserLocation}
          onMapCenterChange={setMapCenter}
        />

        {/* Single Unified Floating Toolbar (No Stacking/Collisions!) */}
        <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-20 flex flex-wrap items-center gap-1.5 p-1 bg-white/95 backdrop-blur-md rounded-xl shadow-md border border-slate-200/80 text-xs font-semibold">
          {/* 1. Bobot Button */}
          <button
            onClick={() => {
              setIsWeightPanelOpen(!isWeightPanelOpen);
              if (!isWeightPanelOpen) setIsRankingTableOpen(false);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              isWeightPanelOpen
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            aria-label="Atur Bobot"
          >
            <Sliders className="w-3.5 h-3.5 text-orange-600" />
            <span>Bobot</span>
          </button>

          {/* 2. Ranking Button */}
          <button
            onClick={() => {
              setIsRankingTableOpen(!isRankingTableOpen);
              if (!isRankingTableOpen) setIsWeightPanelOpen(false);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              isRankingTableOpen
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            aria-label="Ranking Wilayah"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>Ranking</span>
            <span className="px-1.5 py-0.2 rounded-full bg-slate-200 text-[10px] text-slate-700 font-mono">
              {areaRankings.length}
            </span>
          </button>

          <div className="w-px h-4 bg-slate-200 mx-0.5" />

          {/* 3. Map Style Switcher (Liberty vs Positron) */}
          <button
            onClick={() => setMapStyle((prev) => (prev === 'liberty' ? 'positron' : 'liberty'))}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 transition-all"
            title="Ganti tampilan peta jalan berwarna / peta terang"
          >
            <MapIcon className="w-3.5 h-3.5 text-blue-600" />
            <span className="hidden sm:inline">{mapStyle === 'liberty' ? 'Peta Berwarna' : 'Peta Terang'}</span>
            <span className="sm:hidden">{mapStyle === 'liberty' ? 'Warna' : 'Terang'}</span>
          </button>

          {/* 4. Heatmap Transparency Quick Toggle */}
          <button
            onClick={() => setHeatmapOpacity((prev) => (prev <= 0.4 ? 0.65 : 0.35))}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              heatmapOpacity <= 0.4
                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            title="Atur transparansi warna heatmap agar jalanan di seluruh Bali terlihat jelas"
          >
            <Eye className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden sm:inline">{heatmapOpacity <= 0.4 ? 'Jalan Jelas' : 'Heatmap'}</span>
            <span className="sm:hidden">{heatmapOpacity <= 0.4 ? 'Jalan' : 'Heat'}</span>
          </button>

          <div className="w-px h-4 bg-slate-200 mx-0.5" />

          {/* 5. Nearby 1km Radar Quick Trigger */}
          <button
            type="button"
            onClick={() => void handleNearbyRadar()}
            disabled={radarLoading || loading}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-cyan-800 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200/80 transition-all disabled:opacity-50"
            title="Pindai prospek usaha & villa dalam radius 1 km dari GPS atau pusat peta"
          >
            {radarLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-600" />
            ) : (
              <LocateFixed className="w-3.5 h-3.5 text-cyan-600" />
            )}
            <span className="hidden sm:inline">Radar 1 km</span>
            <span className="sm:hidden">1 km</span>
          </button>

          <div className="w-px h-4 bg-slate-200 mx-0.5" />

          {/* 6. Official Google My Maps ICONNET Coverage Viewer */}
          <button
            type="button"
            onClick={() => setIsCoverageMapOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition-all"
            title="Buka peta referensi area tercover ICONNET (Google My Maps)"
          >
            <Wifi className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden sm:inline">Cover ICONNET</span>
            <span className="sm:hidden">Cover</span>
          </button>
        </div>

        {/* Weight Sliders Panel Drawer */}
        <WeightPanel
          weights={weights}
          onChangeWeights={setWeights}
          isOpen={isWeightPanelOpen}
          onClose={() => setIsWeightPanelOpen(false)}
        />

        {/* Area Ranking Table Panel Drawer & CSV Export */}
        <RankingTable
          rankings={areaRankings}
          scoreThresholds={scoreThresholds}
          sortBy={rankingSortBy}
          onChangeSortBy={setRankingSortBy}
          selectedKabupaten={selectedKabupaten}
          onSelectArea={handleSelectArea}
          isOpen={isRankingTableOpen}
          onClose={() => setIsRankingTableOpen(false)}
        />

        {/* Bottom-left Map Controls Dock: SITAC Locator + ICONNET Coverage Filter + Score Legend */}
        <div className="absolute bottom-16 sm:bottom-7 left-3 sm:left-4 z-15 flex flex-col items-start gap-2 pointer-events-none max-w-[calc(100vw-1.5rem)]">
          {coverageFilter === 'sitac_issue' && (
            <div className="pointer-events-auto max-w-md p-2.5 rounded-xl bg-purple-950/95 text-white shadow-xl border border-purple-400/60 backdrop-blur-md space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-purple-200">
                    ⚠️ Lokasi Kendala Izin / SITAC ({coverageCounts.sitac} zona ungu)
                  </p>
                  <p className="text-[11px] text-purple-100/90 leading-snug">
                    Area kendala izin desa/perumahan atau jalur kabel. Klik wilayah di bawah untuk langsung geser peta:
                  </p>
                </div>
              </div>
              {sitacClusters.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {sitacClusters.map((c) => (
                    <button
                      key={`${c.kabupaten}_${c.kecamatan}`}
                      type="button"
                      onClick={() => {
                        setFlyToZoom(13.2);
                        setFlyToCoords([c.centerLng, c.centerLat]);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold shadow-xs transition-colors"
                    >
                      <span>📍 {c.kecamatan}</span>
                      <span className="px-1 py-0.2 rounded bg-purple-900/70 text-purple-100 font-mono text-[10px]">
                        {c.count}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-purple-200 italic">
                  Tidak ada zona kendala izin di kabupaten yang sedang dipilih.
                </p>
              )}
            </div>
          )}

          <div
            role="group"
            aria-label="Filter status jaringan ICONNET"
            className="pointer-events-auto flex flex-wrap items-center gap-1 p-1.5 bg-white/95 backdrop-blur-md rounded-xl shadow-lg border border-slate-200/80 text-xs font-bold"
          >
            {(
              [
                {
                  id: 'ALL',
                  label: 'Semua Area',
                  hint: 'Tampilkan seluruh wilayah potensi di Bali',
                  count: coverageCounts.all,
                  dotClass: 'bg-slate-400',
                  activeClass: 'bg-slate-900 text-white',
                },
                {
                  id: 'rfs',
                  label: 'Siap Pasang (RFS)',
                  hint: 'Area sudah tercover jaringan ICONNET & siap jual langsung',
                  count: coverageCounts.rfs,
                  dotClass: 'bg-emerald-500',
                  activeClass: 'bg-emerald-700 text-white',
                },
                {
                  id: 'uncovered',
                  label: 'Belum Tercover',
                  hint: 'Area berpotensi yang belum masuk jaringan ICONNET',
                  count: coverageCounts.uncovered,
                  dotClass: 'bg-amber-500',
                  activeClass: 'bg-amber-600 text-white',
                },
                {
                  id: 'sitac_issue',
                  label: 'Kendala Izin (SITAC)',
                  hint: 'Area warna ungu dengan kendala izin desa, perumahan, atau kabel',
                  count: coverageCounts.sitac,
                  dotClass: 'bg-purple-600',
                  activeClass: 'bg-purple-700 text-white',
                },
              ] as const
            ).map((opt) => {
              const active = coverageFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.hint}
                  onClick={() => handleChangeCoverageFilter(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-all ${
                    active ? `${opt.activeClass} shadow-xs` : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${active ? 'bg-white' : opt.dotClass}`} />
                  <span>{opt.label}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      active ? 'text-white/90' : 'text-slate-400'
                    }`}
                  >
                    {opt.count.toLocaleString('id-ID')}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowCoverageOverlay((prev) => !prev)}
              title="Nyalakan/matikan garis batas hijau (Siap Pasang) dan ungu (Kendala Izin) di peta"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border transition-all ${
                showCoverageOverlay
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              <span>{showCoverageOverlay ? 'Batas Jaringan: Nyala' : 'Batas Jaringan: Mati'}</span>
            </button>
          </div>

          <Legend thresholds={scoreThresholds} />
        </div>

        {/* Google My Maps Official ICONNET Coverage Modal */}
        <CoverageMapModal
          isOpen={isCoverageMapOpen}
          onClose={() => setIsCoverageMapOpen(false)}
          mapCenter={mapCenter}
        />

        {/* Unified Right Sidebar: Workspace (Metrik + Tempat Riil + Bot ICONNET Canvassing Route) */}
        <HexDetail
          selectedHexes={selectedHexes}
          onRemoveHex={handleRemoveHex}
          onClearAll={handleClearAllHexes}
          isOpen={Boolean(selectedHexes.length > 0 || isChatOpen)}
          initialTab={isChatOpen && selectedHexes.length === 0 ? 'chat' : 'places'}
          onClose={() => {
            setSelectedIds([]);
            setIsChatOpen(false);
          }}
          externalPrompt={botExternalPrompt}
          onClearExternalPrompt={() => setBotExternalPrompt(null)}
          onRouteGenerated={(route, stops, info) => {
            setRouteGeoJson(route);
            setRouteStops(stops);
            setRouteInfo(info);
          }}
          activeRouteStops={routeStops}
          routeInfo={routeInfo}
          onClearRoute={handleClearRoute}
          userLocation={userLocation}
        />

        {/* Floating Action Button for Bot ICONNET (Visible only when workspace is closed) */}
        {selectedHexes.length === 0 && !isChatOpen && (
          <button
            onClick={() => setIsChatOpen(true)}
            className="fixed bottom-6 right-4 z-20 flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-slate-900/95 backdrop-blur-md text-white shadow-2xl border border-cyan-400/40 hover:border-cyan-300 hover:scale-105 active:scale-95 transition-all group"
            aria-label="Rute Canvassing AI"
          >
            <div className="relative">
              <Route className="w-4 h-4 text-cyan-400 group-hover:scale-110 transition-transform" />
              <span className="absolute -top-1 -right-1 w-2 h-2 bg-emerald-400 rounded-full animate-ping" />
              <span className="absolute -top-1 -right-1 w-2 h-2 bg-emerald-400 rounded-full" />
            </div>
            <span className="text-xs font-bold tracking-wide">Rute Canvassing AI</span>
            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/30">
              NVIDIA
            </span>
          </button>
        )}
      </main>

      {/* 3. Footer Attribution & Legal Disclaimer */}
      <FooterAttribution updatedAt={dataUpdatedAt} />
    </div>
  );
}
