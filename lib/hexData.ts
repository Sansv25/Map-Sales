import { cellToBoundary } from 'h3-js';
import type { HexFeature, HexFeatureCollection, IconnetCoverageStatus, TriggerBreakdown } from './types';

export type CompactHexRow = [
  string, // 0: h3_index
  string | null, // 1: kabupaten
  string | null, // 2: kecamatan
  number, // 3: building_count
  number, // 4: population
  number, // 5: trigger_count
  TriggerBreakdown, // 6: trigger_breakdown
  number | null, // 7: ookla_avg_down_kbps
  boolean, // 8: ookla_missing
  number, // 9: c_building
  number, // 10: c_population
  number, // 11: c_trigger
  number, // 12: c_internet_gap
  number, // 13: c_pln
  number, // 14: c_economy
  number, // 15: pln_infra_count
  number, // 16: bps_spending
  boolean, // 17: excluded
  number?, // 18: rfs_pct
  number?, // 19: sitac_pct
  number?, // 20: fat_count
  IconnetCoverageStatus? // 21: iconnet_status
];

export interface CompactHexPayload {
  v: 1 | 2;
  updated_at: string | null;
  rows: CompactHexRow[];
}

/**
 * Reconstructs a full GeoJSON FeatureCollection on the client using H3 cell indices,
 * avoiding sending redundant polygon geometry arrays over the network.
 */
export function compactToFeatureCollection(p: CompactHexPayload): HexFeatureCollection {
  const features: HexFeature[] = p.rows.map((r) => ({
    type: 'Feature',
    id: r[0],
    geometry: {
      type: 'Polygon',
      // formatAsGeoJson=true in h3-js v4 returns closed [lng, lat] polygon rings
      coordinates: [cellToBoundary(r[0], true)],
    },
    properties: {
      h3_index: r[0],
      kabupaten: r[1],
      kecamatan: r[2],
      desa: null,
      building_count: r[3],
      population: r[4],
      trigger_count: r[5],
      trigger_breakdown: r[6],
      ookla_avg_down_kbps: r[7],
      ookla_missing: r[8],
      c_building: r[9],
      c_population: r[10],
      c_trigger: r[11],
      c_internet_gap: r[12],
      c_pln: r[13],
      c_economy: r[14],
      pln_infra_count: r[15],
      bps_spending: r[16],
      excluded: r[17],
      rfs_pct: typeof r[18] === 'number' ? r[18] : 0,
      sitac_pct: typeof r[19] === 'number' ? r[19] : 0,
      fat_count: typeof r[20] === 'number' ? r[20] : 0,
      iconnet_status: (r[21] as IconnetCoverageStatus | undefined) ?? 'uncovered',
      updated_at: p.updated_at ?? undefined,
    },
  }));

  return { type: 'FeatureCollection', features };
}
