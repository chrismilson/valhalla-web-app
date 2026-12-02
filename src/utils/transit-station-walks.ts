import { decode, encode } from './polyline';
import { buildStationWalkRequest } from './valhalla';
import type {
  Leg,
  Maneuver,
  Trip,
  ValhallaRouteResponse,
} from '@/components/types';

/**
 * Valhalla stitches the pedestrian network to transit stops with synthetic
 * connector edges, and a multimodal itinerary shows it: the "Enter the
 * ... Station" step spans a straight line from the last walkable point to
 * the station's label point (its centroid) and a second straight line onto
 * the platform — sometimes hundreds of meters, sometimes just a hop at a
 * small station. Pure pedestrian routing through the same station follows
 * the real concourse, so the synthetic geometry is both wrong on the map
 * and wrong in its step length/time (a 317 m teleport can be an 850 m
 * walk).
 *
 * refineStationWalks swaps those steps out for a really small routing
 * problem: every pedestrian maneuver that directly borders a transit
 * maneuver is re-routed as a standalone pedestrian-only request between
 * its own endpoints — exactly where the previous maneuver ends and where
 * the transit ride begins (or ended, on the alighting side). It is meant
 * to run lazily (the itinerary renders with valhalla's geometry first,
 * then the improvement patches it), so the extra requests never block a
 * route. Failures (unsnappable platform coordinates, exclude polygons,
 * ...) leave valhalla's synthetic shape in place.
 */

// The floor only skips degenerate zero-length steps; the connection
// re-route is worthwhile down to the shortest synthetic hop.
const MIN_CONNECTION_GAP_METERS = 1;

// A re-routed walk longer than this multiple of the replaced teleport (plus
// a floor) is treated as the re-route wandering off — keep valhalla's shape.
const WALK_SANITY_FACTOR = 5;
const WALK_SANITY_FLOOR_METERS = 1000;

/** Equirectangular straight-line distance between [lat, lng] points, meters. */
const distanceMeters = (a: number[], b: number[]): number => {
  const toRadians = Math.PI / 180;
  const meanLat = ((a[0]! + b[0]!) / 2) * toRadians;
  const dLat = (b[0]! - a[0]!) * toRadians;
  const dLng = (b[1]! - a[1]!) * toRadians;
  return Math.hypot(dLat, dLng * Math.cos(meanLat)) * 6_371_000;
};

/** Longest gap between consecutive shape points a maneuver spans, meters. */
const maxConsecutiveGap = (shape: number[][], maneuver: Maneuver): number => {
  let max = 0;
  for (
    let i = maneuver.begin_shape_index + 1;
    i <= maneuver.end_shape_index && i < shape.length;
    i++
  ) {
    max = Math.max(max, distanceMeters(shape[i - 1]!, shape[i]!));
  }
  return max;
};

/** One synthetic station connection to re-route. */
interface StationConnection {
  maneuver: Maneuver;
  /** [lat, lng] where the previous maneuver ends. */
  from: [number, number];
  /** [lat, lng] where the transit ride begins or ended. */
  to: [number, number];
}

/**
 * The pedestrian maneuver bordering a transit maneuver is valhalla's station
 * connection (its transit-connector edges make up that entire maneuver) —
 * that is where the synthetic geometry lives, long teleport or short hop.
 */
const findStationConnections = (leg: Leg): StationConnection[] => {
  const shape = decode(leg.shape, 6);
  const connections: StationConnection[] = [];
  leg.maneuvers.forEach((maneuver, index) => {
    if (maneuver.travel_mode !== 'pedestrian') return;
    const bordersTransit =
      leg.maneuvers[index - 1]?.travel_mode === 'transit' ||
      leg.maneuvers[index + 1]?.travel_mode === 'transit';
    if (!bordersTransit) return;
    if (maxConsecutiveGap(shape, maneuver) < MIN_CONNECTION_GAP_METERS) {
      return;
    }
    const begin = shape[maneuver.begin_shape_index];
    const end = shape[maneuver.end_shape_index];
    if (!begin || !end) return;
    connections.push({
      maneuver,
      from: [begin[0]!, begin[1]!],
      to: [end[0]!, end[1]!],
    });
  });
  return connections;
};

/**
 * Splices the re-routed walk into the leg: the connection maneuver's
 * interior shape is replaced (both endpoint anchors are kept, so the
 * previous maneuver and the transit ride stay glued to the walk), later
 * maneuvers shift, and the corrected length/time/bbox propagate into the
 * summaries. Mutates the itinerary in place.
 */
const applyStationWalk = (
  trip: Trip,
  leg: Leg,
  connection: StationConnection,
  walkResponse: ValhallaRouteResponse
): void => {
  const walkLeg = walkResponse.trip.legs[0];
  if (!walkLeg) return;
  const walkShape = decode(walkLeg.shape, 6);
  if (walkShape.length < 2) return;

  const shape = decode(leg.shape, 6);
  const { begin_shape_index: begin, end_shape_index: end } =
    connection.maneuver;
  if (begin >= end || end >= shape.length) return;

  // Sanity cap: a re-route between two points of the same station should
  // stay in the station's ballpark, not wander across town.
  let replacedMeters = 0;
  for (let i = begin + 1; i <= end; i++) {
    replacedMeters += distanceMeters(shape[i - 1]!, shape[i]!);
  }
  if (
    walkResponse.trip.summary.length * 1000 >
    WALK_SANITY_FACTOR * replacedMeters + WALK_SANITY_FLOOR_METERS
  ) {
    return;
  }

  const walkSummary = walkResponse.trip.summary;
  // Correct the step metrics against valhalla's synthetic values, then
  // propagate the same deltas into the leg and trip summaries.
  const lengthDeltaKm = walkSummary.length - connection.maneuver.length;
  const timeDeltaSeconds = walkSummary.time - connection.maneuver.time;

  leg.shape = encode(
    [
      ...shape.slice(0, begin + 1),
      ...walkShape.slice(1, -1),
      ...shape.slice(end),
    ],
    6
  );

  const newEnd = begin + walkShape.length - 1;
  const indexShift = newEnd - end;
  for (const maneuver of leg.maneuvers) {
    if (maneuver === connection.maneuver) continue;
    if (maneuver.begin_shape_index > begin) {
      maneuver.begin_shape_index += indexShift;
    }
    if (maneuver.end_shape_index > begin) {
      maneuver.end_shape_index += indexShift;
    }
  }
  connection.maneuver.end_shape_index = newEnd;
  connection.maneuver.length = walkSummary.length;
  connection.maneuver.time = walkSummary.time;

  for (const summary of [leg.summary, trip.summary]) {
    summary.length = Math.round((summary.length + lengthDeltaKm) * 1000) / 1000;
    summary.time = Math.round((summary.time + timeDeltaSeconds) * 1000) / 1000;
    for (const [lat, lng] of walkShape) {
      summary.min_lat = Math.min(summary.min_lat, lat!);
      summary.max_lat = Math.max(summary.max_lat, lat!);
      summary.min_lon = Math.min(summary.min_lon, lng!);
      summary.max_lon = Math.max(summary.max_lon, lng!);
    }
  }
};

export interface StationWalkOptions {
  /** Pedestrian costing options (the user's multimodal pedestrian settings). */
  pedestrianCosting?: Record<string, unknown>;
  excludePolygons?: GeoJSON.GeoJSON[];
}

/**
 * Replaces every station connection of the response's main trip and
 * alternates with real pedestrian routing. Connections with identical
 * endpoints (route variants boarding at the same platform) share one
 * request. Never throws: a connection that cannot be re-routed keeps
 * valhalla's synthetic geometry.
 */
export const refineStationWalks = async (
  response: ValhallaRouteResponse,
  requestRoute: (jsonRequest: unknown) => Promise<ValhallaRouteResponse>,
  options: StationWalkOptions = {}
): Promise<void> => {
  const trips: Trip[] = [
    response.trip,
    ...(response.alternates ?? []).map((alternate) => alternate.trip),
  ];
  const connections = trips.flatMap((trip) =>
    trip.legs.flatMap((leg) =>
      findStationConnections(leg).map((stationConnection) => ({
        trip,
        leg,
        stationConnection,
      }))
    )
  );
  if (connections.length === 0) return;

  // One request per distinct connection: the route variants usually share
  // platforms, and identical from/to pairs return the identical walk.
  const walkByEndpoint = new Map<string, Promise<ValhallaRouteResponse>>();
  const walkFor = (connection: StationConnection) => {
    const key = `${connection.from}|${connection.to}`;
    let walk = walkByEndpoint.get(key);
    if (!walk) {
      walk = requestRoute(
        buildStationWalkRequest({
          from: connection.from,
          to: connection.to,
          pedestrianCosting: options.pedestrianCosting,
          excludePolygons: options.excludePolygons,
        }).json
      );
      walkByEndpoint.set(key, walk);
    }
    return walk;
  };

  const walks = await Promise.allSettled(
    connections.map(({ stationConnection }) => walkFor(stationConnection))
  );

  // Later connections first: applying one shifts only the maneuver indices
  // after it, so earlier connections of the same leg stay put.
  connections
    .map((connection, index) => ({ connection, walk: walks[index] }))
    .reverse()
    .forEach(({ connection, walk }) => {
      if (walk?.status !== 'fulfilled') {
        console.info(
          'Station walk re-route unavailable, keeping valhalla geometry:',
          walk
        );
        return;
      }
      applyStationWalk(
        connection.trip,
        connection.leg,
        connection.stationConnection,
        walk.value
      );
    });
};
