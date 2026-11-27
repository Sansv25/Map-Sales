'use client';

import { useState } from 'react';
import { Layers, ChevronDown, ChevronUp } from 'lucide-react';
import type { ScoreThresholds } from '@/lib/scoring';

interface LegendProps {
  thresholds?: ScoreThresholds;
}

export default function Legend({ thresholds }: LegendProps) {
  const [collapsed, setCollapsed] = useState(true);

  const p95 = thresholds?.p95 ?? 80;
  const p80 = thresholds?.p80 ?? 65;
  const p50 = thresholds?.p50 ?? 50;

  const fmt = (n: number) => n.toFixed(1);
  const below = (n: number) => Math.max(0, Math.round((n - 0.1) * 10) / 10).toFixed(1);

  const legendItems = [
    { range: `≥ ${fmt(p95)}`, label: 'Sangat Tinggi (P1 · Top 5%)', color: '#dc2626' },
    { range: `${fmt(p80)} – ${below(p95)}`, label: 'Tinggi (P2 · Top 20%)', color: '#ea580c' },
    { range: `${fmt(p50)} – ${below(p80)}`, label: 'Sedang (P3 · ≥ Median)', color: '#eab308' },
    { range: `< ${fmt(p50)}`, label: 'Rendah', color: '#10b981' },
    { range: 'Abu-abu', label: 'Di Luar Target (<10 bgn)', color: '#cbd5e1' },
  ];

  return (
    <div className="bg-white/95 backdrop-blur-md rounded-xl shadow-lg border border-slate-200/80 p-3 text-xs w-64 transition-all pointer-events-auto">
      <div
        className="flex items-center justify-between cursor-pointer font-bold text-slate-800 pb-1"
        onClick={() => setCollapsed(!collapsed)}
      >
        <span className="flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-orange-600" />
          Legenda Skor Peluang
        </span>
        <button className="text-slate-400 hover:text-slate-600">
          {collapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {!collapsed && (
        <div className="mt-2 space-y-1.5 pt-1.5 border-t border-slate-100">
          {legendItems.map((item, idx) => (
            <div key={idx} className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-2">
                <span
                  className="w-3.5 h-3.5 rounded shrink-0 border border-black/10 shadow-sm"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-slate-700">{item.label}</span>
              </div>
              <span className="font-mono text-slate-400 text-[10px]">{item.range}</span>
            </div>
          ))}
          <div className="pt-1.5 mt-1.5 border-t border-slate-100 space-y-1">
            <p className="text-[10px] font-bold text-slate-600">Batas Jaringan ICONNET:</p>
            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded shrink-0 border-2 border-emerald-600 bg-emerald-500/10" />
                <span className="text-slate-700 font-medium">Siap Pasang / RFS (Hijau)</span>
              </div>
              <span className="font-mono text-emerald-700 text-[10px]">Siap Jual</span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded shrink-0 border-2 border-purple-600 bg-purple-600/25" />
                <span className="text-slate-700 font-medium">Kendala Izin / SITAC (Ungu)</span>
              </div>
              <span className="font-mono text-purple-700 text-[10px]">Cek Izin</span>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-100 italic">
            *Grid: H3 Resolusi 8 (~0.74 km² per hexagon)
          </p>
        </div>
      )}
    </div>
  );
}
