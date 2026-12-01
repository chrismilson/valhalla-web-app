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
// Line widths scale with zoom (dash lengths are multiples of the line width,
// so they scale with it automatically).
const zoomWidth = (
  atZoom10: number,
  atZoom16: number
): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  10,
  atZoom10,
  16,
  atZoom16,
];

const OUTLINE_LAYER: LineLayerSpecification = {
  id: 'routes-outline',
  type: 'line',
  source: 'routes',
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: {
    'line-color': '#FFF',
    'line-width': zoomWidth(5, 10),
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
  layout: { 'line-cap': 'butt', 'line-join': 'round' },
  paint: {
    'line-color': ['get', 'color'],
    'line-width': zoomWidth(2.5, 5),
    'line-opacity': LINE_OPACITY,
  },
};

const WALK_LAYER: LineLayerSpecification = {
  id: 'routes-walk',
  type: 'line',
  source: 'routes',
  // Walking: a line of round dots.
  filter: ['==', ['get', 'travelMode'], 'walk'],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: {
    'line-color': ['get', 'color'],
    'line-width': zoomWidth(3.5, 7),
    'line-opacity': LINE_OPACITY,
    'line-dasharray': [0.1, 1.8],
  },
};

const TRANSIT_LAYER: LineLayerSpecification = {
  id: 'routes-transit',
  type: 'line',
  source: 'routes',
  // Transit: railway style — solid bed, white rails on top, then dashed
  // ties over the rails (wider than the bed, like sleepers).
  filter: ['==', ['get', 'travelMode'], 'transit'],
  layout: { 'line-cap': 'butt', 'line-join': 'round' },
  paint: {
    'line-color': ['get', 'color'],
    'line-width': zoomWidth(3.25, 6.5),
    'line-opacity': LINE_OPACITY,
  },
};

const TRANSIT_CORE_LAYER: LineLayerSpecification = {
  id: 'routes-transit-core',
  type: 'line',
  source: 'routes',
  filter: ['==', ['get', 'travelMode'], 'transit'],
  layout: { 'line-cap': 'butt', 'line-join': 'round' },
  paint: {
    'line-color': '#FFF',
    'line-width': zoomWidth(0.75, 1.5),
    'line-opacity': LINE_OPACITY,
  },
};

const TRANSIT_OVERLAY_LAYER: LineLayerSpecification = {
  id: 'routes-transit-overlay',
  type: 'line',
  source: 'routes',
  filter: ['==', ['get', 'travelMode'], 'transit'],
  layout: { 'line-cap': 'butt', 'line-join': 'round' },
  paint: {
    'line-color': ['get', 'color'],
    'line-width': zoomWidth(5, 10),
    'line-opacity': LINE_OPACITY,
    'line-dasharray': [0.3, 1.4],
  },
};

const BICYCLE_LAYER: LineLayerSpecification = {
  id: 'routes-bicycle',
  type: 'line',
  source: 'routes',
  // Cycling: tyre-tread style — chunky dashed blocks with a thin white
  // groove running through them.
  filter: ['==', ['get', 'travelMode'], 'bicycle'],
  layout: { 'line-cap': 'butt', 'line-join': 'round' },
  paint: {
    'line-color': ['get', 'color'],
    'line-width': zoomWidth(2.75, 5.5),
    'line-opacity': LINE_OPACITY,
    'line-dasharray': [2, 0.5],
  },
};

const BICYCLE_CORE_LAYER: LineLayerSpecification = {
  id: 'routes-bicycle-core',
  type: 'line',
  source: 'routes',
  filter: ['==', ['get', 'travelMode'], 'bicycle'],
  layout: { 'line-cap': 'butt', 'line-join': 'round' },
  paint: {
    'line-color': '#FFF',
    'line-width': zoomWidth(0.25, 0.5),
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
  TRANSIT_LAYER,
  TRANSIT_CORE_LAYER,
  TRANSIT_OVERLAY_LAYER,
  BICYCLE_LAYER,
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
