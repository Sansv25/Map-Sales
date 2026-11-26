'use client';

import { useEffect, useRef, useState, useMemo } from 'react';
import * as maplibregl from 'maplibre-gl';
import { CoverageFilter, HexFeatureCollection, HexProperties, ScoringWeights } from '@/lib/types';
import { DEFAULT_SCORING_WEIGHTS } from '@/lib/scoring';
import { PlaceItem, OrderedStop } from '@/lib/routing';
import { showPlacePopup } from './map/placePopup';
import { usePoiPins } from './map/usePoiPins';
import { useRouteLayers } from './map/useRouteLayers';
import { useHexLayers, MAP_STYLES } from './map/useHexLayers';
import { X, Sparkles, Route } from 'lucide-react';

interface MapProps {
  data: HexFeatureCollection | null;
  weights?: ScoringWeights;
  colorStops?: (number | string)[];
  selectedHexes: HexProperties[];
  onToggleSelectHex: (h3Index: string) => void;
  onClearSelection: () => void;
  filteredKabupaten?: string;
  flyToCoords?: [number, number] | null;
  flyToZoom?: number;
  mapStyle?: 'liberty' | 'positron';
  heatmapOpacity?: number;
  coverageFilter?: CoverageFilter;
  showCoverageOverlay?: boolean;
  maxSelected?: number;
  routeGeoJson?: GeoJSON.Feature<GeoJSON.LineString> | null;
  routeStops?: OrderedStop[];
  routeInfo?: { totalDistanceKm: number; estimatedDurationMin: number } | null;
  onClearRoute?: () => void;
  onUserLocationChange?: (coords: { lat: number; lon: number }) => void;
  onMapCenterChange?: (coords: { lat: number; lon: number }) => void;
}

export default function Map({
  data,
  weights = DEFAULT_SCORING_WEIGHTS,
  colorStops,
  selectedHexes,
  onToggleSelectHex,
  onClearSelection,
  filteredKabupaten,
  flyToCoords,
  flyToZoom = 12.5,
  mapStyle = 'liberty',
  heatmapOpacity = 0.65,
  coverageFilter = 'ALL',
  showCoverageOverlay = true,
  maxSelected = 5,
  routeGeoJson = null,
  routeStops = [],
  routeInfo = null,
  onClearRoute,
  onUserLocationChange,
  onMapCenterChange,
}: MapProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const activePopupRef = useRef<maplibregl.Popup | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);

  const selectedH3Indices = useMemo(
    () => selectedHexes.map((h) => h.h3_index),
    [selectedHexes]
  );
  const selectedH3Key = useMemo(() => selectedH3Indices.join(','), [selectedH3Indices]);

  const onToggleSelectHexRef = useRef(onToggleSelectHex);
  const onUserLocationChangeRef = useRef(onUserLocationChange);
  const onMapCenterChangeRef = useRef(onMapCenterChange);

  useEffect(() => {
    onToggleSelectHexRef.current = onToggleSelectHex;
    onUserLocationChangeRef.current = onUserLocationChange;
    onMapCenterChangeRef.current = onMapCenterChange;
  }, [onToggleSelectHex, onUserLocationChange, onMapCenterChange]);

  // Bridges for highlighting places from Sidebar & Search Bar
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const win = window as unknown as {
        __highlightPlace?: (
          lat: number,
          lon: number,
          name: string,
          category: string,
          meta?: Partial<PlaceItem>
        ) => void;
      };

      win.__highlightPlace = (
        lat: number,
        lon: number,
        name: string,
        category: string,
        meta?: Partial<PlaceItem>
      ) => {
        const map = mapRef.current;
        if (!map) return;
        map.flyTo({
          center: [lon, lat],
          zoom: 16.5,
          speed: 1.4,
          essential: true,
        });
        showPlacePopup(
          map,
          {
            id: '',
            name,
            category: category as PlaceItem['category'],
            lat,
            lon,
            phone: meta?.phone,
            website: meta?.website,
            address: meta?.address,
            operating_status: meta?.operating_status,
          },
          activePopupRef
        );
      };
    }
    return () => {
      if (typeof window !== 'undefined') {
        const win = window as unknown as { __highlightPlace?: unknown };
        delete win.__highlightPlace;
      }
    };
  }, []);

  const { poiPlaces, totalInArea, loadingPins, loadPoiPinsForHexes } = usePoiPins(
    mapRef,
    mapLoaded,
    selectedH3Key
  );

  useHexLayers({
    mapRef,
    mapLoaded,
    data,
    filteredKabupaten,
    mapStyle,
    weights,
    colorStops,
    selectedH3Indices,
    selectedH3Key,
    heatmapOpacity,
    coverageFilter,
    showCoverageOverlay,
    routeGeoJson,
    routeStops,
    loadPoiPinsForHexes,
  });

  useRouteLayers(mapRef, mapLoaded, routeGeoJson, routeStops);

  // Initialize MapLibre once
  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;

    maplibregl.setWorkerUrl('/maplibre-gl-worker.js');

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: MAP_STYLES[mapStyle],
      center: [115.1889, -8.4095],
      zoom: 9.2,
      minZoom: 8.0,
      maxZoom: 18,
      maxBounds: [
        [114.1, -9.1],
        [116.0, -7.8],
      ],
      attributionControl: false,
    });

    map.doubleClickZoom.disable();
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');

    const geolocate = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      trackUserLocation: true,
      showAccuracyCircle: true,
    });
    geolocate.on('geolocate', (ev) => {
      if (ev?.coords) {
        onUserLocationChangeRef.current?.({
          lat: ev.coords.latitude,
          lon: ev.coords.longitude,
        });
      }
    });
    map.addControl(geolocate, 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    map.on('load', () => {
      setMapLoaded(true);
      const center = map.getCenter();
      onMapCenterChangeRef.current?.({ lat: center.lat, lon: center.lng });
    });

    map.on('moveend', () => {
      const center = map.getCenter();
      onMapCenterChangeRef.current?.({ lat: center.lat, lon: center.lng });
    });

    for (const layerId of ['hex-fill', 'poi-circle', 'route-stops-badge']) {
      map.on('mouseenter', layerId, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layerId, () => {
        map.getCanvas().style.cursor = '';
      });
    }

    map.on('click', 'hex-fill', (e) => {
      if (!e.features || e.features.length === 0) return;
      const h3Index = e.features[0].properties?.h3_index;
      if (typeof h3Index === 'string' && h3Index.length > 0) {
        onToggleSelectHexRef.current(h3Index);
      }
    });

    map.on('dblclick', 'hex-fill', (e) => {
      if (!e.features || e.features.length === 0) return;
      const feature = e.features[0];
      if (feature.geometry?.type === 'Polygon' && feature.geometry.coordinates?.[0]) {
        const coords = feature.geometry.coordinates[0];
        let sLng = 0;
        let sLat = 0;
        for (const [lng, lat] of coords) {
          sLng += lng;
          sLat += lat;
        }
        map.flyTo({
          center: [sLng / coords.length, sLat / coords.length],
          zoom: 15.2,
          duration: 800,
          essential: true,
        });
      }
    });

    map.on('click', 'poi-circle', (e) => {
      if (!e.features || e.features.length === 0) return;
      const f = e.features[0];
      const p = f.properties as unknown as PlaceItem;
      const coords = (f.geometry as GeoJSON.Point).coordinates;
      showPlacePopup(map, { ...p, lon: coords[0], lat: coords[1] }, activePopupRef);
    });

    map.on('click', 'route-stops-badge', (e) => {
      if (!e.features || e.features.length === 0) return;
      const f = e.features[0];
      const props = f.properties as {
        name: string;
        category: PlaceItem['category'];
        stop_number: number;
        phone?: string | null;
        website?: string | null;
        address?: string | null;
        operating_status?: string | null;
      };
      const coords = (f.geometry as GeoJSON.Point).coordinates;
      showPlacePopup(
        map,
        {
          id: '',
          name: `Stop ${props.stop_number}: ${props.name}`,
          category: props.category,
          lon: coords[0],
          lat: coords[1],
          phone: props.phone,
          website: props.website,
          address: props.address,
          operating_status: props.operating_status,
        },
        activePopupRef
      );
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fly to Area or Place coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !flyToCoords) return;
    map.flyTo({
      center: flyToCoords,
      zoom: flyToZoom,
      speed: 1.4,
      curve: 1.2,
      essential: true,
    });
  }, [flyToCoords, flyToZoom, mapLoaded]);

  return (
    <div className="relative w-full h-full min-h-[400px]">
      <div ref={mapContainer} className="w-full h-full absolute inset-0" />

      {routeGeoJson && routeInfo && (
        <div className="absolute top-16 sm:top-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/95 backdrop-blur-md text-white text-xs shadow-2xl border border-cyan-400/60 animate-in fade-in slide-in-from-top-2 duration-150">
          <Route className="w-4 h-4 text-cyan-400 animate-pulse" />
          <span className="font-semibold">
            Garis Rute Canvassing:{' '}
            <strong className="text-cyan-300 font-bold">{routeStops.length} Stop</strong>{' '}
            ({routeInfo.totalDistanceKm} km, ~{routeInfo.estimatedDurationMin} mnt)
          </span>
          {onClearRoute && (
            <button
              onClick={onClearRoute}
              className="ml-1 px-1.5 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[10px] font-bold text-white transition-colors flex items-center gap-1"
              title="Sembunyikan garis rute"
            >
              <span>Tutup Rute</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {!routeGeoJson && selectedHexes.length > 0 && (
        <div className="absolute top-16 sm:top-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/90 backdrop-blur-md text-white text-xs shadow-xl border border-cyan-400/50 animate-in fade-in slide-in-from-top-2 duration-150">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
          <span className="font-semibold">
            Area Canvassing:{' '}
            <strong className="text-cyan-300 font-bold">{selectedHexes.length}/{maxSelected} Hexagon</strong>{' '}
            ({totalInArea > poiPlaces.length ? `${poiPlaces.length} dari ${totalInArea} Tempat` : `${poiPlaces.length} Tempat Terlihat`})
          </span>
          <button
            onClick={onClearSelection}
            className="ml-1 px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[10px] font-bold text-white transition-colors flex items-center gap-1"
            title="Reset semua pilihan hexagon"
          >
            <span>Reset Pilihan</span>
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {loadingPins && (
        <div className="absolute top-24 sm:top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1 rounded-full bg-white/95 text-slate-700 text-xs shadow-md border border-slate-200">
          <Sparkles className="w-3.5 h-3.5 text-cyan-600 animate-spin" />
          <span>Memuat pin tempat usaha ({selectedHexes.length} hexagon)...</span>
        </div>
      )}
    </div>
  );
}
