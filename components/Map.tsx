'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as maplibregl from 'maplibre-gl';
import { HexFeatureCollection, HexProperties, ScoringWeights } from '@/lib/types';
import { DEFAULT_SCORING_WEIGHTS } from '@/lib/scoring';
import { fillColorExpression } from '@/lib/scoreExpression';
import { PlaceItem, OrderedStop, escapeHtml, sanitizeTelHref, getSafeHttpUrl } from '@/lib/routing';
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
  maxSelected?: number;
  routeGeoJson?: GeoJSON.Feature<GeoJSON.LineString> | null;
  routeStops?: OrderedStop[];
  routeInfo?: { totalDistanceKm: number; estimatedDurationMin: number } | null;
  onClearRoute?: () => void;
  onUserLocationChange?: (coords: { lat: number; lon: number }) => void;
  onMapCenterChange?: (coords: { lat: number; lon: number }) => void;
}

const MAP_STYLES = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  positron: 'https://tiles.openfreemap.org/styles/positron',
};

const CATEGORY_MAP: Record<string, { label: string; badge: string; need: string }> = {
  hotel: { label: 'Hotel / Villa / Resort', badge: '#e11d48', need: 'Paket 50–100 Mbps (WiFi Tamu & CCTV)' },
  kuliner: { label: 'Kafe / Ruko / Resto', badge: '#ea580c', need: 'Paket 35–50 Mbps (Kasir POS, QRIS & Tamu)' },
  kantor: { label: 'Perkantoran / Bisnis', badge: '#d97706', need: 'Paket 50–100 Mbps (Operasional & WFH)' },
  kampus: { label: 'Kampus / Akademi', badge: '#4f46e5', need: 'Paket 100 Mbps (Lab Komputer & Mahasiswa)' },
  sekolah: { label: 'Sekolah (SD–SMK)', badge: '#2563eb', need: 'Paket 50–100 Mbps (Lab & Tata Usaha)' },
};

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

  // Places across all selected hexagons
  const [poiPlaces, setPoiPlaces] = useState<PlaceItem[]>([]);
  const [totalInArea, setTotalInArea] = useState<number>(0);
  const [loadingPins, setLoadingPins] = useState(false);

  const selectedH3Indices = useMemo(
    () => selectedHexes.map((h) => h.h3_index),
    [selectedHexes]
  );
  const selectedH3Key = useMemo(() => selectedH3Indices.join(','), [selectedH3Indices]);

  // Refs kept synced inside useEffect so React Compiler rules stay satisfied
  const weightsRef = useRef(weights);
  const colorStopsRef = useRef(colorStops);
  const onToggleSelectHexRef = useRef(onToggleSelectHex);
  const onUserLocationChangeRef = useRef(onUserLocationChange);
  const onMapCenterChangeRef = useRef(onMapCenterChange);
  const selectedH3Ref = useRef(selectedH3Indices);
  const heatmapOpacityRef = useRef(heatmapOpacity);
  const routeGeoJsonRef = useRef(routeGeoJson);
  const routeStopsRef = useRef(routeStops);

  useEffect(() => {
    weightsRef.current = weights;
    colorStopsRef.current = colorStops;
    onToggleSelectHexRef.current = onToggleSelectHex;
    onUserLocationChangeRef.current = onUserLocationChange;
    onMapCenterChangeRef.current = onMapCenterChange;
    selectedH3Ref.current = selectedH3Indices;
    heatmapOpacityRef.current = heatmapOpacity;
    routeGeoJsonRef.current = routeGeoJson;
    routeStopsRef.current = routeStops;
  }, [weights, colorStops, onToggleSelectHex, onUserLocationChange, onMapCenterChange, selectedH3Indices, heatmapOpacity, routeGeoJson, routeStops]);

  // Show Rich Popup on Map for a POI place (HTML-escaped to prevent XSS from external OSM/Overture names)
  const showPlacePopup = useCallback((map: maplibregl.Map, p: PlaceItem) => {
    if (activePopupRef.current) {
      activePopupRef.current.remove();
    }

    const catInfo = CATEGORY_MAP[p.category] || {
      label: 'Usaha / Komersial',
      badge: '#64748b',
      need: 'Paket Broadband ICONNET',
    };
    const safeName = escapeHtml(p.name);
    const safeLat = Number(p.lat);
    const safeLon = Number(p.lon);
    const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${safeLat},${safeLon}`)}`;
    const telHref = sanitizeTelHref(p.phone);
    const safeWeb = getSafeHttpUrl(p.website);
    const safePhoneDisplay = p.phone ? escapeHtml(p.phone) : null;
    const safeAddr = p.address ? escapeHtml(p.address) : null;
    const isTempClosed = p.operating_status === 'temporarily_closed';

    const tempClosedBadge = isTempClosed
      ? `<span style="display:inline-block; font-size:10px; font-weight:bold; color:#92400e; background:#fef3c7; border:1px solid #fcd34d; padding:2px 6px; border-radius:5px; margin-left:4px; margin-bottom:5px;">Tutup sementara</span>`
      : '';

    const addrHtml = safeAddr
      ? `<div style="font-size:10px; color:#475569; margin-bottom:5px; line-height:1.3;">📍 ${safeAddr}</div>`
      : '';

    const contactParts: string[] = [];
    if (safePhoneDisplay && telHref) {
      contactParts.push(
        `<a href="${escapeHtml(telHref)}" style="display:inline-flex; align-items:center; gap:3px; font-size:10px; font-weight:600; color:#0f766e; background:#f0fdfa; border:1px solid #99f6e4; padding:3px 6px; border-radius:5px; text-decoration:none;">📞 ${safePhoneDisplay}</a>`
      );
    } else if (safePhoneDisplay) {
      contactParts.push(
        `<span style="display:inline-block; font-size:10px; color:#334155;">📞 ${safePhoneDisplay}</span>`
      );
    }
    if (safeWeb) {
      contactParts.push(
        `<a href="${escapeHtml(safeWeb)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:3px; font-size:10px; font-weight:600; color:#1d4ed8; background:#eff6ff; border:1px solid #bfdbfe; padding:3px 6px; border-radius:5px; text-decoration:none;">🌐 Situs Web</a>`
      );
    }
    const contactHtml =
      contactParts.length > 0
        ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:7px;">${contactParts.join('')}</div>`
        : '';

    const popup = new maplibregl.Popup({ offset: 14, maxWidth: '295px', closeButton: true })
      .setLngLat([safeLon, safeLat])
      .setHTML(`
        <div style="font-family: system-ui, sans-serif; padding: 4px;">
          <div>
            <span style="display:inline-block; font-size:10px; font-weight:bold; color:white; background:${catInfo.badge}; padding:2px 7px; border-radius:5px; margin-bottom:5px;">
              ${escapeHtml(catInfo.label)}
            </span>
            ${tempClosedBadge}
          </div>
          <h4 style="margin:2px 0 6px 0; font-size:13px; font-weight:800; color:#0f172a; line-height:1.25;">
            ${safeName}
          </h4>
          ${addrHtml}
          ${contactHtml}
          <div style="font-size:11px; color:#334155; background:#f8fafc; border:1px solid #e2e8f0; border-radius:7px; padding:6px; margin-bottom:9px; line-height:1.35;">
            <strong style="color:#0f172a;">Rekomendasi Paket:</strong><br/>
            ${escapeHtml(catInfo.need)}
          </div>
          <div>
            <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="width:100%; box-sizing:border-box; display:inline-flex; align-items:center; justify-content:center; gap:5px; font-size:11px; font-weight:bold; color:white; background:#2563eb; padding:7px 10px; border-radius:8px; text-decoration:none; text-align:center;">
              📍 Rute Google Maps
            </a>
          </div>
        </div>
      `)
      .addTo(map);

    activePopupRef.current = popup;
  }, []);

  // Global window bridge for highlighting places from Sidebar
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
        showPlacePopup(map, {
          id: '',
          name,
          category: category as PlaceItem['category'],
          lat,
          lon,
          phone: meta?.phone,
          website: meta?.website,
          address: meta?.address,
          operating_status: meta?.operating_status,
        });
      };
    }
    return () => {
      if (typeof window !== 'undefined') {
        const win = window as unknown as {
          __highlightPlace?: unknown;
        };
        delete win.__highlightPlace;
      }
    };
  }, [showPlacePopup]);

  // Load POI pins for all selected hexagons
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

  // Helper to add GeoJSON sources & styling layers cleanly (uses refs so never stale on style switch)
  const addSourcesAndLayers = useCallback((map: maplibregl.Map, currentGeoJson: GeoJSON.FeatureCollection) => {
    const activeH3 = selectedH3Ref.current;
    const opacity = heatmapOpacityRef.current;
    const activeRouteGeoJson = routeGeoJsonRef.current;
    const activeStops = routeStopsRef.current;

    if (!map.getSource('bali-hexes')) {
      map.addSource('bali-hexes', {
        type: 'geojson',
        data: currentGeoJson,
        generateId: true,
      });
    }

    if (!map.getSource('poi-pins')) {
      map.addSource('poi-pins', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!map.getSource('canvassing-route')) {
      map.addSource('canvassing-route', {
        type: 'geojson',
        data: activeRouteGeoJson || { type: 'FeatureCollection', features: [] },
      });
    }

    if (!map.getSource('route-stops')) {
      const stopsGeoJson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: activeStops.map((s) => ({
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
      map.addSource('route-stops', {
        type: 'geojson',
        data: stopsGeoJson,
      });
    }

    const isSelectedExpr: maplibregl.ExpressionSpecification =
      activeH3.length > 0
        ? ['in', ['get', 'h3_index'], ['literal', activeH3]]
        : ['==', 1, 0];

    if (!map.getLayer('hex-fill')) {
      map.addLayer({
        id: 'hex-fill',
        type: 'fill',
        source: 'bali-hexes',
        paint: {
          'fill-color': fillColorExpression(weightsRef.current, colorStopsRef.current),
          'fill-opacity': [
            'case',
            isSelectedExpr,
            0.0,
            ['==', ['get', 'excluded'], true],
            0.15,
            activeH3.length > 0 ? 0.18 : opacity,
          ],
        },
      });
    }

    if (!map.getLayer('hex-borders')) {
      map.addLayer({
        id: 'hex-borders',
        type: 'line',
        source: 'bali-hexes',
        paint: {
          'line-color': '#475569',
          'line-width': 0.7,
          'line-opacity': [
            'case',
            isSelectedExpr,
            0.0,
            activeH3.length > 0,
            0.18,
            0.4,
          ],
        },
      });
    }

    if (!map.getLayer('hex-highlight')) {
      map.addLayer({
        id: 'hex-highlight',
        type: 'line',
        source: 'bali-hexes',
        paint: {
          'line-color': '#0284c7',
          'line-width': 3.2,
          'line-opacity': ['case', isSelectedExpr, 1.0, 0.0],
        },
      });
    }

    if (!map.getLayer('route-line-casing')) {
      map.addLayer({
        id: 'route-line-casing',
        type: 'line',
        source: 'canvassing-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#38bdf8', 'line-width': 8, 'line-opacity': 0.6 },
      });
    }

    if (!map.getLayer('route-line-core')) {
      map.addLayer({
        id: 'route-line-core',
        type: 'line',
        source: 'canvassing-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#1d4ed8', 'line-width': 4.5, 'line-opacity': 0.95 },
      });
    }

    if (!map.getLayer('poi-circle-glow')) {
      map.addLayer({
        id: 'poi-circle-glow',
        type: 'circle',
        source: 'poi-pins',
        paint: { 'circle-radius': 11, 'circle-color': '#ffffff', 'circle-opacity': 0.85 },
      });
    }

    if (!map.getLayer('poi-circle')) {
      map.addLayer({
        id: 'poi-circle',
        type: 'circle',
        source: 'poi-pins',
        paint: {
          'circle-radius': 7.5,
          'circle-color': [
            'match',
            ['get', 'category'],
            'hotel', '#e11d48',
            'kuliner', '#ea580c',
            'kantor', '#d97706',
            'kampus', '#4f46e5',
            'sekolah', '#2563eb',
            '#64748b',
          ],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    if (!map.getLayer('route-stops-badge')) {
      map.addLayer({
        id: 'route-stops-badge',
        type: 'circle',
        source: 'route-stops',
        paint: {
          'circle-radius': 11,
          'circle-color': [
            'case',
            ['==', ['get', 'stop_number'], 1],
            '#10b981',
            '#2563eb',
          ],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    if (!map.getLayer('route-stops-numbers')) {
      map.addLayer({
        id: 'route-stops-numbers',
        type: 'symbol',
        source: 'route-stops',
        layout: {
          'text-field': ['to-string', ['get', 'stop_number']],
          'text-size': 11,
          'text-anchor': 'center',
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#ffffff' },
      });
    }

    if (!map.getLayer('poi-labels')) {
      map.addLayer({
        id: 'poi-labels',
        type: 'symbol',
        source: 'poi-pins',
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 11,
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
          'text-max-width': 13,
        },
        paint: {
          'text-color': '#0f172a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 3.0,
          'text-halo-blur': 0.5,
        },
      });
    }
  }, []);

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

    // Register cursors once (works across layer removals/re-additions)
    for (const layerId of ['hex-fill', 'poi-circle', 'route-stops-badge']) {
      map.on('mouseenter', layerId, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layerId, () => {
        map.getCanvas().style.cursor = '';
      });
    }

    // CLICK: Toggle selection of hexagon by H3 ID using ref so closure stays fresh
    map.on('click', 'hex-fill', (e) => {
      if (!e.features || e.features.length === 0) return;
      const h3Index = e.features[0].properties?.h3_index;
      if (typeof h3Index === 'string' && h3Index.length > 0) {
        onToggleSelectHexRef.current(h3Index);
      }
    });

    // DOUBLE CLICK: Zoom in to street level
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

    // CLICK ON POI PIN: Open Rich Popup
    map.on('click', 'poi-circle', (e) => {
      if (!e.features || e.features.length === 0) return;
      const f = e.features[0];
      const p = f.properties as unknown as PlaceItem;
      const coords = (f.geometry as GeoJSON.Point).coordinates;
      showPlacePopup(map, { ...p, lon: coords[0], lat: coords[1] });
    });

    // CLICK ON ROUTE STOP BADGE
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
      showPlacePopup(map, {
        id: '',
        name: `Stop ${props.stop_number}: ${props.name}`,
        category: props.category,
        lon: coords[0],
        lat: coords[1],
        phone: props.phone,
        website: props.website,
        address: props.address,
        operating_status: props.operating_status,
      });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPlacePopup]);

  // Track previous mapStyle to only call setStyle when basemap actually changes
  const prevMapStyleRef = useRef(mapStyle);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || prevMapStyleRef.current === mapStyle) return;
    prevMapStyleRef.current = mapStyle;

    map.setStyle(MAP_STYLES[mapStyle]);
    map.once('style.load', () => {
      if (data) {
        let displayFeatures = data.features;
        if (filteredKabupaten && filteredKabupaten !== 'ALL') {
          displayFeatures = data.features.filter((f) => f.properties.kabupaten === filteredKabupaten);
        }
        addSourcesAndLayers(map, { type: 'FeatureCollection', features: displayFeatures });
        loadPoiPinsForHexes(selectedH3Ref.current, map);
      }
    });
  }, [mapStyle, data, filteredKabupaten, mapLoaded, addSourcesAndLayers, loadPoiPinsForHexes]);

  // Update Data and Layers when data or filteredKabupaten changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !data) return;

    let displayFeatures = data.features;
    if (filteredKabupaten && filteredKabupaten !== 'ALL') {
      displayFeatures = data.features.filter((f) => f.properties.kabupaten === filteredKabupaten);
    }

    const currentGeoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: displayFeatures,
    };

    const source = map.getSource('bali-hexes') as maplibregl.GeoJSONSource | undefined;
    if (!source) {
      addSourcesAndLayers(map, currentGeoJson);
    } else {
      source.setData(currentGeoJson);
    }
  }, [mapLoaded, data, filteredKabupaten, addSourcesAndLayers]);

  // Load POI pins whenever selected hexagons change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const h3List = selectedH3Key ? selectedH3Key.split(',') : [];
    loadPoiPinsForHexes(h3List, map);
  }, [selectedH3Key, mapLoaded, loadPoiPinsForHexes]);

  // Sync Canvassing Route Line & Stops Data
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
  }, [routeGeoJson, routeStops, mapLoaded]);

  // Sync Paint Properties for Multi-selected Hexagons
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getLayer('hex-fill')) return;

    const h3List = selectedH3Key ? selectedH3Key.split(',') : [];
    const isSelectedExpr: maplibregl.ExpressionSpecification =
      h3List.length > 0
        ? ['in', ['get', 'h3_index'], ['literal', h3List]]
        : ['==', 1, 0];

    map.setPaintProperty('hex-fill', 'fill-opacity', [
      'case',
      isSelectedExpr,
      0.0,
      ['==', ['get', 'excluded'], true],
      0.15,
      h3List.length > 0 ? 0.18 : heatmapOpacity,
    ]);

    if (map.getLayer('hex-highlight')) {
      map.setPaintProperty('hex-highlight', 'line-opacity', ['case', isSelectedExpr, 1.0, 0.0]);
      map.setPaintProperty('hex-highlight', 'line-width', 3.2);
    }

    if (map.getLayer('hex-borders')) {
      map.setPaintProperty('hex-borders', 'line-opacity', [
        'case',
        isSelectedExpr,
        0.0,
        h3List.length > 0,
        0.18,
        0.4,
      ]);
    }
  }, [selectedH3Key, heatmapOpacity, mapLoaded]);

  // Update fill-color dynamically via GPU paint expression when slider weights or quantile stops change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getLayer('hex-fill')) return;
    map.setPaintProperty('hex-fill', 'fill-color', fillColorExpression(weights, colorStops));
  }, [weights, colorStops, mapLoaded]);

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

      {/* 1. Canvassing Route Active Banner */}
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

      {/* 2. Sleek Multi-Selection Canvassing Status Banner */}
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

      {/* Loading Pins Indicator */}
      {loadingPins && (
        <div className="absolute top-24 sm:top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1 rounded-full bg-white/95 text-slate-700 text-xs shadow-md border border-slate-200">
          <Sparkles className="w-3.5 h-3.5 text-cyan-600 animate-spin" />
          <span>Memuat pin tempat usaha ({selectedHexes.length} hexagon)...</span>
        </div>
      )}
    </div>
  );
}
