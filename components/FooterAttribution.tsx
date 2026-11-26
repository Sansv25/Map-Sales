'use client';

import { Info } from 'lucide-react';
import { OOKLA_ENABLED } from '@/lib/scoring';

interface FooterAttributionProps {
  updatedAt?: string | null;
}

function formatWitaDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Makassar',
  }).format(date);
}

export default function FooterAttribution({ updatedAt }: FooterAttributionProps) {
  const formattedUpdatedAt = formatWitaDate(updatedAt);

  return (
    <footer className="w-full bg-slate-900/95 text-slate-300 text-xs px-4 py-2.5 border-t border-slate-800 z-10 shrink-0">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-slate-300">
          <Info className="w-4 h-4 text-amber-400 shrink-0" />
          <p className="text-[11px] leading-tight">
            <strong className="text-amber-300">Peta Peluang ICONNET:</strong> Skor adalah <strong>estimasi potensi</strong> (bukan data pemakaian asli), dihitung dari {OOKLA_ENABLED ? 6 : 5} layer data terbuka + batas wilayah resmi.
            {formattedUpdatedAt && (
              <span className="ml-2 text-slate-400">
                • Data per {formattedUpdatedAt} WITA
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-400">
          <span>Sumber Resmi:</span>
          <span>© OpenStreetMap (ODbL)</span>
          <span>•</span>
          <span>Overture Maps Foundation (CDLA)</span>
          <span>•</span>
          <span>BPS Provinsi Bali 2024</span>
          <span>•</span>
          <span>WorldPop 100m (CC-BY-4.0)</span>
          <span>•</span>
          <span>geoBoundaries</span>
          <span>•</span>
          <span>Routing © OSRM · data © OpenStreetMap contributors (ODbL)</span>
          {OOKLA_ENABLED && (
            <>
              <span>•</span>
              <span>Ookla Speedtest®</span>
            </>
          )}
        </div>
      </div>
    </footer>
  );
}
