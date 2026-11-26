// lib/scoring.ts
// Pure client-side scoring functions, ranking aggregations, and color scales

import type { CoverageFilter, HexFeature, ScoringWeights } from './types';

export const OOKLA_ENABLED = process.env.NEXT_PUBLIC_ENABLE_OOKLA === 'true';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  building: 0.25,
  population: 0.20,
  trigger: 0.20,
  internet_gap: OOKLA_ENABLED ? 0.15 : 0,
  pln: 0.10,
  economy: 0.10,
};

/**
 * Calculates weighted opportunity score [0.0 - 100.0] for a hexagon.
 * Normalizes weights to sum to 1.0. Supports 6 comprehensive data dimensions.
 */
export function calculateHexScore(
  props: {
    c_building: number;
    c_population: number;
    c_trigger: number;
    c_internet_gap: number;
    c_pln?: number;
    c_economy?: number;
    excluded?: boolean;
  },
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): number {
  if (props.excluded) return 0;

  const wBuilding = weights.building;
  const wPop = weights.population;
  const wTrigger = weights.trigger;
  const wGap = weights.internet_gap;
  const wPln = weights.pln ?? 0;
  const wEco = weights.economy ?? 0;

  const totalWeight = wBuilding + wPop + wTrigger + wGap + wPln + wEco;
  const wNorm = totalWeight > 0 ? totalWeight : 1.0;

  const cPln = props.c_pln ?? 0.5;
  const cEco = props.c_economy ?? 0.5;

  const raw =
    (props.c_building * wBuilding +
      props.c_population * wPop +
      props.c_trigger * wTrigger +
      props.c_internet_gap * wGap +
      cPln * wPln +
      cEco * wEco) /
    wNorm;

  return Math.round(raw * 1000) / 10; // e.g. 89.4
}

export type RankingSortMode = 'avg' | 'hot' | 'hotPop';

export interface AreaRankingItem {
  rank: number;
  kecamatan: string;
  kabupaten: string;
  avgScore: number;
  maxScore: number;
  hotHexCount: number;
  hotPopulation: number;
  hexCount: number;
  rfsHexCount: number;
  sitacHexCount: number;
  uncoveredHexCount: number;
  buildingCount: number;
  population: number;
  triggerCount: number;
  avgSpeedMbps: number | null;
  summaryReason: string;
  centerLng: number;
  centerLat: number;
}

/**
 * Aggregates non-excluded hexagons by Kecamatan, computes weighted rankings and template-based summaries.
 * Supports hotspot count ('hot'), population inside hotspots ('hotPop'), avg score ('avg'),
 * and optional internal ICONNET coverage filtering ('ALL' | 'rfs' | 'uncovered' | 'sitac_issue').
 */
export function calculateAreaRankings(
  features: HexFeature[],
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
  filterKabupaten?: string,
  sortBy: RankingSortMode = 'hot',
  hotThreshold?: number,
  coverageFilter: CoverageFilter = 'ALL'
): AreaRankingItem[] {
  const resolvedHotThreshold =
    typeof hotThreshold === 'number' && Number.isFinite(hotThreshold)
      ? hotThreshold
      : (() => {
          const activeScores = features
            .filter((f) => !f.properties.excluded)
            .map((f) => calculateHexScore(f.properties, weights))
            .sort((a, b) => a - b);
          return quantile(activeScores, 0.9);
        })();

  interface GroupAcc {
    kecamatan: string;
    kabupaten: string;
    scores: number[];
    hotHexCount: number;
    hotPopulation: number;
    rfsHexCount: number;
    sitacHexCount: number;
    uncoveredHexCount: number;
    buildings: number;
    population: number;
    triggers: number;
    speeds: number[];
    plnCount: number;
    triggerCounts: { kampus: number; sekolah: number; kantor: number; hotel: number; kuliner: number };
    lngSum: number;
    latSum: number;
    count: number;
  }

  const groups: { [key: string]: GroupAcc } = {};

  for (const f of features) {
    const p = f.properties;
    // Excluded hexagons are omitted from area rankings per PRD rule
    if (p.excluded) continue;
    if (filterKabupaten && filterKabupaten !== 'ALL' && p.kabupaten !== filterKabupaten) continue;

    const status = p.iconnet_status ?? 'uncovered';
    if (coverageFilter === 'rfs' && status !== 'rfs') continue;
    if (coverageFilter === 'sitac_issue' && status !== 'sitac_issue') continue;
    if (coverageFilter === 'uncovered' && status !== 'uncovered' && status !== 'fat_only') continue;

    const kec = p.kecamatan || 'Lainnya';
    const kab = p.kabupaten || 'Bali';
    const key = `${kab}___${kec}`;

    if (!groups[key]) {
      groups[key] = {
        kecamatan: kec,
        kabupaten: kab,
        scores: [],
        hotHexCount: 0,
        hotPopulation: 0,
        rfsHexCount: 0,
        sitacHexCount: 0,
        uncoveredHexCount: 0,
        buildings: 0,
        population: 0,
        triggers: 0,
        speeds: [],
        plnCount: 0,
        triggerCounts: { kampus: 0, sekolah: 0, kantor: 0, hotel: 0, kuliner: 0 },
        lngSum: 0,
        latSum: 0,
        count: 0,
      };
    }

    const currentScore = calculateHexScore(p, weights);
    groups[key].scores.push(currentScore);
    if (currentScore >= resolvedHotThreshold) {
      groups[key].hotHexCount += 1;
      groups[key].hotPopulation += p.population || 0;
    }
    if (status === 'rfs') {
      groups[key].rfsHexCount += 1;
    } else if (status === 'sitac_issue') {
      groups[key].sitacHexCount += 1;
    } else {
      groups[key].uncoveredHexCount += 1;
    }
    groups[key].buildings += p.building_count || 0;
    groups[key].population += p.population || 0;
    groups[key].triggers += p.trigger_count || 0;
    groups[key].plnCount += p.pln_infra_count || 0;

    if (!p.ookla_missing && p.ookla_avg_down_kbps) {
      groups[key].speeds.push(p.ookla_avg_down_kbps / 1000);
    }

    // Accumulate trigger breakdown
    const tb = typeof p.trigger_breakdown === 'string'
      ? JSON.parse(p.trigger_breakdown)
      : (p.trigger_breakdown || {});
    groups[key].triggerCounts.kampus += tb.kampus || 0;
    groups[key].triggerCounts.sekolah += tb.sekolah || 0;
    groups[key].triggerCounts.kantor += tb.kantor || 0;
    groups[key].triggerCounts.hotel += tb.hotel || 0;
    groups[key].triggerCounts.kuliner += tb.kuliner || 0;

    // Centroid from coordinates
    if (f.geometry?.coordinates?.[0]?.[0]) {
      const coords = f.geometry.coordinates[0];
      let hLng = 0;
      let hLat = 0;
      for (const pt of coords) {
        hLng += pt[0];
        hLat += pt[1];
      }
      groups[key].lngSum += hLng / coords.length;
      groups[key].latSum += hLat / coords.length;
    }
    groups[key].count += 1;
  }

  // Convert to array
  const items: AreaRankingItem[] = Object.values(groups).map((g) => {
    const avgScore = Math.round((g.scores.reduce((a, b) => a + b, 0) / g.scores.length) * 10) / 10;
    const maxScore = Math.round(Math.max(...g.scores) * 10) / 10;
    const avgSpeed = g.speeds.length > 0
      ? Math.round((g.speeds.reduce((a, b) => a + b, 0) / g.speeds.length) * 10) / 10
      : null;

    // Concise template-based reason in Indonesian
    const reasons: string[] = [];
    const tc = g.triggerCounts;
    const eduCount = tc.kampus + tc.sekolah;

    if (tc.kampus > 0) {
      reasons.push(`${tc.kampus} kampus perguruan tinggi`);
    } else if (eduCount > 0) {
      reasons.push(`${eduCount} sekolah`);
    }

    if (tc.kantor > 0) {
      reasons.push(`${tc.kantor} perkantoran`);
    }
    if (tc.hotel > 5) {
      reasons.push(`${tc.hotel} penginapan/villa`);
    }

    if (g.plnCount > 10) {
      reasons.push(`jalur tiang PLN padat`);
    }

    if (OOKLA_ENABLED) {
      if (avgSpeed !== null) {
        reasons.push(`internet rata-rata ${avgSpeed} Mbps`);
      } else {
        reasons.push(`minim jaringan Speedtest`);
      }
    }

    const summaryReason = reasons.length > 0
      ? reasons.slice(0, 3).join(', ')
      : `${g.buildings.toLocaleString('id-ID')} bangunan, ${Math.round(g.population).toLocaleString('id-ID')} penduduk`;

    return {
      rank: 0,
      kecamatan: g.kecamatan,
      kabupaten: g.kabupaten,
      avgScore,
      maxScore,
      hotHexCount: g.hotHexCount,
      hotPopulation: Math.round(g.hotPopulation),
      hexCount: g.count,
      rfsHexCount: g.rfsHexCount,
      sitacHexCount: g.sitacHexCount,
      uncoveredHexCount: g.uncoveredHexCount,
      buildingCount: g.buildings,
      population: Math.round(g.population),
      triggerCount: g.triggers,
      avgSpeedMbps: avgSpeed,
      summaryReason,
      centerLng: g.count > 0 ? g.lngSum / g.count : 115.1889,
      centerLat: g.count > 0 ? g.latSum / g.count : -8.4095,
    };
  });

  // Sort according to active ranking mode
  items.sort((a, b) => {
    if (sortBy === 'hot') {
      return b.hotHexCount - a.hotHexCount || b.avgScore - a.avgScore;
    }
    if (sortBy === 'hotPop') {
      return b.hotPopulation - a.hotPopulation || b.hotHexCount - a.hotHexCount || b.avgScore - a.avgScore;
    }
    return b.avgScore - a.avgScore || b.hotHexCount - a.hotHexCount;
  });

  // Assign 1-based ranks
  items.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return items;
}

/**
 * Computes the q-th quantile [0, 1] over a sorted ascending numeric array.
 */
export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const clamped = Math.min(1, Math.max(0, q));
  const pos = (sorted.length - 1) * clamped;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export interface ScoreThresholds {
  p50: number;
  p80: number;
  p95: number;
  stops: (number | string)[];
}

const DEFAULT_COLOR_STOPS: (number | string)[] = [
  20, '#10b981',
  35, '#84cc16',
  50, '#eab308',
  65, '#f97316',
  78, '#ea580c',
  88, '#dc2626',
  95, '#991b1b',
];

const PALETTE_COLORS = [
  '#10b981',
  '#84cc16',
  '#eab308',
  '#f97316',
  '#ea580c',
  '#dc2626',
  '#991b1b',
] as const;

/**
 * Computes strictly ascending quantile-based thresholds and 7 MapLibre color stops
 * from active hexagon scores so tier badges and map hues remain meaningful after normalization shifts.
 */
export function computeScoreThresholds(activeScores: number[]): ScoreThresholds {
  const sorted = activeScores.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (sorted.length === 0) {
    return { p50: 50, p80: 65, p95: 80, stops: [...DEFAULT_COLOR_STOPS] };
  }

  const rawStopQs = [0.10, 0.25, 0.50, 0.65, 0.80, 0.95, 0.99];
  const rawVals = rawStopQs.map((q) => Math.round(quantile(sorted, q) * 10) / 10);

  // Enforce strict monotonicity required by MapLibre interpolate expressions
  for (let i = 1; i < rawVals.length; i++) {
    if (rawVals[i] <= rawVals[i - 1]) {
      rawVals[i] = Math.round((rawVals[i - 1] + 0.1) * 10) / 10;
    }
  }

  const stops: (number | string)[] = [];
  for (let i = 0; i < rawVals.length; i++) {
    stops.push(rawVals[i], PALETTE_COLORS[i]);
  }

  return {
    p50: rawVals[2],
    p80: rawVals[4],
    p95: rawVals[5],
    stops,
  };
}

/**
 * Colorblind-safe sequential color palette for Opportunity Scores (YlOrRd / Amber to Red)
 */
export function getScoreColor(
  score: number,
  excluded: boolean = false,
  thresholds?: ScoreThresholds
): string {
  if (excluded) {
    return '#cbd5e1'; // slate-300
  }
  const stops = thresholds?.stops ?? DEFAULT_COLOR_STOPS;
  for (let i = stops.length - 2; i >= 0; i -= 2) {
    const val = Number(stops[i]);
    const color = String(stops[i + 1]);
    if (score >= val) return color;
  }
  return String(stops[1] ?? '#10b981');
}

/**
 * Returns descriptive quantile-based classification in Indonesian
 */
export function getScoreBadge(
  score: number,
  excluded: boolean = false,
  thresholds?: ScoreThresholds
): { label: string; bg: string; text: string } {
  if (excluded) {
    return { label: 'Di Luar Target (<10 bgn)', bg: 'bg-slate-100', text: 'text-slate-500' };
  }
  const p95 = thresholds?.p95 ?? 80;
  const p80 = thresholds?.p80 ?? 65;
  const p50 = thresholds?.p50 ?? 50;

  if (score >= p95) {
    return { label: 'Sangat Tinggi (P1)', bg: 'bg-red-100', text: 'text-red-700' };
  }
  if (score >= p80) {
    return { label: 'Tinggi (P2)', bg: 'bg-orange-100', text: 'text-orange-700' };
  }
  if (score >= p50) {
    return { label: 'Sedang (P3)', bg: 'bg-amber-100', text: 'text-amber-800' };
  }
  return { label: 'Rendah', bg: 'bg-emerald-100', text: 'text-emerald-700' };
}
