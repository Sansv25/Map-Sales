'use client';

import { useState, useEffect, useRef } from 'react';
import { Wifi, MapPin, Search, Loader2, X, Compass } from 'lucide-react';
import type { AreaRankingItem } from '@/lib/scoring';
import type { PlaceItem } from '@/lib/routing';

interface HeaderProps {
  kabupatenList: string[];
  selectedKabupaten: string;
  onSelectKabupaten: (kab: string) => void;
  totalHexCount: number;
  areaRankings?: AreaRankingItem[];
  onSelectSearchPlace?: (place: PlaceItem) => void;
  onSelectSearchArea?: (area: AreaRankingItem) => void;
}

export default function Header({
  kabupatenList,
  selectedKabupaten,
  onSelectKabupaten,
  totalHexCount,
  areaRankings = [],
  onSelectSearchPlace,
  onSelectSearchArea,
}: HeaderProps) {
  const [query, setQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<PlaceItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();

  // Instant kecamatan matches from client rankings
  const matchingAreas = trimmed.length >= 2
    ? areaRankings
        .filter(
          (a) =>
            a.kecamatan.toLowerCase().includes(trimmed.toLowerCase()) ||
            a.kabupaten.toLowerCase().includes(trimmed.toLowerCase())
        )
        .slice(0, 4)
    : [];

  // Debounced search against 55,858 places in PostgreSQL
  useEffect(() => {
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setPlaceResults(data.places || []);
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          console.error('Search error:', err);
        }
      } finally {
        setSearching(false);
      }
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasDropdown = dropdownOpen && trimmed.length >= 2;

  return (
    <header className="w-full bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-4 py-2 z-30 shrink-0 shadow-xs relative">
      <div className="max-w-7xl mx-auto flex flex-row items-center justify-between gap-2">
        {/* Brand */}
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-orange-600 to-amber-500 flex items-center justify-center text-white shadow-sm shrink-0">
            <Wifi className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
          </div>
          <div className="min-w-0 hidden sm:block">
            <h1 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-1.5 truncate">
              Peta Peluang WiFi
              <span className="text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded-full bg-orange-100 text-orange-700 border border-orange-200 shrink-0">
                Bali
              </span>
            </h1>
            <p className="text-[10px] text-slate-500 hidden lg:block truncate">
              Heatmap H3 potensi penjualan fixed broadband
            </p>
          </div>
        </div>

        {/* Global Search Bar (55k+ Places & Kecamatan) */}
        <div ref={containerRef} className="relative flex-1 max-w-md min-w-[140px]">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                const nextVal = e.target.value;
                setQuery(nextVal);
                setDropdownOpen(true);
                if (nextVal.trim().length < 2) {
                  setPlaceResults([]);
                  setSearching(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setDropdownOpen(false);
              }}
              placeholder="Cari hotel, kafe, kantor, kecamatan..."
              aria-label="Cari lokasi atau kecamatan di Bali"
              className="w-full pl-8 pr-7 py-1.5 bg-slate-100/90 hover:bg-slate-100 focus:bg-white border border-slate-200/90 focus:border-orange-500 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 outline-none transition-all"
            />
            {searching ? (
              <Loader2 className="w-3.5 h-3.5 text-orange-600 animate-spin absolute right-2.5" />
            ) : (
              query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setPlaceResults([]);
                    setDropdownOpen(false);
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )
            )}
          </div>

          {/* Search Results Dropdown */}
          {hasDropdown && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50 max-h-[65vh] overflow-y-auto divide-y divide-slate-100 text-xs">
              {matchingAreas.length > 0 && (
                <div className="p-1.5 space-y-0.5 bg-slate-50/70">
                  <p className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Kecamatan ({matchingAreas.length})
                  </p>
                  {matchingAreas.map((area) => (
                    <button
                      key={`${area.kabupaten}_${area.kecamatan}`}
                      type="button"
                      onClick={() => {
                        onSelectSearchArea?.(area);
                        setDropdownOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-orange-50 flex items-center justify-between text-left transition-colors"
                    >
                      <span className="flex items-center gap-1.5 truncate font-semibold text-slate-800">
                        <Compass className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                        <span className="truncate">
                          Kec. {area.kecamatan} ({area.kabupaten.replace('Kabupaten ', '').replace('Kota ', '')})
                        </span>
                      </span>
                      <span className="text-[10px] font-bold text-orange-700 bg-orange-100 px-1.5 py-0.2 rounded shrink-0">
                        Skor {area.avgScore.toFixed(1)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="p-1.5 space-y-0.5">
                <p className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Tempat Usaha / POI ({placeResults.length})
                </p>
                {!searching && placeResults.length === 0 && matchingAreas.length === 0 && (
                  <p className="px-3 py-3 text-center text-slate-400 text-[11px]">
                    Tidak ditemukan hasil untuk &ldquo;{trimmed}&rdquo;
                  </p>
                )}
                {placeResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectSearchPlace?.(p);
                      setQuery(p.name);
                      setDropdownOpen(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg hover:bg-cyan-50 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                      <span className="font-semibold text-slate-800 truncate">{p.name}</span>
                    </span>
                    <span className="text-[10px] uppercase font-bold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded shrink-0">
                      {p.category}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Filter & Stat Bar */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-slate-100/90 px-2 sm:px-2.5 py-1 rounded-lg border border-slate-200/70 text-xs">
            <MapPin className="w-3 h-3 text-orange-600 shrink-0" />
            <select
              value={selectedKabupaten}
              onChange={(e) => onSelectKabupaten(e.target.value)}
              aria-label="Filter Kabupaten"
              className="bg-transparent text-[11px] sm:text-xs font-semibold text-slate-800 outline-none cursor-pointer max-w-[95px] sm:max-w-[160px] truncate"
            >
              <option value="ALL">Semua Wilayah</option>
              {kabupatenList.map((kab) => (
                <option key={kab} value={kab}>
                  {kab.replace('Kabupaten ', '').replace('Kota ', '')}
                </option>
              ))}
            </select>
          </div>

          <div className="text-right text-[10px] text-slate-500 font-medium px-1 hidden md:block">
            <span className="font-bold text-slate-800">{totalHexCount.toLocaleString('id-ID')}</span> Hex
          </div>
        </div>
      </div>
    </header>
  );
}
