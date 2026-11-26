import type { ExpressionSpecification } from 'maplibre-gl';
import type { ScoringWeights } from './types';
import { OOKLA_ENABLED } from './scoring';

export const SCORE_COLOR_STOPS: (number | string)[] = [
  20, '#10b981',
  35, '#84cc16',
  50, '#eab308',
  65, '#f97316',
  78, '#ea580c',
  88, '#dc2626',
  95, '#991b1b',
];

/**
 * Builds a MapLibre GPU expression that evaluates the weighted 0-100 opportunity score
 * dynamically in shaders without calling geojsonSource.setData().
 */
export function scoreExpression(w: ScoringWeights): ExpressionSpecification {
  const wGap = OOKLA_ENABLED ? w.internet_gap : 0;
  const wp = w.pln ?? 0;
  const we = w.economy ?? 0;
  const total = w.building + w.population + w.trigger + wGap + wp + we || 1;

  return [
    '*',
    100,
    [
      '/',
      [
        '+',
        ['*', ['to-number', ['get', 'c_building'], 0], w.building],
        ['*', ['to-number', ['get', 'c_population'], 0], w.population],
        ['*', ['to-number', ['get', 'c_trigger'], 0], w.trigger],
        ['*', ['to-number', ['get', 'c_internet_gap'], 0.5], wGap],
        ['*', ['to-number', ['get', 'c_pln'], 0.5], wp],
        ['*', ['to-number', ['get', 'c_economy'], 0.5], we],
      ],
      total,
    ],
  ];
}

/**
 * Builds a complete MapLibre fill-color expression using scoreExpression(weights)
 * and quantile-calibrated color stops.
 */
export function fillColorExpression(
  w: ScoringWeights,
  colorStops: (number | string)[] = SCORE_COLOR_STOPS
): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'excluded'], true],
    '#cbd5e1',
    ['interpolate', ['linear'], scoreExpression(w), ...colorStops],
  ] as ExpressionSpecification;
}
