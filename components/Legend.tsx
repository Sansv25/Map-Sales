'use client';

import { useState } from 'react';
import { Layers, ChevronDown, ChevronUp } from 'lucide-react';

export default function Legend() {
  const [collapsed, setCollapsed] = useState(true);

  const legendItems = [
    { range: '85 – 100', label: 'Sangat Tinggi (P1)', color: '#dc2626' },
    { range: '70 – 84', label: 'Tinggi (P2)', color: '#ea580c' },
    { range: '50 – 69', label: 'Sedang (P3)', color: '#eab308' },
    { range: '< 50', label: 'Rendah', color: '#10b981' },
    { range: 'Abu-abu', label: 'Di Luar Target (<10 bgn)', color: '#cbd5e1' },
  ];

  return (
    <div className="absolute bottom-6 left-4 z-10 bg-white/95 backdrop-blur-md rounded-xl shadow-lg border border-slate-200/80 p-3 text-xs w-64 transition-all">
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
          <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-100 italic">
            *Grid: H3 Resolusi 8 (~0.74 km² per hexagon)
          </p>
        </div>
      )}
    </div>
  );
}
