'use client';

import { useState, useMemo } from 'react';
import { AreaRankingItem, RankingSortMode, ScoreThresholds, getScoreColor } from '@/lib/scoring';
import { Trophy, Search, Download, ChevronRight, X, MapPin } from 'lucide-react';

interface RankingTableProps {
  rankings: AreaRankingItem[];
  scoreThresholds?: ScoreThresholds;
  sortBy?: RankingSortMode;
  onChangeSortBy?: (mode: RankingSortMode) => void;
  selectedKabupaten: string;
  onSelectArea: (area: AreaRankingItem) => void;
  isOpen: boolean;
  onClose: () => void;
}

export default function RankingTable({
  rankings,
  scoreThresholds,
  sortBy = 'hot',
  onChangeSortBy,
  selectedKabupaten,
  onSelectArea,
  isOpen,
  onClose,
}: RankingTableProps) {
  const [search, setSearch] = useState('');

  // Filter rankings by search text (must be before any early return)
  const filtered = useMemo(() => {
    if (!search.trim()) return rankings;
    const q = search.toLowerCase();
    return rankings.filter(
      (r) =>
        r.kecamatan.toLowerCase().includes(q) ||
        r.kabupaten.toLowerCase().includes(q) ||
        r.summaryReason.toLowerCase().includes(q)
    );
  }, [rankings, search]);

  if (!isOpen) return null;

  // Export to CSV function
  const handleExportCSV = () => {
    if (rankings.length === 0) return;

    const headers = [
      'Ranking',
      'Kecamatan',
      'Kabupaten',
      'Hex Panas (P90+)',
      'Penduduk di Titik Panas',
      'Skor Rata-Rata',
      'Skor Tertinggi',
      'Jumlah Hexagon',
      'Hex Sudah RFS',
      'Hex Kendala SITAC',
      'Hex Belum Cover',
      'Total Bangunan',
      'Estimasi Penduduk',
      'Total POI Pemicu',
      'Rata-Rata Kecepatan (Mbps)',
      'Alasan Potensi',
    ];

    const rows = filtered.map((r) => [
      r.rank,
      `"${r.kecamatan}"`,
      `"${r.kabupaten}"`,
      r.hotHexCount,
      r.hotPopulation,
      r.avgScore,
      r.maxScore,
      r.hexCount,
      r.rfsHexCount,
      r.sitacHexCount,
      r.uncoveredHexCount,
      r.buildingCount,
      r.population,
      r.triggerCount,
      r.avgSpeedMbps !== null ? r.avgSpeedMbps : 'N/A',
      `"${r.summaryReason.replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      '\uFEFF' + // UTF-8 BOM for Microsoft Excel
      [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const kabSuffix = selectedKabupaten === 'ALL' ? 'seluruh_bali' : selectedKabupaten.toLowerCase().replace(/\s+/g, '_');
    link.setAttribute('href', url);
    link.setAttribute('download', `ranking_wifi_bali_${kabSuffix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="absolute top-12 sm:top-14 left-3 sm:left-4 z-25 w-[380px] sm:w-[420px] max-w-[calc(100vw-1.5rem)] bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col max-h-[calc(100vh-8rem)] animate-in fade-in slide-in-from-top-2 duration-200">
      {/* Header */}
      <div className="p-3.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between shrink-0">
        <div>
          <div className="flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-500" />
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">Ranking Potensi WiFi Bali</h3>
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-500">
            {selectedKabupaten === 'ALL' ? 'Seluruh Bali' : selectedKabupaten} • {rankings.length} Kecamatan
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleExportCSV}
            title="Unduh CSV Ranking"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold shadow-xs transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            onClick={onClose}
            className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/60"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search Bar & Hotspot Sort Segmented Control */}
      <div className="p-2.5 border-b border-slate-100 bg-white shrink-0 space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari kecamatan atau kabupaten..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-orange-500 focus:bg-white transition-all text-slate-800"
          />
        </div>
        {onChangeSortBy && (
          <div
            role="group"
            aria-label="Urutkan ranking area"
            className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-xl text-[10px] font-bold"
          >
            {(
              [
                { id: 'hot', label: 'Titik panas' },
                { id: 'hotPop', label: 'Penduduk panas' },
                { id: 'avg', label: 'Rata-rata' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeSortBy(opt.id)}
                className={`py-1 px-1.5 rounded-lg transition-all truncate ${
                  sortBy === opt.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* List of Ranked Areas */}
      <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Tidak ada area yang cocok dengan pencarian.
          </div>
        ) : (
          filtered.map((item) => {
            const color = getScoreColor(item.avgScore, false, scoreThresholds);
            return (
              <div
                key={`${item.kabupaten}_${item.kecamatan}`}
                onClick={() => onSelectArea(item)}
                className="p-2.5 sm:p-3 hover:bg-orange-50/60 cursor-pointer transition-colors group flex items-start gap-2.5"
              >
                {/* Rank Badge */}
                <div
                  className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[11px] sm:text-xs font-black shrink-0 ${
                    item.rank <= 3
                      ? 'bg-amber-100 text-amber-800 border border-amber-300 shadow-xs'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.rank}
                </div>

                {/* Area Info */}
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <h4 className="text-xs font-bold text-slate-900 truncate group-hover:text-orange-700 transition-colors">
                      Kec. {item.kecamatan}
                    </h4>
                    <span
                      className="px-2 py-0.2 rounded-full text-[11px] font-extrabold text-white shadow-xs shrink-0"
                      style={{ backgroundColor: color }}
                    >
                      {item.avgScore.toFixed(1)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-[10px] text-slate-500 flex-wrap">
                    <span className="flex items-center gap-0.5">
                      <MapPin className="w-2.5 h-2.5 text-orange-600" />
                      {item.kabupaten.replace('Kabupaten ', '').replace('Kota ', '')}
                    </span>
                    <span>•</span>
                    <span className="font-bold text-orange-700">{item.hotHexCount} hex panas</span>
                    {item.rfsHexCount > 0 && (
                      <>
                        <span>•</span>
                        <span className="font-semibold text-emerald-700">{item.rfsHexCount} Siap Pasang</span>
                      </>
                    )}
                    {item.sitacHexCount > 0 && (
                      <>
                        <span>•</span>
                        <span className="font-semibold text-purple-700">{item.sitacHexCount} Kendala Izin</span>
                      </>
                    )}
                    <span>•</span>
                    <span>{item.hexCount} total</span>
                    <span>•</span>
                    <span>Maks: {item.maxScore.toFixed(1)}</span>
                  </div>

                  <p className="text-[10px] sm:text-[11px] text-slate-600 leading-tight italic line-clamp-2 pt-0.5">
                    &ldquo;{item.summaryReason}&rdquo;
                  </p>
                </div>

                <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-orange-600 transition-colors shrink-0 mt-2" />
              </div>
            );
          })
        )}
      </div>

      {/* Footer note */}
      <div className="p-2 bg-slate-50/80 border-t border-slate-100 text-[10px] text-slate-400 text-center shrink-0">
        Klik area untuk terbang (*flyTo*) ke lokasinya di peta
      </div>
    </div>
  );
}
