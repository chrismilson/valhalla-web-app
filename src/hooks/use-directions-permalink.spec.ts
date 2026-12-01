import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useDirectionsPermalink } from './use-directions-permalink';

const mockNavigate = vi.fn();
const mockRefetchDirections = vi.fn();
const mockSetWaypointFromCoords = vi.fn().mockResolvedValue([]);

vi.mock('@tanstack/react-router', () => ({
  useNavigate: vi.fn(() => mockNavigate),
}));

vi.mock('@/utils/parse-url-params', () => ({
  parseUrlParams: vi.fn(() => ({})),
}));

const mockWaypoints: {
  id: string;
  geocodeResults: {
    selected: boolean;
    sourcelnglat: [number, number];
    title?: string;
  }[];
  userInput: string;
}[] = [];

vi.mock('@/stores/directions-store', () => {
  const useDirectionsStore = Object.assign(
    vi.fn((selector) => selector({ waypoints: mockWaypoints })),
    { getState: () => ({ waypoints: mockWaypoints }) }
  );
  return { useDirectionsStore };
});

vi.mock('@/hooks/use-directions-queries', () => ({
  useDirectionsQuery: vi.fn(() => ({
    refetch: mockRefetchDirections,
  })),
  useSetWaypointFromCoords: vi.fn(() => ({
    setWaypointFromCoords: mockSetWaypointFromCoords,
  })),
}));

const mockUrlParams = async (params: Record<string, string>) => {
  const parseUrlParams = await import('@/utils/parse-url-params');
  vi.mocked(parseUrlParams.parseUrlParams).mockReturnValue(params);
};

describe('useDirectionsPermalink', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWaypoints.length = 0;
  });

  it('should process URL params with valid coordinates (Berlin)', async () => {
    await mockUrlParams({
      wps: '13.365016850476763,52.483706198952575,13.422421655040836,52.49336042169804',
    });

    renderHook(() => useDirectionsPermalink(true));

    expect(mockSetWaypointFromCoords).toHaveBeenCalledTimes(2);
    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(
      13.365016850476763,
      52.483706198952575,
      0,
      { isPermalink: true }
    );
    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(
      13.422421655040836,
      52.49336042169804,
      1,
      { isPermalink: true }
    );
    expect(mockRefetchDirections).toHaveBeenCalledTimes(1);
  });

  it('should process URL params with valid coordinates where lng > 90 (Singapore)', async () => {
    await mockUrlParams({
      wps: '103.66492937866911,1.4827280571964963,103.66421854954496,1.4840285187178779',
    });

    renderHook(() => useDirectionsPermalink(true));

    expect(mockSetWaypointFromCoords).toHaveBeenCalledTimes(2);
    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(
      103.66492937866911,
      1.4827280571964963,
      0,
      { isPermalink: true }
    );
    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(
      103.66421854954496,
      1.4840285187178779,
      1,
      { isPermalink: true }
    );
  });

  it('should skip truly invalid coordinates from URL', async () => {
    await mockUrlParams({ wps: '999,999' });

    renderHook(() => useDirectionsPermalink(true));

    expect(mockSetWaypointFromCoords).not.toHaveBeenCalled();
  });

  it('should handle coordinates near edge of valid range', async () => {
    await mockUrlParams({ wps: '179.9,89,-179.9,-89' });

    renderHook(() => useDirectionsPermalink(true));

    expect(mockSetWaypointFromCoords).toHaveBeenCalledTimes(2);
    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(179.9, 89, 0, {
      isPermalink: true,
    });
    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(-179.9, -89, 1, {
      isPermalink: true,
    });
  });

  it('should hydrate only once across re-renders', async () => {
    await mockUrlParams({ wps: '13.4,52.5,10,48' });

    const { rerender } = renderHook(() => useDirectionsPermalink(true));
    rerender();

    expect(mockSetWaypointFromCoords).toHaveBeenCalledTimes(2);
    expect(mockRefetchDirections).toHaveBeenCalledTimes(1);
  });

  it('should do nothing while disabled and hydrate once enabled', async () => {
    await mockUrlParams({ wps: '13.4,52.5,10,48' });

    const { rerender } = renderHook(
      ({ enabled }) => useDirectionsPermalink(enabled),
      { initialProps: { enabled: false } }
    );

    expect(mockSetWaypointFromCoords).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();

    rerender({ enabled: true });

    expect(mockSetWaypointFromCoords).toHaveBeenCalledTimes(2);
  });

  it('should sync waypoints to URL', () => {
    mockWaypoints.push(
      {
        id: '0',
        geocodeResults: [{ selected: true, sourcelnglat: [13.4, 52.5] }],
        userInput: 'Berlin',
      },
      {
        id: '1',
        geocodeResults: [{ selected: true, sourcelnglat: [10.0, 48.0] }],
        userInput: 'Munich',
      }
    );

    renderHook(() => useDirectionsPermalink(true));

    expect(mockNavigate).toHaveBeenCalledWith({
      search: expect.any(Function),
      hash: true,
      replace: true,
    });

    const navigateCall = mockNavigate.mock.calls[0]?.[0] as {
      search: (prev: Record<string, unknown>) => Record<string, unknown>;
    };
    expect(navigateCall.search({}).wps).toBe('13.4,52.5,10,48');
  });

  it('should serialize human-readable titles into the wpn param', () => {
    mockWaypoints.push(
      {
        id: '0',
        geocodeResults: [
          {
            selected: true,
            sourcelnglat: [13.4, 52.5],
            title: 'Berlin, Germany',
          },
        ],
        userInput: 'Berlin',
      },
      {
        id: '1',
        geocodeResults: [
          {
            selected: true,
            sourcelnglat: [10.0, 48.0],
            // Coordinates-only waypoint (map click): no human name.
            title: '10.000000, 48.000000',
          },
        ],
        userInput: '10.000000, 48.000000',
      }
    );

    renderHook(() => useDirectionsPermalink(true));

    const navigateCall = mockNavigate.mock.calls[0]?.[0] as {
      search: (prev: Record<string, unknown>) => Record<string, unknown>;
    };
    const search = navigateCall.search({});
    expect(search.wps).toBe('13.4,52.5,10,48');
    // Names stay aligned with the wps pairs; empty slot for the coord one.
    // The router's serializer JSON-encodes the array on write.
    expect(search.wpn).toEqual(['Berlin, Germany', '']);
  });

  it('should omit wpn when every waypoint is coordinates-only', () => {
    mockWaypoints.push({
      id: '0',
      geocodeResults: [
        {
          selected: true,
          sourcelnglat: [13.4, 52.5],
          title: '13.400000, 52.500000',
        },
      ],
      userInput: '13.400000, 52.500000',
    });

    renderHook(() => useDirectionsPermalink(true));

    const navigateCall = mockNavigate.mock.calls[0]?.[0] as {
      search: (prev: Record<string, unknown>) => Record<string, unknown>;
    };
    expect(navigateCall.search({}).wpn).toBeUndefined();
  });

  it('should hydrate waypoint titles from the wpn param', async () => {
    await mockUrlParams({
      wps: '13.4,52.5,10,48',
      wpn: '["Berlin, Germany","Munich, Germany"]',
    });

    renderHook(() => useDirectionsPermalink(true));

    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(13.4, 52.5, 0, {
      isPermalink: true,
      name: 'Berlin, Germany',
    });
    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(10, 48, 1, {
      isPermalink: true,
      name: 'Munich, Germany',
    });
  });

  it('should fall back to coordinates when wpn is absent or malformed', async () => {
    await mockUrlParams({ wps: '13.4,52.5,10,48', wpn: 'not json[' });

    renderHook(() => useDirectionsPermalink(true));

    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(13.4, 52.5, 0, {
      isPermalink: true,
      name: undefined,
    });
    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(10, 48, 1, {
      isPermalink: true,
      name: undefined,
    });
  });

  it('should skip non-string entries in wpn', async () => {
    await mockUrlParams({
      wps: '13.4,52.5',
      wpn: '[null,"Berlin, Germany"]',
    });

    renderHook(() => useDirectionsPermalink(true));

    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(13.4, 52.5, 0, {
      isPermalink: true,
      name: undefined,
    });
  });

  it('should unwrap a double-encoded wpn array (older build URLs)', async () => {
    // Older builds JSON-stringified the array before the router's search
    // serializer wrapped it again, producing this double-encoded form.
    await mockUrlParams({
      wps: '13.4,52.5',
      wpn: '"[\\"Berlin, Germany\\",\\"Munich, Germany\\"]"',
    });

    renderHook(() => useDirectionsPermalink(true));

    expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(13.4, 52.5, 0, {
      isPermalink: true,
      name: 'Berlin, Germany',
    });
  });
});
