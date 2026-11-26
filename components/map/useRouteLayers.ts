import { useEffect, type MutableRefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { OrderedStop } from '@/lib/routing';

export function useRouteLayers(
  mapRef: MutableRefObject<maplibregl.Map | null>,
  mapLoaded: boolean,
  routeGeoJson: GeoJSON.Feature<GeoJSON.LineString> | null,
  routeStops: OrderedStop[]
) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    const routeSource = map.getSource('canvassing-route') as maplibregl.GeoJSONSource | undefined;
    if (routeSource) {
      routeSource.setData(routeGeoJson || { type: 'FeatureCollection', features: [] });
    }

    const stopsSource = map.getSource('route-stops') as maplibregl.GeoJSONSource | undefined;
    if (stopsSource) {
      const stopsGeoJson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: routeStops.map((s) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
          properties: {
            stop_number: s.stopNumber,
            name: s.name,
            category: s.category,
            time_window: s.timeWindow,
            phone: s.phone ?? null,
            website: s.website ?? null,
            address: s.address ?? null,
            operating_status: s.operating_status ?? null,
          },
        })),
      };
      stopsSource.setData(stopsGeoJson);
    }

    if (routeGeoJson && routeGeoJson.geometry?.coordinates?.length > 1) {
      const coords = routeGeoJson.geometry.coordinates;
      let minLng = 180;
      let minLat = 90;
      let maxLng = -180;
      let maxLat = -90;
      for (const [lng, lat] of coords) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      if (minLng < maxLng) {
        map.fitBounds([[minLng, minLat], [maxLng, maxLat]], { padding: 60, duration: 900 });
      }
    }
  }, [mapRef, routeGeoJson, routeStops, mapLoaded]);
}
