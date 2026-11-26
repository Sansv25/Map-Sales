'use client';

import { X, ExternalLink, Wifi, Info } from 'lucide-react';

interface CoverageMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  mapCenter?: { lat: number; lon: number };
}

const COVERAGE_MAP_ID =
  process.env.NEXT_PUBLIC_ICONNET_COVERAGE_MAP_ID || '1tnoJ6R_MhgVSplIfhULXa4cieH_EPrUn';

export default function CoverageMapModal({
  isOpen,
  onClose,
  mapCenter,
}: CoverageMapModalProps) {
  if (!isOpen) return null;

  const centerParams =
    mapCenter && Number.isFinite(mapCenter.lat) && Number.isFinite(mapCenter.lon)
      ? `&ll=${encodeURIComponent(`${mapCenter.lat.toFixed(5)},${mapCenter.lon.toFixed(5)}`)}&z=13`
      : '';

  const embedUrl = `https://www.google.com/maps/d/embed?mid=${encodeURIComponent(COVERAGE_MAP_ID)}&ehbc=2E312F${centerParams}`;
  const viewerUrl = `https://www.google.com/maps/d/viewer?mid=${encodeURIComponent(COVERAGE_MAP_ID)}${centerParams}`;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-6 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Peta Area Tercover ICONNET"
    >
      <div className="w-full max-w-4xl h-[85vh] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <Wifi className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-extrabold truncate">
                Peta Area Tercover ICONNET (Google My Maps)
              </h3>
              <p className="text-[10px] text-slate-300 truncate">
                Referensi visual zona layanan eksisting di sekitar koordinat peta Anda
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={viewerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white transition-colors"
            >
              <span className="hidden sm:inline">Buka Tab Baru</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Tutup peta cover ICONNET"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="relative flex-1 w-full bg-slate-100">
          <iframe
            src={embedUrl}
            title="Peta Area Tercover ICONNET"
            className="w-full h-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>

        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center gap-2 text-[10px] sm:text-[11px] text-slate-600 shrink-0">
          <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>
            Embed resmi Google My Maps untuk referensi visual cepat. Gunakan untuk membandingkan area tercover tanpa meninggalkan halaman Map-Sales.
          </span>
        </div>
      </div>
    </div>
  );
}
