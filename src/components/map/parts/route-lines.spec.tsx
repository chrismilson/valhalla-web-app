import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { RouteLines } from './route-lines';

const mockSource = vi.fn();
const mockLayer = vi.fn();

vi.mock('react-map-gl/maplibre', () => ({
  Source: (props: Record<string, unknown>) => {
    mockSource(props);
    return <div data-testid="source">{props.children as React.ReactNode}</div>;
  },
  Layer: (props: Record<string, unknown>) => {
    mockLayer(props);
    return <div data-testid="layer" />;
  },
}));

const mockUseDirectionsStore = vi.fn();

vi.mock('@/stores/directions-store', () => ({
  useDirectionsStore: (selector: (state: unknown) => unknown) =>
    mockUseDirectionsStore(selector),
}));

// Minimal polyline encoder (precision 6, same scheme the decoder expects) so
// leg shapes in fixtures decode to known coordinates.
const encodeValue = (value: number): string => {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  out += String.fromCharCode(v + 63);
  return out;
};

const encodeShape = (coords: [number, number][]): string => {
  let out = '';
  let prevLat = 0;
  let prevLng = 0;
  for (const [lat, lng] of coords) {
    const latDelta = Math.round(lat * 1e6) - prevLat;
    const lngDelta = Math.round(lng * 1e6) - prevLng;
    prevLat = Math.round(lat * 1e6);
    prevLng = Math.round(lng * 1e6);
    out += encodeValue(latDelta) + encodeValue(lngDelta);
  }
  return out;
};

const maneuver = (
  travel_mode: string,
  begin_shape_index = 0,
  end_shape_index = 1
) => ({
  travel_mode,
  begin_shape_index,
  end_shape_index,
});

const createMockState = (overrides = {}) => ({
  results: {
    data: {
      decodedGeometry: [
        [50, 10],
        [51, 11],
      ],
      trip: {
        summary: { length: 100, time: 3600 },
        legs: [
          {
            shape: encodeShape([
              [50, 10],
              [51, 11],
            ]),
            maneuvers: [maneuver('drive')],
          },
        ],
      },
      alternates: [],
    },
    show: { [-1]: true },
  },
  successful: true,
  activeRouteIndex: -1,
  ...overrides,
});

describe('RouteLines', () => {
  beforeEach(() => {
    mockSource.mockClear();
    mockLayer.mockClear();
    mockUseDirectionsStore.mockClear();
  });

  it('should render nothing when results data is null', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = { results: { data: null, show: {} }, successful: false };
      return selector(state);
    });

    const { container } = render(<RouteLines />);

    expect(container.firstChild).toBeNull();
  });

  it('should render nothing when not successful', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState({ successful: false });
      return selector(state);
    });

    const { container } = render(<RouteLines />);

    expect(container.firstChild).toBeNull();
  });

  it('should render Source when data is valid', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    expect(mockSource).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'routes', type: 'geojson' })
    );
  });

  it('should render the route line layers', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    const layerIds = mockLayer.mock.calls.map((call) => call[0]?.id);
    expect(layerIds).toEqual([
      'routes-outline',
      'routes-line',
      'routes-walk',
      'routes-transit',
      'routes-transit-core',
      'routes-transit-overlay',
      'routes-bicycle',
      'routes-bicycle-core',
      'routes-hit-target',
    ]);
  });

  it('should render outline layer with white color', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    expect(mockLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'routes-outline',
        type: 'line',
        paint: {
          'line-color': '#FFF',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5, 16, 10],
          'line-opacity': 1,
        },
      })
    );
  });

  it('should render the solid line layer with dynamic color', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    expect(mockLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'routes-line',
        type: 'line',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 16, 5],
          'line-opacity': ['case', ['get', 'isActive'], 1, 0.5],
        },
      })
    );
  });

  it('should convert lat/lng to lng/lat format', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    const sourceCall = mockSource.mock.calls[0]?.[0];
    const coords = sourceCall?.data.features[0].geometry.coordinates;
    expect(coords[0]).toEqual([10, 50]);
    expect(coords[1]).toEqual([11, 51]);
  });

  it('should label features with the leg travel mode', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    const sourceCall = mockSource.mock.calls[0]?.[0];
    expect(sourceCall?.data.features[0].properties.travelMode).toBe('drive');
  });

  it('should emit one feature per travel-mode run in a leg', () => {
    // leg shape: (50,10) (51,11) (52,12) (53,13) — walk, transit, walk
    const shape = encodeShape([
      [50, 10],
      [51, 11],
      [52, 12],
      [53, 13],
    ]);
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState({
        results: {
          data: {
            decodedGeometry: [],
            trip: {
              summary: { length: 100, time: 3600 },
              legs: [
                {
                  shape,
                  maneuvers: [
                    maneuver('walk', 0, 1),
                    maneuver('transit', 1, 2),
                    maneuver('walk', 2, 3),
                  ],
                },
              ],
            },
            alternates: [],
          },
          show: { [-1]: true },
        },
        successful: true,
        activeRouteIndex: -1,
      });
      return selector(state);
    });

    render(<RouteLines />);

    const sourceCall = mockSource.mock.calls[0]?.[0];
    const features = sourceCall?.data.features as {
      properties: { travelMode: string };
      geometry: { coordinates: number[][] };
    }[];
    expect(features.map((f) => f.properties.travelMode)).toEqual([
      'walk',
      'transit',
      'walk',
    ]);
    expect(features[0]!.geometry.coordinates).toEqual([
      [10, 50],
      [11, 51],
    ]);
    expect(features[1]!.geometry.coordinates).toEqual([
      [11, 51],
      [12, 52],
    ]);
    expect(features[2]!.geometry.coordinates).toEqual([
      [12, 52],
      [13, 53],
    ]);
  });

  it('should merge consecutive maneuvers of the same mode', () => {
    const shape = encodeShape([
      [50, 10],
      [51, 11],
      [52, 12],
    ]);
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState({
        results: {
          data: {
            decodedGeometry: [],
            trip: {
              summary: { length: 100, time: 3600 },
              legs: [
                {
                  shape,
                  maneuvers: [maneuver('drive', 0, 1), maneuver('drive', 1, 2)],
                },
              ],
            },
            alternates: [],
          },
          show: { [-1]: true },
        },
        successful: true,
        activeRouteIndex: -1,
      });
      return selector(state);
    });

    render(<RouteLines />);

    const sourceCall = mockSource.mock.calls[0]?.[0];
    const features = sourceCall?.data.features;
    expect(features).toHaveLength(1);
    expect(features[0].properties.travelMode).toBe('drive');
    expect(features[0].geometry.coordinates).toEqual([
      [10, 50],
      [11, 51],
      [12, 52],
    ]);
  });

  it('should apply mode-specific styling to the walk layer', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    expect(mockLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'routes-walk',
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        filter: ['==', ['get', 'travelMode'], 'walk'],
        paint: expect.objectContaining({ 'line-dasharray': [0.1, 1.8] }),
      })
    );
  });

  it('should style transit as rails with dashed ties over a solid bed', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    expect(mockLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'routes-transit',
        filter: ['==', ['get', 'travelMode'], 'transit'],
        paint: expect.objectContaining({ 'line-color': ['get', 'color'] }),
      })
    );
    expect(mockLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'routes-transit-core',
        filter: ['==', ['get', 'travelMode'], 'transit'],
        paint: expect.objectContaining({ 'line-color': '#FFF' }),
      })
    );
    expect(mockLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'routes-transit-overlay',
        filter: ['==', ['get', 'travelMode'], 'transit'],
        paint: expect.objectContaining({ 'line-dasharray': [0.3, 1.4] }),
      })
    );
  });

  it('should style bicycle as a tread over a white groove', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState();
      return selector(state);
    });

    render(<RouteLines />);

    expect(mockLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'routes-bicycle',
        filter: ['==', ['get', 'travelMode'], 'bicycle'],
        paint: expect.objectContaining({ 'line-dasharray': [2, 0.5] }),
      })
    );
    expect(mockLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'routes-bicycle-core',
        filter: ['==', ['get', 'travelMode'], 'bicycle'],
        paint: expect.objectContaining({ 'line-color': '#FFF' }),
      })
    );
  });

  it('should fall back to a single solid feature when the trip has no legs', () => {
    mockUseDirectionsStore.mockImplementation((selector) => {
      const state = createMockState({
        results: {
          data: {
            decodedGeometry: [
              [50, 10],
              [51, 11],
            ],
            trip: { summary: { length: 100, time: 3600 }, legs: [] },
            alternates: [],
          },
          show: { [-1]: true },
        },
        successful: true,
        activeRouteIndex: -1,
      });
      return selector(state);
    });

    render(<RouteLines />);

    const sourceCall = mockSource.mock.calls[0]?.[0];
    const features = sourceCall?.data.features;
    expect(features).toHaveLength(1);
    expect(features[0].properties.travelMode).toBe('drive');
    expect(features[0].geometry.coordinates).toEqual([
      [10, 50],
      [11, 51],
    ]);
  });
});
