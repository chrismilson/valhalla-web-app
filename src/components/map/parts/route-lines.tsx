import { useMemo } from 'react';
import { Source, Layer } from 'react-map-gl/maplibre';
import type {
  ExpressionSpecification,
  LineLayerSpecification,
} from 'maplibre-gl';
import { useDirectionsStore } from '@/stores/directions-store';
import { routeObjects } from '../constants';
import { parseTripModeSegments } from '@/utils/valhalla';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import type {
  ParsedDirectionsGeometry,
  Summary,
  Trip,
} from '@/components/types';

// One feature per run of same-travel-mode maneuvers, so each mode can be
// styled independently (see the layer specs below). The active route carries
// its color and draws opaque; inactive ones fade to half opacity.
const buildRouteFeatures = (
  trip: Trip | undefined,
  fallbackCoords: number[][],
  routeIndex: number,
  summary: Summary,
  activeRouteIndex: number
): Feature<LineString>[] => {
  const segments = trip?.legs?.length
    ? parseTripModeSegments({ trip })
    : [{ travelMode: 'drive', coordinates: fallbackCoords }];
  const isActive = routeIndex === activeRouteIndex;

  return segments.map((segment) => ({
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: segment.coordinates.map((c) => [c[1] ?? 0, c[0] ?? 0]),
    },
    properties: {
      color: isActive ? routeObjects.color : routeObjects.inactiveColor,
      routeIndex,
      summary,
      travelMode: segment.travelMode,
      isActive,
    },
  }));
};

// Active routes draw at full opacity, inactive ones fade to half.
const LINE_OPACITY: ExpressionSpecification = [
  'case',
  ['get', 'isActive'],
  1,
  0.5,
];
// Patterned styles thicken with zoom (dash lengths are multiples of the line
// width, so they scale with it automatically).
const PATTERN_WIDTH: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  10,
  4,
  16,
  8,
];
const CORE_WIDTH: ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  10,
  1.5,
  16,
  3,
];

const OUTLINE_LAYER: LineLayerSpecification = {
  id: 'routes-outline',
  type: 'line',
  source: 'routes',
  paint: {
    'line-color': '#FFF',
    'line-width': 10,
    'line-opacity': 1,
  },
};

const SOLID_LINE_LAYER: LineLayerSpecification = {
  id: 'routes-line',
  type: 'line',
  source: 'routes',
  // Driving (and anything without a known travel mode): the classic solid
  // line.
  filter: [
    '!',
    ['in', ['get', 'travelMode'], ['literal', ['walk', 'transit', 'bicycle']]],
  ],
  paint: {
    'line-color': ['get', 'color'],
    'line-width': 5,
    'line-opacity': LINE_OPACITY,
  },
};

const WALK_LAYER: LineLayerSpecification = {
  id: 'routes-walk',
  type: 'line',
  source: 'routes',
  // Walking: a line of round dots.
  filter: ['==', ['get', 'travelMode'], 'walk'],
  layout: { 'line-cap': 'round' },
  paint: {
    'line-color': ['get', 'color'],
    'line-width': 5,
    'line-opacity': LINE_OPACITY,
    'line-dasharray': [0.1, 1.8],
  },
};

const TRANSIT_BED_LAYER: LineLayerSpecification = {
  id: 'routes-transit-bed',
  type: 'line',
  source: 'routes',
  // Transit: railway style — a wide dashed "sleepers" bed with solid white
  // rails on top.
  filter: ['==', ['get', 'travelMode'], 'transit'],
  paint: {
    'line-color': ['get', 'color'],
    'line-width': PATTERN_WIDTH,
    'line-opacity': LINE_OPACITY,
    'line-dasharray': [1, 3],
  },
};

const TRANSIT_RAILS_LAYER: LineLayerSpecification = {
  id: 'routes-transit-rails',
  type: 'line',
  source: 'routes',
  filter: ['==', ['get', 'travelMode'], 'transit'],
  paint: {
    'line-color': '#FFF',
    'line-width': CORE_WIDTH,
    'line-opacity': LINE_OPACITY,
  },
};

const BICYCLE_BED_LAYER: LineLayerSpecification = {
  id: 'routes-bicycle-bed',
  type: 'line',
  source: 'routes',
  // Cycling: tyre-tread style — chunky dashed blocks with a white groove
  // running through them.
  filter: ['==', ['get', 'travelMode'], 'bicycle'],
  paint: {
    'line-color': ['get', 'color'],
    'line-width': PATTERN_WIDTH,
    'line-opacity': LINE_OPACITY,
    'line-dasharray': [1.5, 1],
  },
};

const BICYCLE_CORE_LAYER: LineLayerSpecification = {
  id: 'routes-bicycle-core',
  type: 'line',
  source: 'routes',
  filter: ['==', ['get', 'travelMode'], 'bicycle'],
  paint: {
    'line-color': '#FFF',
    'line-width': CORE_WIDTH,
    'line-opacity': LINE_OPACITY,
  },
};

const HIT_TARGET_LAYER: LineLayerSpecification = {
  id: 'routes-hit-target',
  type: 'line',
  source: 'routes',
  // Transparent wide line on top — used purely as a hit target so hover and
  // click trigger when the cursor is near the route. ~5px of extra padding
  // on each side of the visible 5px stroke.
  paint: {
    'line-color': '#000',
    'line-width': 15,
    'line-opacity': 0,
  },
};

const ROUTE_LAYERS: LineLayerSpecification[] = [
  OUTLINE_LAYER,
  SOLID_LINE_LAYER,
  WALK_LAYER,
  TRANSIT_BED_LAYER,
  TRANSIT_RAILS_LAYER,
  BICYCLE_BED_LAYER,
  BICYCLE_CORE_LAYER,
  HIT_TARGET_LAYER,
];

export function RouteLines() {
  const directionResults = useDirectionsStore((state) => state.results);
  const directionsSuccessful = useDirectionsStore((state) => state.successful);
  const activeRouteIndex = useDirectionsStore(
    (state) => state.activeRouteIndex
  );

  const data = useMemo(() => {
    if (!directionResults.data || !directionsSuccessful) return null;

    const hasNoData = Object.keys(directionResults.data).length === 0;
    if (hasNoData) return null;

    const response = directionResults.data;
    const showRoutes = directionResults.show || {};
    const features: Feature<LineString>[] = [];

    if (response.alternates) {
      response.alternates.forEach((alternate, i) => {
        if (!showRoutes[i + 1]) return;
        const alternateResponse = alternate! as ParsedDirectionsGeometry;

        features.push(
          ...buildRouteFeatures(
            alternateResponse.trip,
            alternateResponse.decodedGeometry,
            i + 1,
            alternateResponse.trip.summary,
            activeRouteIndex
          )
        );
      });
    }

    if (showRoutes[0] !== false) {
      features.push(
        ...buildRouteFeatures(
          response.trip,
          response.decodedGeometry,
          0,
          response.trip.summary,
          activeRouteIndex
        )
      );
    }

    // Sort so active route renders last (on top)
    features.sort((a, b) => {
      const aActive = a.properties?.isActive ? 1 : 0;
      const bActive = b.properties?.isActive ? 1 : 0;
      return aActive - bActive;
    });

    return {
      type: 'FeatureCollection',
      features,
    } as FeatureCollection;
  }, [directionResults, directionsSuccessful, activeRouteIndex]);

  if (!data) return null;

  return (
    <Source id="routes" type="geojson" data={data}>
      {ROUTE_LAYERS.map((layer) => (
        <Layer key={layer.id} {...layer} />
      ))}
    </Source>
  );
}
