'use client';

import { useState } from 'react';
import { Sliders, RotateCcw, Building2, Users, Flame, Wifi, X, Info, Zap, Coins } from 'lucide-react';
import { ScoringWeights } from '@/lib/types';
import { DEFAULT_SCORING_WEIGHTS, OOKLA_ENABLED } from '@/lib/scoring';
import { COMPONENT_INFO, ComponentInfoItem } from '@/lib/componentInfo';

interface WeightPanelProps {
  weights: ScoringWeights;
  onChangeWeights: (newWeights: ScoringWeights) => void;
  isOpen: boolean;
  onClose: () => void;
}

const STRATEGY_PRESETS: {
  id: string;
  label: string;
  weights: Required<ScoringWeights>;
}[] = [
  {
    id: 'balanced',
    label: '⚖️ Seimbang',
    weights: { ...DEFAULT_SCORING_WEIGHTS, pln: DEFAULT_SCORING_WEIGHTS.pln ?? 0.1, economy: DEFAULT_SCORING_WEIGHTS.economy ?? 0.1 },
  },
  {
    id: 'residential',
    label: '🏠 Perumahan',
    weights: OOKLA_ENABLED
      ? { building: 0.35, population: 0.35, trigger: 0.05, internet_gap: 0.05, pln: 0.20, economy: 0.0 }
      : { building: 0.35, population: 0.35, trigger: 0.08, internet_gap: 0.0, pln: 0.22, economy: 0.0 },
  },
  {
    id: 'b2b',
    label: '🏨 Villa & Bisnis',
    weights: OOKLA_ENABLED
      ? { building: 0.20, population: 0.05, trigger: 0.35, internet_gap: 0.05, pln: 0.10, economy: 0.25 }
      : { building: 0.20, population: 0.08, trigger: 0.37, internet_gap: 0.0, pln: 0.10, economy: 0.25 },
  },
  OOKLA_ENABLED
    ? {
        id: 'blankspot',
        label: '📡 Blank Spot',
        weights: { building: 0.20, population: 0.25, trigger: 0.0, internet_gap: 0.45, pln: 0.10, economy: 0.0 },
      }
    : {
        id: 'plncorridor',
        label: '⚡ Jalur PLN Padat',
        weights: { building: 0.30, population: 0.25, trigger: 0.10, internet_gap: 0.0, pln: 0.30, economy: 0.05 },
      },
];

export default function WeightPanel({
  weights,
  onChangeWeights,
  isOpen,
  onClose,
}: WeightPanelProps) {
  const [activeInfo, setActiveInfo] = useState<ComponentInfoItem['id'] | null>(null);

  if (!isOpen) return null;

  const wBuilding = weights.building;
  const wPopulation = weights.population;
  const wTrigger = weights.trigger;
  const wGap = OOKLA_ENABLED ? weights.internet_gap : 0;
  const wPln = weights.pln ?? 0.10;
  const wEconomy = weights.economy ?? 0.10;

  const total = wBuilding + wPopulation + wTrigger + wGap + wPln + wEconomy;
  const norm = total > 0 ? total : 1.0;

  const bPct = Math.round((wBuilding / norm) * 100);
  const pPct = Math.round((wPopulation / norm) * 100);
  const tPct = Math.round((wTrigger / norm) * 100);
  const plnPct = Math.round((wPln / norm) * 100);
  const ecoPct = OOKLA_ENABLED
    ? Math.round((wEconomy / norm) * 100)
    : Math.max(0, 100 - (bPct + pPct + tPct + plnPct));
  const iPct = OOKLA_ENABLED ? Math.max(0, 100 - (bPct + pPct + tPct + plnPct + ecoPct)) : 0;

  const handleSliderChange = (key: keyof ScoringWeights, val: number) => {
    const targetFrac = Math.min(1, Math.max(0, val / 100));
    const currentWeights: Record<keyof ScoringWeights, number> = {
      building: wBuilding,
      population: wPopulation,
      trigger: wTrigger,
      internet_gap: OOKLA_ENABLED ? wGap : 0,
      pln: wPln,
      economy: wEconomy,
    };

    const otherKeys = (Object.keys(currentWeights) as (keyof ScoringWeights)[]).filter(
      (k) => k !== key && (OOKLA_ENABLED || k !== 'internet_gap')
    );
    const otherSum = otherKeys.reduce((acc, k) => acc + currentWeights[k], 0);
    const remaining = Math.max(0, 1 - targetFrac);

    const updated = { ...currentWeights, [key]: targetFrac };
    if (!OOKLA_ENABLED) updated.internet_gap = 0;
    for (const ok of otherKeys) {
      updated[ok] =
        otherSum > 0
          ? Number(((currentWeights[ok] / otherSum) * remaining).toFixed(4))
          : Number((remaining / otherKeys.length).toFixed(4));
    }

    onChangeWeights(updated);
  };

  const handleReset = () => {
    onChangeWeights({ ...DEFAULT_SCORING_WEIGHTS });
  };

  const toggleInfo = (id: ComponentInfoItem['id']) => {
    setActiveInfo((prev) => (prev === id ? null : id));
  };

  const renderSmallInfo = (info: ComponentInfoItem) => (
    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-[10px] text-slate-700 animate-in fade-in duration-150">
      <div className="flex items-center justify-between">
        <span className="font-bold text-slate-900">📌 {info.sourceShort}</span>
        <button
          onClick={() => setActiveInfo(null)}
          className="text-slate-400 hover:text-slate-700"
          aria-label="Tutup"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
      <p className="text-slate-600 leading-snug">{info.description}</p>
      <p className="text-slate-900 font-semibold pt-0.5">
        🎯 Taktik Sales: <span className="font-normal text-slate-700">{info.salesRelevance}</span>
      </p>
    </div>
  );

  return (
    <div className="absolute top-12 sm:top-14 left-3 sm:left-4 z-25 w-80 sm:w-92 max-w-[calc(100vw-1.5rem)] bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 p-3.5 sm:p-4 space-y-3 animate-in fade-in slide-in-from-top-2 duration-200 max-h-[85vh] overflow-y-auto">
      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
        <div className="flex items-center gap-1.5">
          <Sliders className="w-4 h-4 text-cyan-600" />
          <h3 className="text-xs sm:text-sm font-bold text-slate-900">
            Pengaturan Bobot Skor ({OOKLA_ENABLED ? '6' : '5'} Data Layer)
          </h3>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          aria-label="Tutup"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-[10px] sm:text-[11px] text-slate-500 leading-tight">
        Sesuaikan prioritas faktor jualan atau pilih strategi instan di bawah. Ranking dihitung instan 0ms.
      </p>

      {/* Quick 1-Click Strategy Presets */}
      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
        {STRATEGY_PRESETS.map((preset) => {
          const isActive =
            Math.abs(wBuilding - preset.weights.building) < 0.02 &&
            Math.abs(wPopulation - preset.weights.population) < 0.02 &&
            Math.abs(wTrigger - preset.weights.trigger) < 0.02 &&
            Math.abs(wGap - preset.weights.internet_gap) < 0.02;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChangeWeights({ ...preset.weights })}
              className={`px-2 py-1.5 rounded-xl font-bold border text-left transition-all ${
                isActive
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="space-y-2.5">
        {/* 1. Bangunan */}
        <div className="space-y-1">
          <div className="flex justify-between items-center text-xs">
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 text-slate-700 font-semibold text-[11px]">
                <Building2 className="w-3.5 h-3.5 text-blue-600" /> Kepadatan Bangunan
              </span>
              <button
                type="button"
                onClick={() => toggleInfo('building')}
                className={`p-0.5 rounded-full transition-colors ${
                  activeInfo === 'building' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-blue-600'
                }`}
                title="Info Sumber Data"
              >
                <Info className="w-3 h-3" />
              </button>
            </div>
            <span className="font-bold text-blue-700 text-xs">{bPct}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={bPct}
            onChange={(e) => handleSliderChange('building', Number(e.target.value))}
            className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />
          {activeInfo === 'building' && renderSmallInfo(COMPONENT_INFO.building)}
        </div>

        {/* 2. Penduduk */}
        <div className="space-y-1">
          <div className="flex justify-between items-center text-xs">
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 text-slate-700 font-semibold text-[11px]">
                <Users className="w-3.5 h-3.5 text-emerald-600" /> Estimasi Penduduk
              </span>
              <button
                type="button"
                onClick={() => toggleInfo('population')}
                className={`p-0.5 rounded-full transition-colors ${
                  activeInfo === 'population' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-emerald-600'
                }`}
                title="Info Sumber Data"
              >
                <Info className="w-3 h-3" />
              </button>
            </div>
            <span className="font-bold text-emerald-700 text-xs">{pPct}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={pPct}
            onChange={(e) => handleSliderChange('population', Number(e.target.value))}
            className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-600"
          />
          {activeInfo === 'population' && renderSmallInfo(COMPONENT_INFO.population)}
        </div>

        {/* 3. Pemicu Kos & Bisnis */}
        <div className="space-y-1">
          <div className="flex justify-between items-center text-xs">
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 text-slate-700 font-semibold text-[11px]">
                <Flame className="w-3.5 h-3.5 text-orange-600" /> Fasilitas Pemicu Kos
              </span>
              <button
                type="button"
                onClick={() => toggleInfo('trigger')}
                className={`p-0.5 rounded-full transition-colors ${
                  activeInfo === 'trigger' ? 'bg-orange-600 text-white' : 'text-slate-400 hover:text-orange-600'
                }`}
                title="Info Sumber Data"
              >
                <Info className="w-3 h-3" />
              </button>
            </div>
            <span className="font-bold text-orange-700 text-xs">{tPct}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={tPct}
            onChange={(e) => handleSliderChange('trigger', Number(e.target.value))}
            className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-orange-600"
          />
          {activeInfo === 'trigger' && renderSmallInfo(COMPONENT_INFO.trigger)}
        </div>

        {/* 4. Kesiapan Tiang PLN (BARU) */}
        <div className="space-y-1">
          <div className="flex justify-between items-center text-xs">
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 text-slate-700 font-semibold text-[11px]">
                <Zap className="w-3.5 h-3.5 text-cyan-600 fill-cyan-600" /> Kesiapan Tiang PLN
              </span>
              <button
                type="button"
                onClick={() => toggleInfo('pln')}
                className={`p-0.5 rounded-full transition-colors ${
                  activeInfo === 'pln' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-cyan-600'
                }`}
                title="Info Tiang PLN"
              >
                <Info className="w-3 h-3" />
              </button>
            </div>
            <span className="font-bold text-cyan-700 text-xs">{plnPct}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={plnPct}
            onChange={(e) => handleSliderChange('pln', Number(e.target.value))}
            className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-cyan-600"
          />
          {activeInfo === 'pln' && renderSmallInfo(COMPONENT_INFO.pln)}
        </div>

        {/* 5. Daya Beli BPS Bali (BARU) */}
        <div className="space-y-1">
          <div className="flex justify-between items-center text-xs">
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 text-slate-700 font-semibold text-[11px]">
                <Coins className="w-3.5 h-3.5 text-amber-600" /> Daya Beli (BPS Bali)
              </span>
              <button
                type="button"
                onClick={() => toggleInfo('economy')}
                className={`p-0.5 rounded-full transition-colors ${
                  activeInfo === 'economy' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-amber-600'
                }`}
                title="Info Data BPS Bali"
              >
                <Info className="w-3 h-3" />
              </button>
            </div>
            <span className="font-bold text-amber-700 text-xs">{ecoPct}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={ecoPct}
            onChange={(e) => handleSliderChange('economy', Number(e.target.value))}
            className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-600"
          />
          {activeInfo === 'economy' && renderSmallInfo(COMPONENT_INFO.economy)}
        </div>

        {/* 6. Celah Kualitas Internet (hanya tampil jika OOKLA_ENABLED) */}
        {OOKLA_ENABLED && (
          <div className="space-y-1">
            <div className="flex justify-between items-center text-xs">
              <div className="flex items-center gap-1.5">
                <span className="flex items-center gap-1.5 text-slate-700 font-semibold text-[11px]">
                  <Wifi className="w-3.5 h-3.5 text-purple-600" /> Celah Internet (Ookla)
                </span>
                <button
                  type="button"
                  onClick={() => toggleInfo('internet_gap')}
                  className={`p-0.5 rounded-full transition-colors ${
                    activeInfo === 'internet_gap' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-purple-600'
                  }`}
                  title="Info Sumber Data"
                >
                  <Info className="w-3 h-3" />
                </button>
              </div>
              <span className="font-bold text-purple-700 text-xs">{iPct}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={iPct}
              onChange={(e) => handleSliderChange('internet_gap', Number(e.target.value))}
              className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-purple-600"
            />
            {activeInfo === 'internet_gap' && renderSmallInfo(COMPONENT_INFO.internet_gap)}
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
        <span className="text-[10px] text-slate-400">Total Bobot: 100%</span>
        <button
          onClick={handleReset}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          Reset Default
        </button>
      </div>
    </div>
  );
}
