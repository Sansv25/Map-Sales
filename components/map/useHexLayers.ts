import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { CoverageFilter, HexFeatureCollection, ScoringWeights } from '@/lib/types';
import type { OrderedStop } from '@/lib/routing';
import { fillColorExpression } from '@/lib/scoreExpression';

export const MAP_STYLES = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  positron: 'https://tiles.openfreemap.org/styles/positron',
};

function buildFillColorExpr(
  weights: ScoringWeights,
  colorStops: (number | string)[] | undefined,
  coverageFilter: CoverageFilter
): maplibregl.ExpressionSpecification {
  if (coverageFilter === 'sitac_issue') {
    return [
      'case',
      ['==', ['coalesce', ['get', 'iconnet_status'], 'uncovered'], 'sitac_issue'],
      '#9333ea',
      '#e2e8f0',
    ];
  }
  return fillColorExpression(weights, colorStops);
}

function buildFillOpacityExpr(
  isSelectedExpr: maplibregl.ExpressionSpecification,
  hasSelected: boolean,
  heatmapOpacity: number,
  coverageFilter: CoverageFilter
): maplibregl.ExpressionSpecification {
  const dimmedOpacity = hasSelected ? 0.14 : heatmapOpacity;
  const statusExpr: maplibregl.ExpressionSpecification = [
    'coalesce',
    ['get', 'iconnet_status'],
    'uncovered',
  ];
  if (coverageFilter === 'rfs') {
    return [
      'case',
      isSelectedExpr,
      0.0,
      ['==', ['get', 'excluded'], true],
      0.04,
      ['==', statusExpr, 'rfs'],
      dimmedOpacity,
      0.06,
    ];
  }
  if (coverageFilter === 'sitac_issue') {
    // Highlight all SITAC issue hexagons vividly in purple even if low-density/peripheral
    return [
      'case',
      isSelectedExpr,
      0.0,
      ['==', statusExpr, 'sitac_issue'],
      0.85,
      0.04,
    ];
  }
  if (coverageFilter === 'uncovered') {
    return [
      'case',
      isSelectedExpr,
      0.0,
      ['==', ['get', 'excluded'], true],
      0.06,
      ['in', ['get', 'iconnet_status'], ['literal', ['uncovered', 'fat_only']]],
      dimmedOpacity,
      0.06,
    ];
  }
  return [
    'case',
    isSelectedExpr,
    0.0,
    ['==', ['get', 'excluded'], true],
    0.15,
    hasSelected ? 0.18 : heatmapOpacity,
  ];
}

function buildCoverageOutlineOpacityExpr(
  isSelectedExpr: maplibregl.ExpressionSpecification,
  showCoverageOverlay: boolean,
  coverageFilter: CoverageFilter
): number | maplibregl.ExpressionSpecification {
  if (!showCoverageOverlay && coverageFilter === 'ALL') {
    return 0;
  }
  const statusExpr: maplibregl.ExpressionSpecification = [
    'coalesce',
    ['get', 'iconnet_status'],
    'uncovered',
  ];
  if (coverageFilter === 'rfs') {
    return ['case', isSelectedExpr, 0.0, ['==', statusExpr, 'rfs'], 0.9, 0.0];
  }
  if (coverageFilter === 'sitac_issue') {
    return ['case', isSelectedExpr, 0.0, ['==', statusExpr, 'sitac_issue'], 0.95, 0.0];
  }
  if (coverageFilter === 'uncovered') {
    return ['case', isSelectedExpr, 0.0, ['==', statusExpr, 'fat_only'], 0.8, 0.0];
  }
  return [
    'case',
    isSelectedExpr,
    0.0,
    ['in', statusExpr, ['literal', ['rfs', 'sitac_issue', 'fat_only']]],
    0.85,
    0.0,
  ];
}

interface UseHexLayersParams {
  mapRef: MutableRefObject<maplibregl.Map | null>;
  mapLoaded: boolean;
  data: HexFeatureCollection | null;
  filteredKabupaten?: string;
  mapStyle: 'liberty' | 'positron';
  weights: ScoringWeights;
  colorStops?: (number | string)[];
  selectedH3Indices: string[];
  selectedH3Key: string;
  heatmapOpacity: number;
  coverageFilter: CoverageFilter;
  showCoverageOverlay: boolean;
  routeGeoJson: GeoJSON.Feature<GeoJSON.LineString> | null;
  routeStops: OrderedStop[];
  loadPoiPinsForHexes: (h3List: string[], mapInstance: maplibregl.Map) => Promise<void>;
}

export function useHexLayers({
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
}: UseHexLayersParams) {
  const weightsRef = useRef(weights);
  const colorStopsRef = useRef(colorStops);
  const selectedH3Ref = useRef(selectedH3Indices);
  const heatmapOpacityRef = useRef(heatmapOpacity);
  const coverageFilterRef = useRef(coverageFilter);
  const showCoverageOverlayRef = useRef(showCoverageOverlay);
  const routeGeoJsonRef = useRef(routeGeoJson);
  const routeStopsRef = useRef(routeStops);

  useEffect(() => {
    weightsRef.current = weights;
    colorStopsRef.current = colorStops;
    selectedH3Ref.current = selectedH3Indices;
    heatmapOpacityRef.current = heatmapOpacity;
    coverageFilterRef.current = coverageFilter;
    showCoverageOverlayRef.current = showCoverageOverlay;
    routeGeoJsonRef.current = routeGeoJson;
    routeStopsRef.current = routeStops;
  }, [weights, colorStops, selectedH3Indices, heatmapOpacity, coverageFilter, showCoverageOverlay, routeGeoJson, routeStops]);

  const addSourcesAndLayers = useCallback((map: maplibregl.Map, currentGeoJson: GeoJSON.FeatureCollection) => {
    const activeH3 = selectedH3Ref.current;
    const opacity = heatmapOpacityRef.current;
    const activeCovFilter = coverageFilterRef.current;
    const activeCovOverlay = showCoverageOverlayRef.current;
    const activeRouteGeoJson = routeGeoJsonRef.current;
    const activeStops = routeStopsRef.current;

    if (!map.getSource('bali-hexes')) {
      map.addSource('bali-hexes', { type: 'geojson', data: currentGeoJson, generateId: true });
    }
    if (!map.getSource('poi-pins')) {
      map.addSource('poi-pins', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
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
      map.addSource('route-stops', { type: 'geojson', data: stopsGeoJson });
    }

    const isSelectedExpr: maplibregl.ExpressionSpecification =
      activeH3.length > 0 ? ['in', ['get', 'h3_index'], ['literal', activeH3]] : ['==', 1, 0];

    if (!map.getLayer('hex-fill')) {
      map.addLayer({
        id: 'hex-fill',
        type: 'fill',
        source: 'bali-hexes',
        paint: {
          'fill-color': buildFillColorExpr(
            weightsRef.current,
            colorStopsRef.current,
            activeCovFilter
          ),
          'fill-opacity': buildFillOpacityExpr(
            isSelectedExpr,
            activeH3.length > 0,
            opacity,
            activeCovFilter
          ),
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
          'line-opacity': ['case', isSelectedExpr, 0.0, activeH3.length > 0, 0.18, 0.4],
        },
      });
    }

    if (!map.getLayer('hex-coverage-outline')) {
      map.addLayer({
        id: 'hex-coverage-outline',
        type: 'line',
        source: 'bali-hexes',
        paint: {
          'line-color': [
            'match',
            ['coalesce', ['get', 'iconnet_status'], 'uncovered'],
            'rfs', '#059669',
            'sitac_issue', '#6b21a8',
            'fat_only', '#0284c7',
            'rgba(0,0,0,0)',
          ],
          'line-width': [
            'match',
            ['coalesce', ['get', 'iconnet_status'], 'uncovered'],
            'sitac_issue', 3.2,
            'rfs', 1.6,
            'fat_only', 1.8,
            0,
          ],
          'line-opacity': buildCoverageOutlineOpacityExpr(
            isSelectedExpr,
            activeCovOverlay,
            activeCovFilter
          ),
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
          'circle-color': ['case', ['==', ['get', 'stop_number'], 1], '#10b981', '#2563eb'],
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
  }, [mapRef, mapStyle, data, filteredKabupaten, mapLoaded, addSourcesAndLayers, loadPoiPinsForHexes]);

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
  }, [mapRef, mapLoaded, data, filteredKabupaten, addSourcesAndLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getLayer('hex-fill')) return;

    const h3List = selectedH3Key ? selectedH3Key.split(',') : [];
    const isSelectedExpr: maplibregl.ExpressionSpecification =
      h3List.length > 0 ? ['in', ['get', 'h3_index'], ['literal', h3List]] : ['==', 1, 0];

    map.setPaintProperty(
      'hex-fill',
      'fill-opacity',
      buildFillOpacityExpr(isSelectedExpr, h3List.length > 0, heatmapOpacity, coverageFilter)
    );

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
        0.14,
        coverageFilter !== 'ALL' ? 0.15 : 0.4,
      ]);
    }

    if (map.getLayer('hex-coverage-outline')) {
      map.setPaintProperty(
        'hex-coverage-outline',
        'line-opacity',
        buildCoverageOutlineOpacityExpr(isSelectedExpr, showCoverageOverlay, coverageFilter)
      );
    }
  }, [mapRef, selectedH3Key, heatmapOpacity, coverageFilter, showCoverageOverlay, mapLoaded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getLayer('hex-fill')) return;
    map.setPaintProperty(
      'hex-fill',
      'fill-color',
      buildFillColorExpr(weights, colorStops, coverageFilter)
    );
  }, [mapRef, weights, colorStops, coverageFilter, mapLoaded]);
}
