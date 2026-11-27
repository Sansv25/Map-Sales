'use client';

import type { HexProperties } from '@/lib/types';
import { OOKLA_ENABLED } from '@/lib/scoring';
import { formatLastUpdateWita } from './utils';
import {
  Building2,
  Users,
  Flame,
  Zap,
  Wifi,
  Coins,
  Radio,
  Route,
  X,
  CheckCircle2,
  AlertTriangle,
  Compass,
} from 'lucide-react';

interface HexMetricsTabProps {
  selectedHexes: HexProperties[];
  onRemoveHex: (h3Index: string) => void;
  avgScore: number;
  totalBuildings: number;
  totalPopulation: number;
  totalTriggers: number;
  totalPln: number;
  totalCellTowers: number;
  avgSpeedMbps: number | null;
  avgBpsJuta: string | null;
  generatingRoute: boolean;
  placesCount: number;
  onGenerateRoute: () => void;
}

export default function HexMetricsTab({
  selectedHexes,
  onRemoveHex,
  avgScore,
  totalBuildings,
  totalPopulation,
  totalTriggers,
  totalPln,
  totalCellTowers,
  avgSpeedMbps,
  avgBpsJuta,
  generatingRoute,
  placesCount,
  onGenerateRoute,
}: HexMetricsTabProps) {
  const rfsHexes = selectedHexes.filter((h) => h.iconnet_status === 'rfs');
  const sitacHexes = selectedHexes.filter((h) => h.iconnet_status === 'sitac_issue');
  const totalFat = selectedHexes.reduce((sum, h) => sum + (h.fat_count ?? 0), 0);
  const maxRfsPct = selectedHexes.reduce((mx, h) => Math.max(mx, h.rfs_pct ?? 0), 0);
  const maxSitacPct = selectedHexes.reduce((mx, h) => Math.max(mx, h.sitac_pct ?? 0), 0);

  return (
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

      {/* Internal ICONNET Coverage Status Banner */}
      {sitacHexes.length > 0 ? (
        <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 flex items-start gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold leading-tight">
              Ada Kendala Izin / SITAC ({sitacHexes.length}/{selectedHexes.length} zona • irisan {Math.round(maxSitacPct * 100)}%)
            </p>
            <p className="text-[11px] text-purple-700 mt-0.5">
              Area ini tercatat punya kendala perizinan desa/perumahan atau penarikan kabel. Cek ke koordinator sebelum janji jadwal pasang.
            </p>
          </div>
        </div>
      ) : rfsHexes.length > 0 ? (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2 text-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold leading-tight">
              Siap Pasang ICONNET ({rfsHexes.length}/{selectedHexes.length} zona tercover • {Math.round(maxRfsPct * 100)}%)
            </p>
            <p className="text-[11px] text-emerald-700 mt-0.5">
              Jaringan fiber sudah tersedia untuk jualan langsung{totalFat > 0 ? ` • Ada ${totalFat} titik sambungan FAT.` : '.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2 text-xs">
          <Compass className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold leading-tight">
              {totalFat > 0 ? `Ada ${totalFat} Titik Sambungan FAT (Perbatasan)` : 'Belum Masuk Jaringan ICONNET (Area Baru)'}
            </p>
            <p className="text-[11px] text-amber-700 mt-0.5">
              {totalFat > 0
                ? 'Titik FAT terdekat terdeteksi, tetapi belum masuk zona siap pasang RFS. Pastikan jangkauan kabel ke tim teknis.'
                : 'Belum tercover jaringan RFS. Cocok untuk pendataan permintaan pelanggan & usulan perluasan jaringan baru.'}
            </p>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onGenerateRoute}
        disabled={generatingRoute || placesCount === 0}
        className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-700 hover:to-cyan-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all"
      >
        <Route className="w-3.5 h-3.5 text-cyan-200" />
        <span>Gambar Garis Rute Canvassing di Peta</span>
      </button>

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
          {selectedHexes.map((h, idx) => {
            const covBadge =
              h.iconnet_status === 'sitac_issue'
                ? { text: 'Kendala Izin', cls: 'bg-purple-100 text-purple-800' }
                : h.iconnet_status === 'rfs'
                ? { text: `Siap Pasang ${Math.round((h.rfs_pct ?? 0) * 100)}%`, cls: 'bg-emerald-100 text-emerald-800' }
                : h.iconnet_status === 'fat_only'
                ? { text: `${h.fat_count ?? 0} Titik FAT`, cls: 'bg-sky-100 text-sky-800' }
                : { text: 'Belum Cover', cls: 'bg-amber-100 text-amber-800' };

            return (
              <div
                key={h.h3_index}
                className="p-2 bg-slate-50 rounded-lg border border-slate-100 flex items-center justify-between text-xs"
              >
                <div className="min-w-0 pr-2">
                  <span className="font-bold text-slate-800 block truncate">
                    {idx + 1}. Kec. {h.kecamatan || 'Bali'} {h.desa ? `(${h.desa})` : ''}
                  </span>
                  <p className="text-[10px] text-slate-400 font-mono">
                    ID: {h.h3_index.slice(0, 10)}... • Update: {formatLastUpdateWita(h.updated_at)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`font-bold px-1.5 py-0.5 rounded text-[10px] ${covBadge.cls}`}>
                    {covBadge.text}
                  </span>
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
            );
          })}
        </div>
      </div>
    </div>
  );
}
