// lib/routing.ts
// Pure spatial routing helpers: Haversine distance, multi-hex candidate sampling,
// Nearest-Neighbor + 2-opt TSP tour optimization, and HTML escaping utilities.

export interface PlaceItem {
  id: string;
  h3_index?: string;
  name: string;
  category: 'hotel' | 'kuliner' | 'kantor' | 'sekolah' | 'kampus';
  lat: number;
  lon: number;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  confidence?: number | null;
  operating_status?: string | null;
}

export interface OrderedStop extends PlaceItem {
  stopNumber: number;
  estimatedArrival?: string;
  timeWindow?: string;
  legDistanceKm?: number;
  legDurationMin?: number;
}

export interface RouteResponse {
  success: boolean;
  orderedStops: OrderedStop[];
  routeGeoJson: GeoJSON.Feature<GeoJSON.LineString>;
  totalDistanceKm: number;
  estimatedDurationMin: number;
  usedFallback?: boolean;
  totalPoolCount?: number;
}

/**
 * Great-circle Haversine distance between two WGS84 coordinates in kilometers.
 */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Selects up to `maxStops` candidates distributed cleanly across all represented
 * hexagons and business categories, prioritizing higher Overture confidence within each bucket.
 */
export function selectDiverseCandidates(places: PlaceItem[], maxStops = 15): PlaceItem[] {
  if (places.length <= maxStops) return [...places];

  // Group into buckets keyed by `h3_index|category`
  const buckets = new Map<string, PlaceItem[]>();
  for (const p of places) {
    const key = `${p.h3_index || 'default'}|${p.category}`;
    const list = buckets.get(key);
    if (list) list.push(p);
    else buckets.set(key, [p]);
  }

  for (const list of buckets.values()) {
    list.sort((a, b) => (b.confidence ?? -1) - (a.confidence ?? -1));
  }

  const keys = Array.from(buckets.keys());
  const selected: PlaceItem[] = [];
  const usedIds = new Set<string>();
  let round = 0;

  while (selected.length < maxStops) {
    let addedInRound = false;
    for (const k of keys) {
      const list = buckets.get(k)!;
      if (round < list.length) {
        const candidate = list[round];
        if (!usedIds.has(candidate.id)) {
          selected.push(candidate);
          usedIds.add(candidate.id);
          addedInRound = true;
          if (selected.length >= maxStops) break;
        }
      }
    }
    if (!addedInRound) break;
    round++;
  }

  return selected;
}

/**
 * Computes total path distance for a given sequence of places.
 */
export function totalPathDistanceKm(stops: PlaceItem[]): number {
  let total = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    total += haversineKm(stops[i].lat, stops[i].lon, stops[i + 1].lat, stops[i + 1].lon);
  }
  return total;
}

/**
 * Orders canvassing stops using Nearest-Neighbor followed by 2-Opt local search
 * to eliminate zigzagging / crossing paths. Honors optional GPS startLocation.
 */
export function orderStopsOptimally(
  places: PlaceItem[],
  maxStops = 15,
  startLocation?: { lat: number; lon: number } | null
): PlaceItem[] {
  const candidates = selectDiverseCandidates(places, maxStops);
  if (candidates.length <= 2) return candidates;

  // Choose start stop: nearest to sales rep GPS if available, otherwise northwesternmost point
  let startIdx = 0;
  if (
    startLocation &&
    Number.isFinite(startLocation.lat) &&
    Number.isFinite(startLocation.lon)
  ) {
    let bestDist = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const d = haversineKm(startLocation.lat, startLocation.lon, candidates[i].lat, candidates[i].lon);
      if (d < bestDist) {
        bestDist = d;
        startIdx = i;
      }
    }
  } else {
    let bestScore = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const score = candidates[i].lat - candidates[i].lon * 0.5;
      if (score > bestScore) {
        bestScore = score;
        startIdx = i;
      }
    }
  }

  // 1. Greedy Nearest-Neighbor initial tour
  const unvisited = [...candidates];
  const tour: PlaceItem[] = [];
  let current = unvisited.splice(startIdx, 1)[0];
  tour.push(current);

  while (unvisited.length > 0) {
    let nearestIdx = 0;
    let minD = Infinity;
    for (let i = 0; i < unvisited.length; i++) {
      const d = haversineKm(current.lat, current.lon, unvisited[i].lat, unvisited[i].lon);
      if (d < minD) {
        minD = d;
        nearestIdx = i;
      }
    }
    current = unvisited.splice(nearestIdx, 1)[0];
    tour.push(current);
  }

  // 2. 2-Opt open-path refinement (keeps Stop #1 fixed)
  let improved = true;
  let iterations = 0;
  const n = tour.length;

  while (improved && iterations < 50) {
    improved = false;
    iterations++;
    for (let i = 1; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const before =
          haversineKm(tour[i - 1].lat, tour[i - 1].lon, tour[i].lat, tour[i].lon) +
          (j + 1 < n ? haversineKm(tour[j].lat, tour[j].lon, tour[j + 1].lat, tour[j + 1].lon) : 0);
        const after =
          haversineKm(tour[i - 1].lat, tour[i - 1].lon, tour[j].lat, tour[j].lon) +
          (j + 1 < n ? haversineKm(tour[i].lat, tour[i].lon, tour[j + 1].lat, tour[j + 1].lon) : 0);

        if (after + 1e-6 < before) {
          // Reverse sub-segment [i..j]
          let left = i;
          let right = j;
          while (left < right) {
            const tmp = tour[left];
            tour[left] = tour[right];
            tour[right] = tmp;
            left++;
            right--;
          }
          improved = true;
        }
      }
    }
  }

  return tour;
}

/**
 * Formats visit time windows starting at 09:00 with realistic 25-minute visits
 * plus travel buffer based on OSRM/estimated leg duration.
 */
export function buildScheduleWindows(stops: OrderedStop[]): OrderedStop[] {
  let currentMinutes = 9 * 60; // 09:00

  const formatTime = (mins: number) => {
    const h = Math.floor(mins / 60) % 24;
    const m = Math.round(mins % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  return stops.map((stop, idx) => {
    if (idx > 0) {
      const travel = Math.max(5, Math.min(30, stop.legDurationMin ?? 8));
      currentMinutes += travel;
      // Midday lunch pause if crossing 12:15
      if (currentMinutes >= 12 * 60 + 15 && currentMinutes < 13 * 60) {
        currentMinutes = 13 * 60;
      }
    }

    const startStr = formatTime(currentMinutes);
    const visitEnd = currentMinutes + 25;
    const endStr = formatTime(visitEnd);
    currentMinutes = visitEnd;

    return {
      ...stop,
      estimatedArrival: startStr,
      timeWindow: `${startStr} - ${endStr}`,
    };
  });
}

/**
 * Escapes HTML special characters to prevent XSS when injecting strings into popup templates.
 */
export function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitizes a phone number into a safe `tel:` href keeping only `+` and digits.
 */
export function sanitizeTelHref(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = String(phone).replace(/[^\d+]/g, '');
  const digits = cleaned.replace(/\D/g, '');
  return digits.length >= 3 ? `tel:${cleaned}` : null;
}

/**
 * Validates that a website URL is strictly http:// or https:// without HTML/script breakout characters.
 */
export function getSafeHttpUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  if (/["'<>\\\s]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Builds a single multi-stop Google Maps Directions URL (origin -> waypoints -> destination)
 * so sales reps can open Turn-by-Turn navigation in one tap on mobile.
 * Caps intermediate waypoints cleanly at 9 (up to 11 stops total per URL).
 */
export function buildGoogleMapsMultiStopUrl(
  stops: PlaceItem[],
  startLocation?: { lat: number; lon: number } | null
): { url: string; includedCount: number } {
  if (stops.length === 0) {
    return { url: 'https://www.google.com/maps', includedCount: 0 };
  }

  if (stops.length === 1) {
    const s = stops[0];
    const dest = `${s.lat},${s.lon}`;
    const originParam =
      startLocation && Number.isFinite(startLocation.lat) && Number.isFinite(startLocation.lon)
        ? `&origin=${encodeURIComponent(`${startLocation.lat},${startLocation.lon}`)}`
        : '';
    return {
      url: `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(dest)}&travelmode=driving`,
      includedCount: 1,
    };
  }

  const hasStartGps =
    Boolean(startLocation) &&
    Number.isFinite(startLocation!.lat) &&
    Number.isFinite(startLocation!.lon);

  const maxStops = hasStartGps ? 10 : 11;
  const subset = stops.slice(0, maxStops);

  const origin = hasStartGps
    ? `${startLocation!.lat},${startLocation!.lon}`
    : `${subset[0].lat},${subset[0].lon}`;
  const destination = `${subset[subset.length - 1].lat},${subset[subset.length - 1].lon}`;

  const waypointSlice = hasStartGps ? subset.slice(0, -1) : subset.slice(1, -1);
  const waypointsParam =
    waypointSlice.length > 0
      ? `&waypoints=${encodeURIComponent(waypointSlice.map((p) => `${p.lat},${p.lon}`).join('|'))}`
      : '';

  return {
    url: `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}${waypointsParam}&travelmode=driving`,
    includedCount: subset.length,
  };
}

/**
 * Formats an active canvassing route as a concise WhatsApp-ready daily itinerary checklist.
 */
export function formatRouteWhatsAppSummary(
  stops: OrderedStop[],
  info: { totalDistanceKm: number; estimatedDurationMin: number },
  areaLabel: string
): string {
  const header = `*Rute Canvassing ICONNET Bali*\nArea: ${areaLabel || 'Bali'}\nTotal: ${stops.length} Stop | ${info.totalDistanceKm} km (~${info.estimatedDurationMin} menit berkendara)\n`;
  const lines = stops.map((s) => {
    const legStr = s.legDistanceKm !== undefined ? ` (+${s.legDistanceKm} km)` : '';
    const windowStr = s.timeWindow ? `[${s.timeWindow}] ` : '';
    const cleanPhone = s.phone ? String(s.phone).replace(/[\r\n]+/g, ' ').trim() : '';
    const safeWeb = getSafeHttpUrl(s.website);
    const contactParts: string[] = [];
    if (cleanPhone) contactParts.push(`Tel: ${cleanPhone}`);
    if (safeWeb) contactParts.push(`Web: ${safeWeb}`);
    const contactLine = contactParts.length > 0 ? `\n   ${contactParts.join(' | ')}` : '';
    return `${s.stopNumber}. ${windowStr}*${s.name}* (${s.category})${legStr}${contactLine}\n   https://maps.google.com/?q=${s.lat},${s.lon}`;
  });
  return `${header}\n${lines.join('\n')}`;
}

