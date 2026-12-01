import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Profile } from '@/stores/common-store';
import type {
  ActiveWaypoints,
  IsochronesRequestParams,
  Settings,
  ValhallaRouteResponse,
} from '@/components/types';
import {
  buildLocateRequest,
  buildHeightRequest,
  buildDirectionsRequest,
  parseDirectionsGeometry,
  parseTripModeSegments,
  buildIsochronesRequest,
  makeContours,
  makeLocations,
  buildOptimizedRouteRequest,
  buildStationWalkRequest,
} from './valhalla';

// Mock the polyline decode function
vi.mock('./polyline', () => ({
  decode: vi.fn(),
}));

import { decode } from './polyline';

describe('valhalla.ts', () => {
  const mockDecode = vi.mocked(decode);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('buildLocateRequest', () => {
    it('should create a locate request with multimodal costing for transit', () => {
      const latLng = { lat: 40.7128, lng: -74.006 };
      const profile: Profile = 'transit';

      const result = buildLocateRequest(latLng, profile);

      expect(result).toEqual({
        costing: 'multimodal',
        locations: [{ lat: 40.7128, lon: -74.006 }],
      });
    });

    it('should create a locate request with bicycle profile', () => {
      const latLng = { lat: 40.7128, lng: -74.006 };
      const profile: Profile = 'bicycle';

      const result = buildLocateRequest(latLng, profile);

      expect(result).toEqual({
        costing: 'bicycle',
        locations: [{ lat: 40.7128, lon: -74.006 }],
      });
    });

    it('should create a locate request with pedestrian profile', () => {
      const latLng = { lat: 40.7128, lng: -74.006 };
      const profile: Profile = 'pedestrian';

      const result = buildLocateRequest(latLng, profile);

      expect(result).toEqual({
        costing: 'pedestrian',
        locations: [{ lat: 40.7128, lon: -74.006 }],
      });
    });
  });

  describe('buildHeightRequest', () => {
    it('should create a height request with single coordinate', () => {
      const latLngs: [number, number][] = [[40.7128, -74.006]];

      const result = buildHeightRequest(latLngs);

      expect(result).toEqual({
        range: false,
        shape: [{ lat: 40.7128, lon: -74.006 }],
        id: 'valhalla_height',
      });
    });

    it('should create a height request with multiple coordinates', () => {
      const latLngs: [number, number][] = [
        [40.7128, -74.006],
        [34.0522, -118.2437],
        [41.8781, -87.6298],
      ];

      const result = buildHeightRequest(latLngs);

      expect(result).toEqual({
        range: true,
        shape: [
          { lat: 40.7128, lon: -74.006 },
          { lat: 34.0522, lon: -118.2437 },
          { lat: 41.8781, lon: -87.6298 },
        ],
        id: 'valhalla_height',
      });
    });

    it('should create a height request with empty coordinates array', () => {
      const latLngs: [number, number][] = [];

      const result = buildHeightRequest(latLngs);

      expect(result).toEqual({
        range: false,
        shape: [],
        id: 'valhalla_height',
      });
    });
  });

  describe('buildDirectionsRequest', () => {
    const mockActiveWaypoints: ActiveWaypoints = [
      {
        title: 'Start',
        description: 'Starting point',
        selected: true,
        addresslnglat: [-74.006, 40.7128],
        sourcelnglat: [-74.006, 40.7128],
        displaylnglat: [-74.006, 40.7128],
        key: 1,
        addressindex: 0,
      },
      {
        title: 'Via',
        description: 'Via point',
        selected: true,
        addresslnglat: [-118.2437, 34.0522],
        sourcelnglat: [-118.2437, 34.0522],
        displaylnglat: [-118.2437, 34.0522],
        key: 2,
        addressindex: 1,
      },
      {
        title: 'End',
        description: 'Ending point',
        selected: true,
        addresslnglat: [-87.6298, 41.8781],
        sourcelnglat: [-87.6298, 41.8781],
        displaylnglat: [-87.6298, 41.8781],
        key: 3,
        addressindex: 2,
      },
    ];

    const mockSettings = {
      costing: {
        use_ferry: 0.5,
        walking_speed: 5.1,
        use_bus: 0.5,
        use_rail: 1,
        use_transfers: 0.5,
      },
      directions: {
        alternates: 0,
        exclude_polygons: [],
      },
    } as unknown as Settings;

    const mockDateTime = { type: 1, value: '2023-01-01T12:00' };

    it('should create a directions request with transit profile (multimodal, nested options)', () => {
      const profile: Profile = 'transit';
      const transitSettings = {
        costing: {
          pedestrian: { use_ferry: 0.5, walking_speed: 5.1 },
          transit: { use_bus: 0.5, use_rail: 1, use_transfers: 0.5 },
        },
        directions: {
          alternates: 0,
          exclude_polygons: [],
        },
      } as unknown as Settings;

      const result = buildDirectionsRequest({
        profile,
        activeWaypoints: mockActiveWaypoints,
        settings: transitSettings,
        dateTime: mockDateTime,
        language: 'en-US',
      });

      expect(result).toEqual({
        json: {
          costing: 'multimodal',
          costing_options: {
            pedestrian: { use_ferry: 0.5, walking_speed: 5.1 },
            transit: { use_bus: 0.5, use_rail: 1, use_transfers: 0.5 },
          },
          exclude_polygons: [],
          locations: [
            { lon: -74.006, lat: 40.7128, type: 'break' },
            { lon: -118.2437, lat: 34.0522, type: 'via' },
            { lon: -87.6298, lat: 41.8781, type: 'break' },
          ],
          units: 'kilometers',
          elevation_interval: 30,
          alternates: 0,
          id: 'valhalla_directions',
          language: 'en-US',
          date_time: mockDateTime,
        },
      });
    });

    it('should merge transit variant overrides into the nested multimodal options', () => {
      const profile: Profile = 'transit';
      const transitSettings = {
        costing: {
          pedestrian: { use_ferry: 0.5, walking_speed: 5.1 },
          transit: { use_bus: 0.5, use_rail: 0.5, use_transfers: 0.5 },
        },
        directions: {
          alternates: 0,
          exclude_polygons: [],
        },
      } as unknown as Settings;

      const result = buildDirectionsRequest({
        profile,
        activeWaypoints: mockActiveWaypoints,
        settings: transitSettings,
        dateTime: mockDateTime,
        language: 'en-US',
        costingOverrides: {
          transit: { use_rail: 1, use_bus: 0.25 },
          pedestrian: { mode_factor: 4 },
        },
        requestId: 'valhalla_directions_transit_trains',
      });

      expect(result.json.costing_options).toEqual({
        pedestrian: { use_ferry: 0.5, walking_speed: 5.1, mode_factor: 4 },
        transit: { use_bus: 0.25, use_rail: 1, use_transfers: 0.5 },
      });
      expect(result.json.id).toBe('valhalla_directions_transit_trains');
    });

    it('should create a directions request with bicycle profile', () => {
      const profile: Profile = 'bicycle';

      const result = buildDirectionsRequest({
        profile,
        activeWaypoints: mockActiveWaypoints,
        settings: mockSettings,
        dateTime: mockDateTime,
        language: 'de-DE',
      });

      expect(result).toEqual({
        json: {
          costing: 'bicycle',
          costing_options: {
            bicycle: mockSettings.costing,
          },
          exclude_polygons: [],
          locations: [
            { lon: -74.006, lat: 40.7128, type: 'break' },
            { lon: -118.2437, lat: 34.0522, type: 'via' },
            { lon: -87.6298, lat: 41.8781, type: 'break' },
          ],
          units: 'kilometers',
          elevation_interval: 30,
          alternates: 0,
          id: 'valhalla_directions',
          language: 'de-DE',
          date_time: mockDateTime,
        },
      });
    });

    it('should create a directions request without date_time when type is -1', () => {
      const profile: Profile = 'pedestrian';
      const dateTimeNoType = { type: -1, value: '2023-01-01T12:00' };

      const result = buildDirectionsRequest({
        profile,
        activeWaypoints: mockActiveWaypoints,
        settings: mockSettings,
        dateTime: dateTimeNoType,
        language: 'en-US',
      });

      expect(result).toEqual({
        json: {
          costing: 'pedestrian',
          costing_options: {
            pedestrian: mockSettings.costing,
          },
          exclude_polygons: [],
          locations: [
            { lon: -74.006, lat: 40.7128, type: 'break' },
            { lon: -118.2437, lat: 34.0522, type: 'via' },
            { lon: -87.6298, lat: 41.8781, type: 'break' },
          ],
          units: 'kilometers',
          elevation_interval: 30,
          alternates: 0,
          id: 'valhalla_directions',
          language: 'en-US',
        },
      });
      expect(result.json).not.toHaveProperty('date_time');
    });

    it('should create a directions request with single waypoint', () => {
      const singleWaypoint: ActiveWaypoints = [mockActiveWaypoints[0]!];
      const profile: Profile = 'pedestrian';

      const result = buildDirectionsRequest({
        profile,
        activeWaypoints: singleWaypoint,
        settings: mockSettings,
        dateTime: mockDateTime,
        language: 'en-US',
      });

      expect(result).toEqual({
        json: {
          costing: 'pedestrian',
          costing_options: {
            pedestrian: mockSettings.costing,
          },
          exclude_polygons: [],
          locations: [{ lon: -74.006, lat: 40.7128, type: 'break' }],
          units: 'kilometers',
          elevation_interval: 30,
          alternates: 0,
          id: 'valhalla_directions',
          language: 'en-US',
          date_time: mockDateTime,
        },
      });
    });
  });

  describe('buildOptimizedRouteRequest', () => {
    const mockActiveWaypoints: ActiveWaypoints = [
      {
        title: 'Start',
        description: 'Starting point',
        selected: true,
        addresslnglat: [-74.006, 40.7128],
        sourcelnglat: [-74.006, 40.7128],
        displaylnglat: [-74.006, 40.7128],
        key: 1,
        addressindex: 0,
      },
      {
        title: 'Via 1',
        description: 'Via point 1',
        selected: true,
        addresslnglat: [-73.99, 40.75],
        sourcelnglat: [-73.99, 40.75],
        displaylnglat: [-73.99, 40.75],
        key: 2,
        addressindex: 1,
      },
      {
        title: 'Via 2',
        description: 'Via point 2',
        selected: true,
        addresslnglat: [-73.98, 40.755],
        sourcelnglat: [-73.98, 40.755],
        displaylnglat: [-73.98, 40.755],
        key: 3,
        addressindex: 2,
      },
      {
        title: 'End',
        description: 'Ending point',
        selected: true,
        addresslnglat: [-87.6298, 41.8781],
        sourcelnglat: [-87.6298, 41.8781],
        displaylnglat: [-87.6298, 41.8781],
        key: 4,
        addressindex: 3,
      },
    ];

    const mockSettings = {
      costing: { use_ferry: 0.5 },
      directions: {},
    } as unknown as Settings;

    it('should create an optimized route request with proper structure', () => {
      const profile: Profile = 'bicycle';

      const result = buildOptimizedRouteRequest({
        profile,
        activeWaypoints: mockActiveWaypoints,
        settings: mockSettings,
        language: 'en-US',
      });
      expect(result).toEqual({
        json: {
          costing: 'bicycle',
          costing_options: {
            bicycle: mockSettings.costing,
          },
          locations: [
            { lon: -74.006, lat: 40.7128, type: 'break' },
            { lon: -73.99, lat: 40.75, type: 'via' },
            { lon: -73.98, lat: 40.755, type: 'via' },
            { lon: -87.6298, lat: 41.8781, type: 'break' },
          ],
          units: 'kilometers',
          elevation_interval: 30,
          id: 'valhalla_optimized_route',
          language: 'en-US',
        },
      });
    });
  });

  describe('parseTripModeSegments', () => {
    const makeLeg = (
      shape: string,
      maneuvers: {
        travel_mode: string;
        travel_type?: string;
        begin_shape_index: number;
        end_shape_index: number;
      }[]
    ) => ({ shape, maneuvers });

    it('should split a leg into one segment per travel-mode run', () => {
      mockDecode.mockReturnValue([
        [50, 10],
        [51, 11],
        [52, 12],
        [53, 13],
      ]);

      const result = parseTripModeSegments({
        trip: {
          legs: [
            makeLeg('encoded_shape', [
              { travel_mode: 'walk', begin_shape_index: 0, end_shape_index: 1 },
              {
                travel_mode: 'transit',
                travel_type: 'rail',
                begin_shape_index: 1,
                end_shape_index: 2,
              },
              { travel_mode: 'walk', begin_shape_index: 2, end_shape_index: 3 },
            ]),
          ],
        },
      });

      expect(result).toEqual([
        {
          travelMode: 'walk',
          coordinates: [
            [50, 10],
            [51, 11],
          ],
        },
        {
          travelMode: 'transit',
          coordinates: [
            [51, 11],
            [52, 12],
          ],
        },
        {
          travelMode: 'walk',
          coordinates: [
            [52, 12],
            [53, 13],
          ],
        },
      ]);
    });

    it('should merge consecutive maneuvers of the same travel mode', () => {
      mockDecode.mockReturnValue([
        [50, 10],
        [51, 11],
        [52, 12],
      ]);

      const result = parseTripModeSegments({
        trip: {
          legs: [
            makeLeg('encoded_shape', [
              {
                travel_mode: 'drive',
                begin_shape_index: 0,
                end_shape_index: 1,
              },
              {
                travel_mode: 'drive',
                begin_shape_index: 1,
                end_shape_index: 2,
              },
            ]),
          ],
        },
      });

      expect(result).toEqual([
        {
          travelMode: 'drive',
          coordinates: [
            [50, 10],
            [51, 11],
            [52, 12],
          ],
        },
      ]);
    });

    it('should decode each leg separately', () => {
      mockDecode
        .mockReturnValueOnce([[50, 10]])
        .mockReturnValueOnce([[51, 11]]);

      const result = parseTripModeSegments({
        trip: {
          legs: [
            makeLeg('encoded_shape_1', [
              {
                travel_mode: 'drive',
                begin_shape_index: 0,
                end_shape_index: 0,
              },
            ]),
            makeLeg('encoded_shape_2', [
              {
                travel_mode: 'drive',
                begin_shape_index: 0,
                end_shape_index: 0,
              },
            ]),
          ],
        },
      });

      expect(mockDecode).toHaveBeenCalledWith('encoded_shape_1', 6);
      expect(mockDecode).toHaveBeenCalledWith('encoded_shape_2', 6);
      expect(result).toEqual([
        { travelMode: 'drive', coordinates: [[50, 10]] },
        { travelMode: 'drive', coordinates: [[51, 11]] },
      ]);
    });

    it('should fall back to drive mode when a leg has no maneuvers', () => {
      mockDecode.mockReturnValue([[50, 10]]);

      const result = parseTripModeSegments({
        trip: { legs: [makeLeg('encoded_shape', [])] },
      });

      expect(result).toEqual([
        { travelMode: 'drive', coordinates: [[50, 10]] },
      ]);
    });

    it('should map pedestrian maneuvers to walk', () => {
      mockDecode.mockReturnValue([
        [50, 10],
        [51, 11],
      ]);

      const result = parseTripModeSegments({
        trip: {
          legs: [
            makeLeg('encoded_shape', [
              {
                travel_mode: 'pedestrian',
                travel_type: 'foot',
                begin_shape_index: 0,
                end_shape_index: 1,
              },
            ]),
          ],
        },
      });

      expect(result).toEqual([
        {
          travelMode: 'walk',
          coordinates: [
            [50, 10],
            [51, 11],
          ],
        },
      ]);
    });

    it('should keep rail-like transit on the railway style and send buses and ferries to the solid line', () => {
      for (const [travel_type, expected] of [
        ['rail', 'transit'],
        ['metro', 'transit'],
        ['tram', 'transit'],
        ['bus', 'drive'],
        ['ferry', 'drive'],
        // Unknown/missing transit type keeps the railway style.
        [undefined, 'transit'],
      ] as const) {
        mockDecode.mockReturnValue([[50, 10]]);

        const result = parseTripModeSegments({
          trip: {
            legs: [
              makeLeg('encoded_shape', [
                {
                  travel_mode: 'transit',
                  travel_type,
                  begin_shape_index: 0,
                  end_shape_index: 0,
                },
              ]),
            ],
          },
        });

        expect(result[0]!.travelMode).toBe(expected);
      }
    });

    it('should split a leg at a rail-to-bus transfer within transit', () => {
      mockDecode.mockReturnValue([
        [50, 10],
        [51, 11],
        [52, 12],
      ]);

      const result = parseTripModeSegments({
        trip: {
          legs: [
            makeLeg('encoded_shape', [
              {
                travel_mode: 'transit',
                travel_type: 'rail',
                begin_shape_index: 0,
                end_shape_index: 1,
              },
              {
                travel_mode: 'transit',
                travel_type: 'bus',
                begin_shape_index: 1,
                end_shape_index: 2,
              },
            ]),
          ],
        },
      });

      expect(result).toEqual([
        {
          travelMode: 'transit',
          coordinates: [
            [50, 10],
            [51, 11],
          ],
        },
        {
          travelMode: 'drive',
          coordinates: [
            [51, 11],
            [52, 12],
          ],
        },
      ]);
    });

    it('should return no segments for a trip with no legs', () => {
      const result = parseTripModeSegments({ trip: { legs: [] } });

      expect(mockDecode).not.toHaveBeenCalled();
      expect(result).toEqual([]);
    });
  });

  describe('buildStationWalkRequest', () => {
    it('builds a pedestrian-only two-point request for a station connection', () => {
      const result = buildStationWalkRequest({
        from: [-33.886, 151.203],
        to: [-33.888, 151.206],
        pedestrianCosting: { walking_speed: 5.1 },
        excludePolygons: [],
      });

      expect(result).toEqual({
        json: {
          costing: 'pedestrian',
          costing_options: { pedestrian: { walking_speed: 5.1 } },
          exclude_polygons: [],
          locations: [
            { lat: -33.886, lon: 151.203, type: 'break' },
            { lat: -33.888, lon: 151.206, type: 'break' },
          ],
          units: 'kilometers',
          id: 'valhalla_directions_station_walk',
        },
      });
    });

    it('defaults the costing options and exclude polygons', () => {
      const result = buildStationWalkRequest({
        from: [-33.886, 151.203],
        to: [-33.888, 151.206],
      });

      expect(result.json.costing_options).toEqual({ pedestrian: {} });
      expect(result.json.exclude_polygons).toEqual([]);
    });
  });

  describe('parseDirectionsGeometry', () => {
    it('should parse directions geometry with single leg', () => {
      const mockData: ValhallaRouteResponse = {
        trip: {
          legs: [
            {
              shape: 'encoded_shape_1',
              summary: {
                has_time_restrictions: false,
                has_toll: false,
                has_highway: false,
                has_ferry: false,
                min_lat: 40.0,
                min_lon: -75.0,
                max_lat: 41.0,
                max_lon: -74.0,
                time: 300,
                length: 10.5,
                cost: 100,
              },
              maneuvers: [],
            },
          ],
          locations: [],
          summary: {
            has_time_restrictions: false,
            has_toll: false,
            has_highway: false,
            has_ferry: false,
            min_lat: 40.0,
            min_lon: -75.0,
            max_lat: 41.0,
            max_lon: -74.0,
            time: 300,
            length: 10.5,
            cost: 100,
          },
          status_message: 'Found route',
          status: 0,
          units: 'kilometers',
          language: 'en-US',
        },
        id: 'valhalla_directions',
      };

      const mockDecodedCoordinates = [
        [40.7128, -74.006],
        [40.713, -74.005],
        [40.714, -74.004],
      ];
      mockDecode.mockReturnValue(mockDecodedCoordinates);

      const result = parseDirectionsGeometry(mockData);

      expect(mockDecode).toHaveBeenCalledWith('encoded_shape_1', 6);
      expect(result).toEqual(mockDecodedCoordinates);
    });

    it('should parse directions geometry with multiple legs', () => {
      const mockData: ValhallaRouteResponse = {
        trip: {
          legs: [
            {
              shape: 'encoded_shape_1',
              summary: {
                has_time_restrictions: false,
                has_toll: false,
                has_highway: false,
                has_ferry: false,
                min_lat: 40.0,
                min_lon: -75.0,
                max_lat: 41.0,
                max_lon: -74.0,
                time: 150,
                length: 5.0,
                cost: 50,
              },
              maneuvers: [],
            },
            {
              shape: 'encoded_shape_2',
              summary: {
                has_time_restrictions: false,
                has_toll: false,
                has_highway: false,
                has_ferry: false,
                min_lat: 41.0,
                min_lon: -74.0,
                max_lat: 42.0,
                max_lon: -73.0,
                time: 150,
                length: 5.5,
                cost: 50,
              },
              maneuvers: [],
            },
          ],
          locations: [],
          summary: {
            has_time_restrictions: false,
            has_toll: false,
            has_highway: false,
            has_ferry: false,
            min_lat: 40.0,
            min_lon: -75.0,
            max_lat: 42.0,
            max_lon: -73.0,
            time: 300,
            length: 10.5,
            cost: 100,
          },
          status_message: 'Found route',
          status: 0,
          units: 'kilometers',
          language: 'en-US',
        },
        id: 'valhalla_directions',
      };

      const mockDecodedCoordinates1 = [
        [40.7128, -74.006],
        [40.713, -74.005],
      ];
      const mockDecodedCoordinates2 = [
        [40.714, -74.004],
        [40.715, -74.003],
      ];
      mockDecode
        .mockReturnValueOnce(mockDecodedCoordinates1)
        .mockReturnValueOnce(mockDecodedCoordinates2);

      const result = parseDirectionsGeometry(mockData);

      expect(mockDecode).toHaveBeenCalledWith('encoded_shape_1', 6);
      expect(mockDecode).toHaveBeenCalledWith('encoded_shape_2', 6);
      expect(result).toEqual([
        ...mockDecodedCoordinates1,
        ...mockDecodedCoordinates2,
      ]);
    });

    it('should handle empty legs array', () => {
      const mockData: ValhallaRouteResponse = {
        trip: {
          legs: [],
          locations: [],
          summary: {
            has_time_restrictions: false,
            has_toll: false,
            has_highway: false,
            has_ferry: false,
            min_lat: 40.0,
            min_lon: -75.0,
            max_lat: 41.0,
            max_lon: -74.0,
            time: 0,
            length: 0,
            cost: 0,
          },
          status_message: 'No route found',
          status: 1,
          units: 'kilometers',
          language: 'en-US',
        },
        id: 'valhalla_directions',
      };

      const result = parseDirectionsGeometry(mockData);

      expect(mockDecode).not.toHaveBeenCalled();
      expect(result).toEqual([]);
    });
    const mockCenter: import('@/components/types').Center = {
      title: 'Center',
      description: 'Center point',
      selected: true,
      addresslnglat: [-118.2437, 34.0522],
      sourcelnglat: [-118.2437, 34.0522],
      displaylnglat: [-118.2437, 34.0522],
      key: 1,
      addressindex: 0,
    };

    const mockSettings = {
      costing: {
        use_ferry: 0.5,
        walking_speed: 5.1,
        use_bus: 0.5,
        use_rail: 1,
        use_transfers: 0.5,
      },
      directions: {
        alternates: 0,
        exclude_polygons: [],
      },
    } as unknown as Settings;

    describe('buildIsochronesRequest', () => {
      const mockParams: IsochronesRequestParams = {
        profile: 'transit',
        dateTime: { type: 1, value: '2023-01-01T12:00' },
        center: mockCenter,
        settings: mockSettings,
        denoise: 0.5,
        generalize: 10,
        maxRange: 30,
        interval: 10,
      };

      it('should create an isochrones request with transit profile (multimodal, nested options, date_time)', () => {
        const transitSettings = {
          costing: {
            pedestrian: { use_ferry: 0.5, walking_speed: 5.1 },
            transit: { use_bus: 0.5, use_rail: 1, use_transfers: 0.5 },
          },
          directions: {
            alternates: 0,
            exclude_polygons: [],
          },
        } as unknown as Settings;
        const result = buildIsochronesRequest({
          ...mockParams,
          settings: transitSettings,
        });

        expect(result).toEqual({
          json: {
            polygons: true,
            denoise: 0.5,
            generalize: 10,
            show_locations: true,
            costing: 'multimodal',
            costing_options: {
              pedestrian: { use_ferry: 0.5, walking_speed: 5.1 },
              transit: { use_bus: 0.5, use_rail: 1, use_transfers: 0.5 },
            },
            contours: [{ time: 10 }, { time: 20 }, { time: 30 }],
            locations: [{ lon: -118.2437, lat: 34.0522, type: 'break' }],
            units: 'kilometers',
            id: 'valhalla_isochrones_lonlat_-118.2437,34.0522_range_30_interval_10',
            date_time: { type: 1, value: '2023-01-01T12:00' },
          },
        });
      });

      it('should create an isochrones request with bicycle profile', () => {
        const params: IsochronesRequestParams = {
          ...mockParams,
          profile: 'bicycle',
        };

        const result = buildIsochronesRequest(params);

        expect(result.json.costing).toBe('bicycle');
        expect(result.json.costing_options).toEqual({
          bicycle: mockSettings.costing,
        });
      });

      it('should generate correct contours for different maxRange and interval', () => {
        const params: IsochronesRequestParams = {
          ...mockParams,
          maxRange: 20,
          interval: 5,
        };

        const result = buildIsochronesRequest(params);

        expect(result.json.contours).toEqual([
          { time: 5 },
          { time: 10 },
          { time: 15 },
          { time: 20 },
        ]);
      });

      it('should generate unique ID based on parameters', () => {
        const params: IsochronesRequestParams = {
          ...mockParams,
          maxRange: 45,
          interval: 15,
        };

        const result = buildIsochronesRequest(params);

        expect(result.json.id).toBe(
          'valhalla_isochrones_lonlat_-118.2437,34.0522_range_45_interval_15'
        );
      });
    });

    describe('makeContours', () => {
      it('should create contours from maxRange and interval', () => {
        const result = makeContours({ maxRange: 30, interval: 10 });

        expect(result).toEqual([{ time: 10 }, { time: 20 }, { time: 30 }]);
      });

      it('should create contours with different values', () => {
        const result = makeContours({ maxRange: 20, interval: 5 });

        expect(result).toEqual([
          { time: 5 },
          { time: 10 },
          { time: 15 },
          { time: 20 },
        ]);
      });

      it('should handle maxRange smaller than interval', () => {
        const result = makeContours({ maxRange: 5, interval: 10 });

        expect(result).toEqual([{ time: 5 }]);
      });

      it('should handle maxRange equal to 0', () => {
        const result = makeContours({ maxRange: 0, interval: 10 });

        expect(result).toEqual([]);
      });

      it('should handle negative maxRange', () => {
        const result = makeContours({ maxRange: -10, interval: 5 });

        expect(result).toEqual([]);
      });
    });

    describe('makeLocations', () => {
      const mockWaypoints: ActiveWaypoints = [
        {
          title: 'Start',
          description: 'Starting point',
          selected: true,
          addresslnglat: [-74.006, 40.7128],
          sourcelnglat: [-74.006, 40.7128],
          displaylnglat: [-74.006, 40.7128],
          key: 1,
          addressindex: 0,
        },
        {
          title: 'Via 1',
          description: 'Via point 1',
          selected: true,
          addresslnglat: [-118.2437, 34.0522],
          sourcelnglat: [-118.2437, 34.0522],
          displaylnglat: [-118.2437, 34.0522],
          key: 2,
          addressindex: 1,
        },
        {
          title: 'Via 2',
          description: 'Via point 2',
          selected: true,
          addresslnglat: [-87.6298, 41.8781],
          sourcelnglat: [-87.6298, 41.8781],
          displaylnglat: [-87.6298, 41.8781],
          key: 3,
          addressindex: 2,
        },
        {
          title: 'End',
          description: 'Ending point',
          selected: true,
          addresslnglat: [-122.4194, 37.7749],
          sourcelnglat: [-122.4194, 37.7749],
          displaylnglat: [-122.4194, 37.7749],
          key: 4,
          addressindex: 3,
        },
      ];

      it('should create locations from waypoints with correct types', () => {
        const result = makeLocations(mockWaypoints);

        expect(result).toEqual([
          { lon: -74.006, lat: 40.7128, type: 'break' },
          { lon: -118.2437, lat: 34.0522, type: 'via' },
          { lon: -87.6298, lat: 41.8781, type: 'via' },
          { lon: -122.4194, lat: 37.7749, type: 'break' },
        ]);
      });

      it('should create locations from single waypoint', () => {
        const singleWaypoint: ActiveWaypoints = [mockWaypoints[0]!];

        const result = makeLocations(singleWaypoint);

        expect(result).toEqual([{ lon: -74.006, lat: 40.7128, type: 'break' }]);
      });

      it('should create locations from two waypoints', () => {
        const twoWaypoints: ActiveWaypoints = mockWaypoints.slice(0, 2);

        const result = makeLocations(twoWaypoints);

        expect(result).toEqual([
          { lon: -74.006, lat: 40.7128, type: 'break' },
          { lon: -118.2437, lat: 34.0522, type: 'break' },
        ]);
      });

      it('should create locations from empty waypoints array', () => {
        const result = makeLocations([]);

        expect(result).toEqual([]);
      });
    });
  });
});
