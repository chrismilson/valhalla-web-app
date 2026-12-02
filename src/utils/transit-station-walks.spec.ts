import { describe, it, expect, vi, beforeEach } from 'vitest';
import { decode, encode } from './polyline';
import { refineStationWalks } from './transit-station-walks';
import type {
  Leg,
  Maneuver,
  Summary,
  ValhallaRouteResponse,
} from '@/components/types';

// Mini replica of a real multimodal leg through Central station: a walk to
// the entrance, the synthetic teleport onto Platform 24, a train to Kings
// Cross, the synthetic exit teleport off Platform 2, and a walk to the
// destination. All the real geometry is valhalla's synthetic connector
// shape; the vias are the walk network's paths through the concourse.
const ENTRY_FROM = [-33.886, 151.203]; // where the real walking path ends
const ENTRY_VIA = [-33.8825, 151.2045]; // real path: outside the old bbox
const PLATFORM_24 = [-33.888, 151.206]; // where the train ride begins
const KINGS_CROSS = [-33.895, 151.21]; // where the train ride ends
const EXIT_VIA = [-33.8958, 151.2108]; // real path out of the station
const EXIT_END = [-33.896, 151.211]; // where the real exit walk resumes

const legShape = encode(
  [
    [-33.883, 151.2], // 0
    [-33.884, 151.201], // 1
    [-33.885, 151.202], // 2
    ENTRY_FROM, // 3    end of the previous maneuver
    [-33.88601, 151.20301], // 4    micro hop: synthetic connector
    [-33.887, 151.205], // 5    teleport: station label point
    PLATFORM_24, // 6    teleport: platform; the train starts here
    KINGS_CROSS, // 7    the train ends here
    [-33.8955, 151.2105], // 8    teleport: off the platform
    EXIT_END, // 9    the real exit walk resumes
    [-33.897, 151.212], // 10
    [-33.898, 151.213], // 11
    [-33.899, 151.214], // 12   destination
  ],
  6
);

const summary = (over: Partial<Summary>): Summary => ({
  has_time_restrictions: false,
  has_toll: false,
  has_highway: false,
  has_ferry: false,
  min_lat: 0,
  min_lon: 0,
  max_lat: 0,
  max_lon: 0,
  time: 0,
  length: 0,
  cost: 0,
  ...over,
});

const maneuver = (over: Partial<Maneuver>): Maneuver => ({
  type: 0,
  instruction: '',
  verbal_pre_transition_instruction: '',
  time: 0,
  length: 0,
  cost: 0,
  begin_shape_index: 0,
  end_shape_index: 0,
  travel_mode: 'pedestrian',
  ...over,
});

const leg = (): Leg => ({
  shape: legShape,
  summary: summary({
    min_lat: -33.899,
    min_lon: 151.2,
    max_lat: -33.883,
    max_lon: 151.214,
    time: 1000,
    length: 4.5,
  }),
  maneuvers: [
    maneuver({
      instruction: 'Walk northeast on the walkway.',
      begin_shape_index: 0,
      end_shape_index: 3,
      time: 100,
      length: 0.4,
    }),
    maneuver({
      type: 33,
      instruction: 'Enter the Central Station, Platform 24 Station.',
      begin_shape_index: 3,
      end_shape_index: 6,
      time: 228,
      length: 0.317,
    }),
    maneuver({
      type: 30,
      instruction: 'Take the T4 toward Bondi Junction.',
      travel_mode: 'transit',
      travel_type: 'rail',
      begin_shape_index: 6,
      end_shape_index: 7,
      time: 600,
      length: 3.245,
    }),
    maneuver({
      type: 35,
      instruction: 'Exit the Kings Cross Station, Platform 2 Station.',
      begin_shape_index: 7,
      end_shape_index: 9,
      time: 80,
      length: 0.173,
    }),
    maneuver({
      instruction: 'Walk south on the walkway.',
      begin_shape_index: 9,
      end_shape_index: 12,
      time: 200,
      length: 0.5,
    }),
  ],
});

const trip = (legs: Leg[]): ValhallaRouteResponse => ({
  id: 'valhalla_directions_transit_best',
  trip: {
    legs,
    locations: [],
    status_message: '',
    status: 0,
    units: 'kilometers',
    language: 'en-US',
    summary: summary({
      min_lat: -33.899,
      min_lon: 151.2,
      max_lat: -33.883,
      max_lon: 151.214,
      time: 1000,
      length: 4.5,
    }),
  },
});

const walkResponse = (
  points: number[][],
  lengthKm: number,
  timeSeconds: number
): ValhallaRouteResponse => ({
  id: 'valhalla_directions_station_walk',
  trip: {
    legs: [
      {
        shape: encode(points, 6),
        maneuvers: [],
        summary: summary({ time: timeSeconds, length: lengthKm }),
      },
    ],
    locations: [],
    status_message: '',
    status: 0,
    units: 'kilometers',
    language: 'en-US',
    summary: summary({ time: timeSeconds, length: lengthKm }),
  },
});

const entryWalk = walkResponse([ENTRY_FROM, ENTRY_VIA, PLATFORM_24], 0.85, 644);
const exitWalk = walkResponse([KINGS_CROSS, EXIT_VIA, EXIT_END], 0.654, 471);

/** Answers the station-walk requests the refinement issues. */
const requestRoute = vi.fn(async (jsonRequest: unknown) => {
  const { locations } = jsonRequest as {
    locations: { lat: number; lon: number }[];
  };
  return locations[0]!.lat === ENTRY_FROM[0] ? entryWalk : exitWalk;
});

describe('refineStationWalks', () => {
  beforeEach(() => {
    requestRoute.mockClear();
  });

  it('re-routes the synthetic station connections onto the real walk network', async () => {
    const response = trip([leg()]);
    await refineStationWalks(response, requestRoute);

    expect(requestRoute).toHaveBeenCalledTimes(2);

    // The re-route runs between exactly the maneuver's endpoints.
    const entryRequest = requestRoute.mock.calls[0]![0] as {
      locations: { lat: number; lon: number }[];
    };
    const exitRequest = requestRoute.mock.calls[1]![0] as {
      locations: { lat: number; lon: number }[];
    };
    expect(entryRequest.locations).toEqual([
      { lat: ENTRY_FROM[0], lon: ENTRY_FROM[1], type: 'break' },
      { lat: PLATFORM_24[0], lon: PLATFORM_24[1], type: 'break' },
    ]);
    expect(exitRequest.locations).toEqual([
      { lat: KINGS_CROSS[0], lon: KINGS_CROSS[1], type: 'break' },
      { lat: EXIT_END[0], lon: EXIT_END[1], type: 'break' },
    ]);

    const spliced = response.trip.legs[0]!;
    expect(decode(spliced.shape, 6)).toEqual([
      [-33.883, 151.2],
      [-33.884, 151.201],
      [-33.885, 151.202],
      ENTRY_FROM, // entry anchor kept
      ENTRY_VIA, // real path through the concourse
      PLATFORM_24, // transit anchor kept
      KINGS_CROSS, // exit anchor kept
      EXIT_VIA, // real path out of the station
      EXIT_END, // exit anchor kept
      [-33.897, 151.212],
      [-33.898, 151.213],
      [-33.899, 151.214],
    ]);

    // Maneuver indices stay consistent with the spliced shape.
    const [walkIn, entry, train, exit, walkOut] = spliced.maneuvers;
    expect([walkIn!.begin_shape_index, walkIn!.end_shape_index]).toEqual([
      0, 3,
    ]);
    expect([entry!.begin_shape_index, entry!.end_shape_index]).toEqual([3, 5]);
    expect([train!.begin_shape_index, train!.end_shape_index]).toEqual([5, 6]);
    expect([exit!.begin_shape_index, exit!.end_shape_index]).toEqual([6, 8]);
    expect([walkOut!.begin_shape_index, walkOut!.end_shape_index]).toEqual([
      8, 11,
    ]);

    // The corrected step metrics replace the synthetic ones; the train ride
    // is untouched.
    expect(entry!.length).toBe(0.85);
    expect(entry!.time).toBe(644);
    expect(exit!.length).toBe(0.654);
    expect(exit!.time).toBe(471);
    expect(train!.length).toBe(3.245);
    expect(train!.time).toBe(600);

    // The leg and trip summaries absorb the corrected steps and grow to
    // cover the real paths.
    expect(spliced.summary.length).toBeCloseTo(
      4.5 - 0.317 - 0.173 + 0.85 + 0.654,
      3
    );
    expect(spliced.summary.time).toBeCloseTo(1000 - 228 - 80 + 644 + 471, 3);
    expect(spliced.summary.max_lat).toBeCloseTo(ENTRY_VIA[0]!, 6);
    expect(response.trip.summary.length).toBeCloseTo(
      4.5 - 0.317 - 0.173 + 0.85 + 0.654,
      3
    );
    expect(response.trip.summary.time).toBeCloseTo(
      1000 - 228 - 80 + 644 + 471,
      3
    );
    expect(response.trip.summary.max_lat).toBeCloseTo(ENTRY_VIA[0]!, 6);
  });

  it("sends the user's pedestrian costing options along with the re-route", async () => {
    const response = trip([leg()]);
    await refineStationWalks(response, requestRoute, {
      pedestrianCosting: { walking_speed: 5.1 },
      excludePolygons: [],
    });

    for (const call of requestRoute.mock.calls) {
      expect(call[0]).toMatchObject({
        costing: 'pedestrian',
        costing_options: { pedestrian: { walking_speed: 5.1 } },
        exclude_polygons: [],
        units: 'kilometers',
        id: 'valhalla_directions_station_walk',
      });
    }
  });

  it('keeps valhalla geometry when the re-route fails', async () => {
    const response = trip([leg()]);
    const originalShape = response.trip.legs[0]!.shape;
    const failingRequestRoute = vi.fn(async () => {
      throw new Error('No suitable edges near location');
    });

    await refineStationWalks(response, failingRequestRoute);

    expect(failingRequestRoute).toHaveBeenCalledTimes(2);
    expect(response.trip.legs[0]!.shape).toBe(originalShape);
    const [, entry, train, exit, walkOut] = response.trip.legs[0]!.maneuvers;
    expect([entry!.begin_shape_index, entry!.end_shape_index]).toEqual([3, 6]);
    expect([train!.begin_shape_index, train!.end_shape_index]).toEqual([6, 7]);
    expect([exit!.begin_shape_index, exit!.end_shape_index]).toEqual([7, 9]);
    expect([walkOut!.begin_shape_index, walkOut!.end_shape_index]).toEqual([
      9, 12,
    ]);
  });

  it('keeps valhalla geometry when the re-route wanders off', async () => {
    const response = trip([leg()]);
    const originalShape = response.trip.legs[0]!.shape;
    const wanderingWalk = walkResponse(
      [ENTRY_FROM, [0, 0], PLATFORM_24],
      50,
      9000
    );

    await refineStationWalks(response, async () => wanderingWalk);

    expect(response.trip.legs[0]!.shape).toBe(originalShape);
  });

  it('re-routes even the short synthetic hops at bus stops', async () => {
    // A pedestrian maneuver bordering a transit maneuver with a short
    // synthetic hop: a street walk to a bus stop.
    const busFrom = [-33.883, 151.2];
    const busVia = [-33.8831, 151.2002];
    const busStop = [-33.8832, 151.2004];
    const busWalk = walkResponse([busFrom, busVia, busStop], 0.03, 22);
    const busRequests: unknown[] = [];
    const busRequestRoute = vi.fn(async (jsonRequest: unknown) => {
      busRequests.push(jsonRequest);
      return busWalk;
    });
    const streetShape = encode([busFrom, busStop, [-33.8834, 151.2006]], 6);
    const busLeg: Leg = {
      shape: streetShape,
      summary: summary({ time: 60, length: 0.15 }),
      maneuvers: [
        maneuver({
          instruction: 'Walk to the bus stop.',
          begin_shape_index: 0,
          end_shape_index: 1,
          time: 30,
          length: 0.07,
        }),
        maneuver({
          instruction: 'Take the 333 bus.',
          travel_mode: 'transit',
          travel_type: 'bus',
          begin_shape_index: 1,
          end_shape_index: 2,
          time: 600,
          length: 5,
        }),
      ],
    };
    const response = trip([busLeg]);

    await refineStationWalks(response, busRequestRoute);

    expect(busRequestRoute).toHaveBeenCalledTimes(1);
    const busRequest = busRequests[0] as {
      locations: { lat: number; lon: number }[];
    };
    expect(busRequest.locations).toEqual([
      { lat: busFrom[0], lon: busFrom[1], type: 'break' },
      { lat: busStop[0], lon: busStop[1], type: 'break' },
    ]);
    expect(decode(response.trip.legs[0]!.shape, 6)).toEqual([
      busFrom, // anchor kept
      busVia, // real path to the kerb
      busStop, // transit anchor kept
      [-33.8834, 151.2006],
    ]);
    const [approach, bus] = response.trip.legs[0]!.maneuvers;
    expect([approach!.begin_shape_index, approach!.end_shape_index]).toEqual([
      0, 2,
    ]);
    expect([bus!.begin_shape_index, bus!.end_shape_index]).toEqual([2, 3]);
  });

  it('refines the alternates too, sharing requests for shared connections', async () => {
    const response = {
      ...trip([leg()]),
      alternates: [trip([leg()])],
    };

    // Both itineraries board and alight at the same coordinates, so the
    // two identical connections per side share one request.
    await refineStationWalks(response, requestRoute);

    expect(requestRoute).toHaveBeenCalledTimes(2);
    for (const itinerary of [response, response.alternates![0]!]) {
      expect(decode(itinerary.trip.legs[0]!.shape, 6)).toEqual([
        [-33.883, 151.2],
        [-33.884, 151.201],
        [-33.885, 151.202],
        ENTRY_FROM,
        ENTRY_VIA,
        PLATFORM_24,
        KINGS_CROSS,
        EXIT_VIA,
        EXIT_END,
        [-33.897, 151.212],
        [-33.898, 151.213],
        [-33.899, 151.214],
      ]);
    }
  });

  it('does nothing for itineraries without station connections', async () => {
    const response = trip([
      {
        shape: encode(
          [
            [-33.883, 151.2],
            [-33.884, 151.201],
          ],
          6
        ),
        summary: summary({ time: 60, length: 0.15 }),
        maneuvers: [
          maneuver({
            begin_shape_index: 0,
            end_shape_index: 1,
            time: 60,
            length: 0.15,
          }),
        ],
      },
    ]);

    await refineStationWalks(response, requestRoute);

    expect(requestRoute).not.toHaveBeenCalled();
  });
});
