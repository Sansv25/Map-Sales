import { NextRequest, NextResponse } from 'next/server';
import {
  PlaceItem,
  OrderedStop,
  RouteResponse,
  haversineKm,
  orderStopsOptimally,
  buildScheduleWindows,
} from '@/lib/routing';

export type { PlaceItem, OrderedStop, RouteResponse };

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawPlaces: PlaceItem[] = body.places || [];
    const startLocation: { lat: number; lon: number } | null = body.startLocation || null;
    const maxStops = Math.min(20, Math.max(2, Number(body.maxStops) || 15));

    if (!Array.isArray(rawPlaces) || rawPlaces.length === 0) {
      return NextResponse.json({ error: 'Daftar tempat tidak boleh kosong' }, { status: 400 });
    }

    // Validate coordinates to protect OSRM URL formatting
    const validPlaces = rawPlaces.filter(
      (p) =>
        p &&
        typeof p.lat === 'number' &&
        typeof p.lon === 'number' &&
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lon)
    );

    if (validPlaces.length === 0) {
      return NextResponse.json({ error: 'Koordinat tempat tidak valid' }, { status: 400 });
    }

    // 1. Optimize route order across all hexagons & categories using NN + 2-opt
    const ordered = orderStopsOptimally(validPlaces, maxStops, startLocation);

    let orderedStops: OrderedStop[] = ordered.map((p, idx) => ({
      ...p,
      stopNumber: idx + 1,
    }));

    if (orderedStops.length === 1) {
      orderedStops = buildScheduleWindows(orderedStops);
      return NextResponse.json({
        success: true,
        orderedStops,
        routeGeoJson: {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [[orderedStops[0].lon, orderedStops[0].lat]],
          },
          properties: {},
        },
        totalDistanceKm: 0,
        estimatedDurationMin: 0,
        usedFallback: false,
        totalPoolCount: validPlaces.length,
      });
    }

    // 2. Query OSRM Public Routing Machine for street geometry and leg-by-leg metrics
    const coordString = orderedStops.map((p) => `${p.lon},${p.lat}`).join(';');
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordString}?overview=full&geometries=geojson&steps=false`;

    let routeCoordinates: [number, number][] = [];
    let totalDistanceKm = 0;
    let estimatedDurationMin = 0;
    let usedFallback = false;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);

      const osrmRes = await fetch(osrmUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MapSalesBali/2.0)' },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (osrmRes.ok) {
        const osrmData = await osrmRes.json();
        if (osrmData.routes && osrmData.routes.length > 0) {
          const r = osrmData.routes[0];
          routeCoordinates = r.geometry.coordinates;
          totalDistanceKm = Math.round((r.distance / 1000) * 10) / 10;
          estimatedDurationMin = Math.max(1, Math.round(r.duration / 60));

          if (Array.isArray(r.legs)) {
            for (let i = 0; i < r.legs.length && i + 1 < orderedStops.length; i++) {
              const leg = r.legs[i];
              orderedStops[i + 1].legDistanceKm = Math.round((leg.distance / 1000) * 100) / 100;
              orderedStops[i + 1].legDurationMin = Math.max(1, Math.round(leg.duration / 60));
            }
          }
        }
      }
    } catch (fetchErr) {
      console.warn('OSRM route fetch timed out or failed, using straight-line fallback:', fetchErr);
    }

    // Fallback if OSRM unavailable
    if (routeCoordinates.length === 0) {
      usedFallback = true;
      routeCoordinates = orderedStops.map((p) => [p.lon, p.lat]);
      let dist = 0;
      for (let i = 0; i < orderedStops.length - 1; i++) {
        const legKm = haversineKm(
          orderedStops[i].lat,
          orderedStops[i].lon,
          orderedStops[i + 1].lat,
          orderedStops[i + 1].lon
        );
        orderedStops[i + 1].legDistanceKm = Math.round(legKm * 100) / 100;
        orderedStops[i + 1].legDurationMin = Math.max(2, Math.round(legKm * 3.5));
        dist += legKm;
      }
      totalDistanceKm = Math.round(dist * 10) / 10;
      estimatedDurationMin = Math.max(1, Math.round(totalDistanceKm * 3.5));
    }

    orderedStops = buildScheduleWindows(orderedStops);

    const routeGeoJson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: routeCoordinates,
      },
      properties: {
        totalDistanceKm,
        estimatedDurationMin,
        stopsCount: orderedStops.length,
        usedFallback,
      },
    };

    const responseData: RouteResponse = {
      success: true,
      orderedStops,
      routeGeoJson,
      totalDistanceKm,
      estimatedDurationMin,
      usedFallback,
      totalPoolCount: validPlaces.length,
    };

    return NextResponse.json(responseData, {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    console.error('Route API Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal membuat rute' },
      { status: 500 }
    );
  }
}
