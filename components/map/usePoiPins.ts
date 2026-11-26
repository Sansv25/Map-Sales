import { useCallback, useEffect, useState, type MutableRefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { PlaceItem } from '@/lib/routing';

export function usePoiPins(
  mapRef: MutableRefObject<maplibregl.Map | null>,
  mapLoaded: boolean,
  selectedH3Key: string
) {
  const [poiPlaces, setPoiPlaces] = useState<PlaceItem[]>([]);
  const [totalInArea, setTotalInArea] = useState<number>(0);
  const [loadingPins, setLoadingPins] = useState(false);

  const loadPoiPinsForHexes = useCallback(async (h3List: string[], mapInstance: maplibregl.Map) => {
    if (h3List.length === 0) {
      setPoiPlaces([]);
      setTotalInArea(0);
      const source = mapInstance.getSource('poi-pins') as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData({ type: 'FeatureCollection', features: [] });
      }
      return;
    }

    setLoadingPins(true);
    try {
      const res = await fetch(`/api/places?h3=${encodeURIComponent(h3List.join(','))}`);
      if (!res.ok) throw new Error('Gagal memuat tempat');
      const json = await res.json();
      const places: PlaceItem[] = json.places || [];
      setPoiPlaces(places);
      setTotalInArea(typeof json.total_in_area === 'number' ? json.total_in_area : places.length);

      const pinsGeoJson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: places.map((p) => ({
          type: 'Feature',
          id: p.id,
          geometry: {
            type: 'Point',
            coordinates: [p.lon, p.lat],
          },
          properties: {
            id: p.id,
            name: p.name,
            category: p.category,
            lat: p.lat,
            lon: p.lon,
            phone: p.phone ?? null,
            website: p.website ?? null,
            address: p.address ?? null,
            operating_status: p.operating_status ?? null,
          },
        })),
      };

      const source = mapInstance.getSource('poi-pins') as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData(pinsGeoJson);
      }
    } catch (err) {
      console.error('Error loading POI pins:', err);
    } finally {
      setLoadingPins(false);
    }
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const h3List = selectedH3Key ? selectedH3Key.split(',') : [];
    loadPoiPinsForHexes(h3List, map);
  }, [mapRef, selectedH3Key, mapLoaded, loadPoiPinsForHexes]);

  return { poiPlaces, totalInArea, loadingPins, loadPoiPinsForHexes };
}
