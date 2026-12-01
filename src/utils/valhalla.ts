import type { Profile } from '@/stores/common-store';
import { decode } from './polyline';
import { toast } from 'sonner';
import type {
  ActiveWaypoint,
  ActiveWaypoints,
  IsochronesRequestParams,
  Maneuver,
  Settings,
  ValhallaWarning,
} from '@/components/types';
import { getBaseUrl, getDefaultBaseUrl, normalizeBaseUrl } from './base-url';

// UI profile → valhalla costing model. Public transport rides valhalla's
// multimodal costing (walk + transit); there is no standalone transit
// costing.
export const valhallaCosting = (profile: string): string =>
  profile === 'transit' ? 'multimodal' : profile;

export const getValhallaUrl = () => getBaseUrl();

/**
 * X-Client-Id is only meant for the default (public) server. A custom header
 * forces a CORS preflight, which a bare valhalla_service answers with 405, so
 * requests to any other server (e.g. localhost) are kept preflight-free.
 */
export const getValhallaHeaders = (): Record<string, string> =>
  normalizeBaseUrl(getBaseUrl()) === normalizeBaseUrl(getDefaultBaseUrl())
    ? { 'X-Client-Id': import.meta.env.VITE_CLIENT_ID ?? 'unknown-web-app' }
    : {};

export const buildLocateRequest = (
  latLng: { lat: number; lng: number },
  profile: Profile
) => {
  return {
    costing: valhallaCosting(profile),
    locations: [{ lat: latLng.lat, lon: latLng.lng }],
  };
};

export const buildHeightRequest = (latLngs: [number, number][]) => {
  const shape = [];
  for (const latLng of latLngs) {
    shape.push({ lat: latLng[0], lon: latLng[1] });
  }
  return {
    range: latLngs.length > 1,
    shape,
    id: 'valhalla_height',
  };
};

export const buildDirectionsRequest = ({
  profile,
  activeWaypoints,
  settings,
  dateTime,
  language,
  costingOverrides,
  requestId,
}: {
  profile: Profile;
  activeWaypoints: ActiveWaypoints;
  settings: Settings;
  dateTime: { type: number; value: string };
  language: string;
  /** Costing values merged over the (pre-nested) multimodal options; only
   * meaningful for the transit profile. Used by the transit route variants. */
  costingOverrides?: {
    transit?: Record<string, number>;
    pedestrian?: Record<string, number>;
  };
  /** Overrides the request id valhalla echoes back (transit route variants). */
  requestId?: string;
}) => {
  const valhalla_profile = valhallaCosting(profile);

  // filterProfileSettings pre-nests the options for the multimodal profile
  // (pedestrian/transit sub-costings); other profiles are flat and go under
  // their own costing key. Variant overrides merge on top of the nested
  // sub-costings (a variant only pins the knobs that make it distinct).
  const nestedCosting = settings.costing as {
    pedestrian?: Record<string, unknown>;
    transit?: Record<string, unknown>;
  };
  const costing_options =
    valhalla_profile === 'multimodal'
      ? {
          pedestrian: {
            ...nestedCosting.pedestrian,
            ...costingOverrides?.pedestrian,
          },
          transit: {
            ...nestedCosting.transit,
            ...costingOverrides?.transit,
          },
        }
      : { [valhalla_profile]: { ...settings.costing } };

  const req = {
    json: {
      costing: valhalla_profile,
      costing_options,
      exclude_polygons: settings.directions.exclude_polygons,
      locations: makeLocations(activeWaypoints),
      units: 'kilometers',
      elevation_interval: 30,
      alternates: settings.directions.alternates,
      id: requestId ?? 'valhalla_directions',
      language,
    },
  };

  if (dateTime.type > -1) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req.json as any).date_time = dateTime;
  }
  return req;
};

export const buildOptimizedRouteRequest = ({
  profile,
  activeWaypoints,
  settings,
  language,
}: {
  profile: Profile;
  activeWaypoints: ActiveWaypoints;
  settings: Settings;
  language: string;
}) => {
  const valhalla_profile = valhallaCosting(profile);
  const costing_options =
    valhalla_profile === 'multimodal'
      ? (settings.costing as Record<string, unknown>)
      : { [valhalla_profile]: { ...settings.costing } };
  const req = {
    json: {
      costing: valhalla_profile,
      costing_options,
      locations: makeLocations(activeWaypoints),
      units: 'kilometers',
      elevation_interval: 30,
      id: 'valhalla_optimized_route',
      language,
    },
  };
  return req;
};

/**
 * Pedestrian-only two-point request used by refineStationWalks to re-route
 * one synthetic station connection of a multimodal route (the teleporting
 * "Enter the ... Station" step). Reuses the user's pedestrian costing
 * options so the replacement walk matches the rest of the itinerary.
 */
export const buildStationWalkRequest = ({
  from,
  to,
  pedestrianCosting = {},
  excludePolygons = [],
}: {
  /** [lat, lng] where the walk starts: the previous maneuver's end point. */
  from: [number, number];
  /** [lat, lng] where the walk ends: the transit maneuver's start (or end). */
  to: [number, number];
  pedestrianCosting?: Record<string, unknown>;
  excludePolygons?: GeoJSON.GeoJSON[];
}) => ({
  json: {
    costing: 'pedestrian',
    costing_options: { pedestrian: pedestrianCosting },
    exclude_polygons: excludePolygons,
    locations: [
      { lat: from[0], lon: from[1], type: 'break' },
      { lat: to[0], lon: to[1], type: 'break' },
    ],
    units: 'kilometers',
    id: 'valhalla_directions_station_walk',
  },
});

export const parseDirectionsGeometry = (data: {
  trip: { legs: { shape: string }[] };
}) => {
  const coordinates: number[][] = [];

  for (const feat of data.trip.legs) {
    coordinates.push(...decode(feat.shape, 6));
  }

  return coordinates;
};

export interface TripModeSegment {
  travelMode: string;
  coordinates: number[][];
}

// Transit travel types that ride on rails and take the railway line style.
// Buses, ferries, cable cars etc. get the plain solid line instead.
const RAIL_TRANSIT_TYPES = new Set(['rail', 'metro', 'tram']);

/**
 * Valhalla travel_mode/travel_type → the styling mode RouteLines keys on.
 *
 * Responses use "pedestrian" (never "walk"), and every transit maneuver is
 * travel_mode "transit" regardless of vehicle, so bus and ferry legs need
 * travel_type to send them down the solid line.
 */
export const segmentTravelMode = (
  maneuver: Pick<Maneuver, 'travel_mode' | 'travel_type'>
): string => {
  if (
    maneuver.travel_mode === 'pedestrian' ||
    maneuver.travel_mode === 'walk'
  ) {
    return 'walk';
  }
  if (
    maneuver.travel_mode === 'transit' &&
    (maneuver.travel_type === undefined ||
      RAIL_TRANSIT_TYPES.has(maneuver.travel_type))
  ) {
    return 'transit';
  }
  return 'drive';
};

/**
 * One feature-worth of shape per run of same-travel-mode maneuvers.
 *
 * Valhalla already breaks legs at travel-mode changes, but grouping the
 * maneuvers of each leg by styling mode keeps this correct even if a leg
 * ever mixes modes (e.g. a walk to and from a transit platform, or a rail
 * leg that transfers onto a bus). Coordinates are [lat, lng], matching
 * parseDirectionsGeometry.
 */
export const parseTripModeSegments = (data: {
  trip: {
    legs: {
      shape: string;
      maneuvers: {
        travel_mode: string;
        travel_type?: string;
        begin_shape_index: number;
        end_shape_index: number;
      }[];
    }[];
  };
}): TripModeSegment[] => {
  const segments: TripModeSegment[] = [];

  for (const leg of data.trip.legs) {
    const shape = decode(leg.shape, 6);

    if (leg.maneuvers.length === 0) {
      // No mode information — fall back to the plain solid line style.
      segments.push({ travelMode: 'drive', coordinates: shape });
      continue;
    }

    let mode = segmentTravelMode(leg.maneuvers[0]!);
    let begin = leg.maneuvers[0]!.begin_shape_index;
    let end = leg.maneuvers[0]!.end_shape_index;

    for (const maneuver of leg.maneuvers.slice(1)) {
      const maneuverMode = segmentTravelMode(maneuver);
      if (maneuverMode !== mode) {
        segments.push({
          travelMode: mode,
          coordinates: shape.slice(begin, end + 1),
        });
        mode = maneuverMode;
        begin = maneuver.begin_shape_index;
      }
      end = maneuver.end_shape_index;
    }

    segments.push({
      travelMode: mode,
      coordinates: shape.slice(begin, end + 1),
    });
  }

  return segments;
};

export const buildIsochronesRequest = ({
  profile,
  center,
  settings,
  dateTime,
  denoise,
  generalize,
  maxRange,
  interval,
}: IsochronesRequestParams) => {
  const valhalla_profile = valhallaCosting(profile);
  const costing_options =
    valhalla_profile === 'multimodal'
      ? (settings.costing as Record<string, unknown>)
      : { [valhalla_profile]: { ...settings.costing } };

  const req = {
    json: {
      polygons: true,
      denoise,
      generalize,
      show_locations: true,
      costing: valhalla_profile,
      costing_options,
      contours: makeContours({ maxRange, interval }),
      locations: makeLocations([center as ActiveWaypoint]),
      units: 'kilometers',
      id: `valhalla_isochrones_lonlat_${center.displaylnglat.toString()}_range_${maxRange.toString()}_interval_${interval.toString()}`,
    },
  };

  if (dateTime && dateTime.type > -1) {
    // Time-dependent isochrones are required for multimodal to look up the
    // baked schedule; pedestrian/bicycle ignore it.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req.json as any).date_time = dateTime;
  }
  return req;
};

export const makeContours = ({
  maxRange,
  interval,
}: {
  maxRange: number;
  interval: number;
}) => {
  let contours = [];
  while (maxRange > 0) {
    contours.push({ time: maxRange });
    maxRange -= interval;
  }
  contours = contours.reverse();
  return contours;
};

export const makeLocations = (waypoints: ActiveWaypoint[]) => {
  const locations = [];
  for (const [idx, waypoint] of waypoints.entries()) {
    const type = [0, waypoints.length - 1].includes(idx) ? 'break' : 'via';
    locations.push({
      lon: waypoint.displaylnglat[0],
      lat: waypoint.displaylnglat[1],
      type: type,
    });
  }

  return locations;
};

export function showValhallaWarnings(warnings?: ValhallaWarning[]) {
  if (!warnings?.length) return;
  for (const warning of warnings) {
    toast.warning(`Warning (code ${warning.code})`, {
      description: warning.text,
      position: 'bottom-center',
      duration: 5000,
      closeButton: true,
    });
  }
}
