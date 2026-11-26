// lib/types.ts
// Strict TypeScript types matching Supabase hex_scores schema and GeoJSON structure

export interface TriggerBreakdown {
  kampus: number;
  sekolah: number;
  kantor: number;
  hotel: number;
  kuliner: number;
  [key: string]: number;
}

export interface HexProperties {
  h3_index: string;
  kabupaten: string | null;
  kecamatan: string | null;
  desa: string | null;
  building_count: number;
  population: number;
  trigger_count: number;
  trigger_breakdown: TriggerBreakdown;
  ookla_avg_down_kbps: number | null;
  ookla_missing: boolean;
  c_building: number;
  c_population: number;
  c_trigger: number;
  c_internet_gap: number;
  pln_infra_count?: number;
  cell_tower_count?: number;
  bps_spending?: number;
  c_pln?: number;
  c_economy?: number;
  rfs_pct?: number;
  sitac_pct?: number;
  fat_count?: number;
  iconnet_status?: IconnetCoverageStatus;
  excluded: boolean;
  updated_at?: string;
  score?: number; // Calculated dynamically on client
}

export type IconnetCoverageStatus = 'rfs' | 'sitac_issue' | 'fat_only' | 'uncovered';
export type CoverageFilter = 'ALL' | 'rfs' | 'uncovered' | 'sitac_issue';

export interface HexGeometry {
  type: 'Polygon';
  coordinates: [number, number][][];
}

export interface HexFeature {
  type: 'Feature';
  id: string;
  geometry: HexGeometry;
  properties: HexProperties;
}

export interface HexFeatureCollection {
  type: 'FeatureCollection';
  features: HexFeature[];
}

export interface ScoringWeights {
  building: number;
  population: number;
  trigger: number;
  internet_gap: number;
  pln?: number;
  economy?: number;
}

export interface AreaRank {
  name: string;
  kabupaten: string;
  kecamatan: string;
  desa?: string;
  avgScore: number;
  maxScore: number;
  hexCount: number;
  summaryReason: string;
  topTriggers: string[];
}
