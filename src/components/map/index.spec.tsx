import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  waitFor,
  fireEvent,
  act,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MapComponent } from './index';
import { formatDistanceToNow } from 'date-fns';

const mockToast = vi.hoisted(() => ({
  error: vi.fn(),
}));

const mockQueryRenderedFeatures = vi.hoisted(() =>
  vi.fn(() => [] as unknown[])
);
const mockGetLayer = vi.hoisted(() => vi.fn((): unknown => true));
const mockMapRef = vi.hoisted(() => ({
  getCenter: vi.fn(() => ({ lng: 13.4, lat: 52.5 })),
  getZoom: vi.fn(() => 10),
  fitBounds: vi.fn(),
  flyTo: vi.fn(),
  getMap: vi.fn(() => ({
    getCanvas: vi.fn(() => ({ style: { cursor: '' } })),
    queryRenderedFeatures: mockQueryRenderedFeatures,
    getLayer: mockGetLayer,
  })),
}));

vi.mock('react-map-gl/maplibre', async () => {
  const React = await import('react');
  return {
    // eslint-disable-next-line react/display-name
    Map: React.forwardRef(
      (
        {
          children,
          onClick,
          onDblClick,
          onContextMenu,
          onTouchStart,
          ...props
        }: {
          children?: React.ReactNode;
          onClick?: (e: unknown) => void;
          onDblClick?: (e: unknown) => void;
          onContextMenu?: (e: unknown) => void;
          onTouchStart?: (e: unknown) => void;
          longitude?: number;
          latitude?: number;
          zoom?: number;
        },
        ref: React.Ref<typeof mockMapRef>
      ) => {
        // Set up the ref to return our mock map
        React.useImperativeHandle(ref, () => mockMapRef);

        return (
          <div
            data-testid="map"
            data-longitude={props.longitude}
            data-latitude={props.latitude}
            data-zoom={props.zoom}
            onClick={(e: React.MouseEvent) => {
              onClick?.({
                lngLat: { lng: 13.4, lat: 52.5 },
                point: { x: 100, y: 100 },
                originalEvent: e,
              });
            }}
            onDoubleClick={() => {
              onDblClick?.({
                lngLat: { lng: 13.4, lat: 52.5 },
                point: { x: 100, y: 100 },
              });
            }}
            onContextMenu={(e: React.MouseEvent) => {
              e.preventDefault();
              onContextMenu?.({
                lngLat: { lng: 13.4, lat: 52.5 },
                point: { x: 100, y: 100 },
              });
            }}
            onTouchStart={(e: React.TouchEvent) => {
              onTouchStart?.({
                lngLat: { lng: 13.4, lat: 52.5 },
                point: { x: 100, y: 100 },
                originalEvent: e,
              });
            }}
          >
            {children}
          </div>
        );
      }
    ),
    Marker: vi.fn(({ children, longitude, latitude, anchor }) => (
      <div
        data-testid="marker"
        data-lng={longitude}
        data-lat={latitude}
        data-anchor={anchor}
      >
        {children}
      </div>
    )),
    Popup: vi.fn(({ children }) => <div data-testid="popup">{children}</div>),
    NavigationControl: vi.fn(() => (
      <div data-testid="navigation-control">Nav</div>
    )),
    useMap: vi.fn(() => ({ current: mockMapRef })),
  };
});

const mockUseParams = vi.hoisted(() =>
  vi.fn(() => ({ activeTab: 'directions' }))
);

vi.mock('@tanstack/react-router', () => ({
  useParams: mockUseParams,
  useSearch: vi.fn(() => ({ profile: 'bicycle', style: undefined })),
  useNavigate: vi.fn(() => vi.fn()),
}));

const mockCommonState = vi.hoisted(() => ({
  coordinates: [] as number[][],
  directionsPanelOpen: true,
  settingsPanelOpen: false,
}));
const mockToggleDirections = vi.hoisted(() => vi.fn());

vi.mock('@/stores/common-store', () => ({
  useCommonStore: Object.assign(
    vi.fn((selector) => {
      const state = {
        ...mockCommonState,
        updateSettings: vi.fn(),
        toggleDirections: mockToggleDirections,
      };
      return selector(state);
    }),
    {
      getState: () => ({
        ...mockCommonState,
        updateSettings: vi.fn(),
        toggleDirections: mockToggleDirections,
      }),
    }
  ),
}));

const mockUseDirectionsStore = vi.fn();

vi.mock('@/stores/directions-store', () => ({
  useDirectionsStore: (selector: (state: unknown) => unknown) =>
    mockUseDirectionsStore(selector),
}));

const createMockDirectionsState = (overrides = {}) => ({
  waypoints: [],
  results: { data: null, show: {} },
  successful: false,
  activeRouteIndex: 0,
  ...overrides,
});

const mockIsochronesState = vi.hoisted(() => ({
  geocodeResults: [] as unknown[],
  updateTextInput: vi.fn(),
}));

vi.mock('@/stores/isochrones-store', () => ({
  useIsochronesStore: vi.fn((selector) => selector(mockIsochronesState)),
}));

const mockMapSearchState = vi.hoisted(() => ({
  geocodeResults: [] as unknown[],
  updateTextInput: vi.fn(),
}));

vi.mock('@/stores/map-search-store', () => ({
  useMapSearchStore: vi.fn((selector) => selector(mockMapSearchState)),
}));

const mockDirectionsRefetch = vi.hoisted(() => vi.fn());
const mockIsochronesRefetch = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/use-directions-queries', () => ({
  useDirectionsQuery: vi.fn(() => ({
    refetch: mockDirectionsRefetch,
  })),
  useSetWaypointFromCoords: vi.fn(() => ({
    setWaypointFromCoords: vi.fn().mockResolvedValue([]),
  })),
}));

vi.mock('@/hooks/use-isochrones-queries', () => ({
  useIsochronesQuery: vi.fn(() => ({
    refetch: mockIsochronesRefetch,
  })),
  useReverseGeocodeIsochrones: vi.fn(() => ({
    reverseGeocode: vi.fn().mockResolvedValue([]),
  })),
}));

const mockDawarichLocationsQuery = vi.hoisted(() =>
  vi.fn(
    (): {
      data:
        | {
            id: string;
            name: string;
            latitude: number;
            longitude: number;
            timestamp: number;
          }[]
        | undefined;
    } => ({
      data: undefined,
    })
  )
);

vi.mock('@/hooks/use-dawarich-queries', () => ({
  useDawarichLocationsQuery: mockDawarichLocationsQuery,
}));

vi.mock('./parts/dawarich-locate', () => ({
  DawarichLocate: vi.fn(() => (
    <div data-testid="dawarich-locate">Dawarich Locate</div>
  )),
}));

vi.mock('./map-style-control', () => ({
  MapStyleControl: vi.fn(() => (
    <div data-testid="map-style-control">Style Control</div>
  )),
}));

vi.mock('./draw-control', () => ({
  DrawControl: vi.fn(() => <div data-testid="draw-control">Draw Control</div>),
}));

vi.mock('./parts/route-lines', () => ({
  RouteLines: vi.fn(() => <div data-testid="route-lines">Route Lines</div>),
}));

vi.mock('./parts/highlight-segment', () => ({
  HighlightSegment: vi.fn(() => (
    <div data-testid="highlight-segment">Highlight</div>
  )),
}));

vi.mock('./parts/isochrone-polygons', () => ({
  IsochronePolygons: vi.fn(() => (
    <div data-testid="isochrone-polygons">Isochrone</div>
  )),
}));

vi.mock('./parts/isochrone-locations', () => ({
  IsochroneLocations: vi.fn(() => (
    <div data-testid="isochrone-locations">Locations</div>
  )),
}));

vi.mock('./parts/heightgraph-hover-marker', () => ({
  HeightgraphHoverMarker: vi.fn(() => (
    <div data-testid="heightgraph-hover-marker">Hover Marker</div>
  )),
}));

vi.mock('./parts/brand-logos', () => ({
  BrandLogos: vi.fn(() => <div data-testid="brand-logos">Logos</div>),
}));

vi.mock('./parts/tool-button', () => ({
  ToolButton: vi.fn(
    ({
      title,
      onClick,
      disabled,
      'data-testid': testId,
    }: {
      title: string;
      onClick: () => void;
      disabled?: boolean;
      'data-testid'?: string;
    }) => (
      <button
        aria-label={title}
        onClick={onClick}
        disabled={disabled}
        data-testid={testId}
      >
        {title}
      </button>
    )
  ),
}));

vi.mock('./parts/map-search', () => ({
  MapSearch: vi.fn(({ leadingControl }: { leadingControl?: ReactNode }) => (
    <div data-testid="map-search">
      {leadingControl}
      Map Search
    </div>
  )),
}));

vi.mock('./parts/place-details-panel', () => ({
  PlaceDetailsPanel: vi.fn(({ onClose }) => (
    <div data-testid="place-details-panel">
      <button onClick={onClose}>Close</button>
    </div>
  )),
}));

vi.mock('./parts/tiles-info-popup', () => ({
  TilesInfoPopup: vi.fn(({ onClose }) => (
    <div data-testid="tiles-info-popup">
      <button onClick={onClose}>Close Tiles Popup</button>
    </div>
  )),
}));

vi.mock('./utils', () => ({
  getInitialMapStyle: vi.fn(() => 'pmtiles'),
  getCustomStyle: vi.fn(() => null),
  getMapStyleUrl: vi.fn((style: string) => `https://example.com/${style}.json`),
  getInitialMapPosition: vi.fn(() => ({
    center: [13.4, 52.5],
    zoom: 10,
  })),
  formatMapHash: vi.fn(() => 'map=10/52.5/13.4'),
  LAST_CENTER_KEY: 'last_center',
}));

vi.mock('sonner', () => ({
  toast: mockToast,
}));

describe('MapComponent', () => {
  let localStorageMock: Record<string, string>;

  beforeEach(() => {
    localStorageMock = {};
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
      (key: string, value: string) => {
        localStorageMock[key] = value;
      }
    );
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(
      (key: string) => localStorageMock[key] ?? null
    );

    vi.clearAllMocks();
    mockDawarichLocationsQuery.mockReturnValue({ data: undefined });
    mockUseDirectionsStore.mockImplementation((selector) =>
      selector(createMockDirectionsState())
    );
    mockCommonState.coordinates = [];
    mockCommonState.directionsPanelOpen = true;
    mockIsochronesState.geocodeResults = [];
    mockMapSearchState.geocodeResults = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should render without crashing', () => {
    expect(() => render(<MapComponent />)).not.toThrow();
  });

  it('should render the map container', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('map')).toBeInTheDocument();
  });

  it('should render navigation control', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('navigation-control')).toBeInTheDocument();
  });

  it('should render the dawarich locate control', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('dawarich-locate')).toBeInTheDocument();
  });

  it('should render draw control', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('draw-control')).toBeInTheDocument();
  });

  it('should render map style control', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('map-style-control')).toBeInTheDocument();
  });

  it('should render route lines component', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('route-lines')).toBeInTheDocument();
  });

  it('should render highlight segment component', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('highlight-segment')).toBeInTheDocument();
  });

  it('should render isochrone polygons component', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('isochrone-polygons')).toBeInTheDocument();
  });

  it('should render isochrone locations component', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('isochrone-locations')).toBeInTheDocument();
  });

  it('should render brand logos', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('brand-logos')).toBeInTheDocument();
  });

  it('should render heightgraph hover marker', () => {
    render(<MapComponent />);
    expect(screen.getByTestId('heightgraph-hover-marker')).toBeInTheDocument();
  });

  it('should render Open in OpenStreetMap button', () => {
    render(<MapComponent />);
    expect(
      screen.getByRole('button', { name: 'Open on osm.org' })
    ).toBeInTheDocument();
  });

  it('should have Open in OpenStreetMap button that can be clicked', async () => {
    const user = userEvent.setup();
    render(<MapComponent />);

    const osmButton = screen.getByRole('button', {
      name: 'Open on osm.org',
    });
    expect(osmButton).toBeInTheDocument();

    await user.click(osmButton);
  });

  it('should show the sidebar opener and map search when the sidebar is closed', () => {
    mockCommonState.directionsPanelOpen = false;
    render(<MapComponent />);

    expect(screen.getByTestId('open-sidebar-button')).toBeInTheDocument();
    expect(screen.getByTestId('map-search')).toBeInTheDocument();
  });

  it('should not render the old tab shortcut buttons', () => {
    mockCommonState.directionsPanelOpen = false;
    render(<MapComponent />);

    expect(
      screen.queryByTestId('tab-directions-button')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('tab-isochrones-button')
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('tab-tiles-button')).not.toBeInTheDocument();
  });

  it('should call toggleDirections when the sidebar opener is clicked', async () => {
    mockCommonState.directionsPanelOpen = false;
    const user = userEvent.setup();
    render(<MapComponent />);

    await user.click(screen.getByTestId('open-sidebar-button'));

    expect(mockToggleDirections).toHaveBeenCalledTimes(1);
  });

  it('should hide the sidebar opener and map search while the sidebar is open', () => {
    render(<MapComponent />);

    expect(screen.queryByTestId('open-sidebar-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('map-search')).not.toBeInTheDocument();
  });

  it('should show info popup on map click after delay', async () => {
    vi.useFakeTimers();
    render(<MapComponent />);

    fireEvent.click(screen.getByTestId('map'));

    // popup should not appear immediately
    expect(screen.queryByTestId('place-details-panel')).not.toBeInTheDocument();

    // advance timers past the click delay (200ms)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(screen.getByTestId('popup')).toBeInTheDocument();
    expect(screen.getByTestId('place-details-panel')).toBeInTheDocument();

    vi.useRealTimers();
  });

  it('should show info popup on right click', async () => {
    render(<MapComponent />);

    fireEvent.contextMenu(screen.getByTestId('map'));

    await waitFor(() => {
      expect(screen.getByTestId('popup')).toBeInTheDocument();
      expect(screen.getByTestId('place-details-panel')).toBeInTheDocument();
    });
  });

  it('should close info popup when close is triggered', async () => {
    vi.useFakeTimers();
    render(<MapComponent />);

    fireEvent.click(screen.getByTestId('map'));

    // advance timers to show popup
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(screen.getByTestId('place-details-panel')).toBeInTheDocument();

    // use real timers for user interaction
    vi.useRealTimers();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => {
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();
    });
  });

  it('should show heightgraph toggle but disabled when directions are not successful', () => {
    render(<MapComponent />);
    const toggle = screen.getByTestId('heightgraph-toggle');
    expect(toggle).toBeInTheDocument();
    expect(toggle).toBeDisabled();
  });

  it('should refetch height data when the route changes while the heightgraph is expanded', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          range_height: [
            [0, 100],
            [10, 110],
            [20, 120],
          ],
        }),
    });
    mockUseDirectionsStore.mockImplementation((selector) =>
      selector(
        createMockDirectionsState({
          results: {
            data: {
              decodedGeometry: [
                [52.5, 13.4],
                [52.51, 13.41],
                [52.52, 13.42],
              ],
            },
            show: {},
          },
          successful: true,
        })
      )
    );

    const { rerender } = render(<MapComponent />);
    fireEvent.click(screen.getByTestId('heightgraph-toggle'));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    mockUseDirectionsStore.mockImplementation((selector) =>
      selector(
        createMockDirectionsState({
          results: {
            data: {
              decodedGeometry: [
                [52.5, 13.4],
                [52.53, 13.43],
                [52.54, 13.44],
              ],
            },
            show: {},
          },
          successful: true,
        })
      )
    );
    rerender(<MapComponent />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
    expect(vi.mocked(global.fetch).mock.calls[1]?.[1]?.body).toContain(
      '"lat":52.54'
    );
  });

  it('should refetch height data when the active route changes while the heightgraph is expanded', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          range_height: [
            [0, 100],
            [10, 110],
            [20, 120],
          ],
        }),
    });
    const results = {
      data: {
        decodedGeometry: [
          [52.5, 13.4],
          [52.51, 13.41],
          [52.52, 13.42],
        ],
        alternates: [
          {
            decodedGeometry: [
              [52.5, 13.4],
              [52.55, 13.45],
              [52.56, 13.46],
            ],
          },
        ],
      },
      show: {},
    };
    mockUseDirectionsStore.mockImplementation((selector) =>
      selector(createMockDirectionsState({ results, successful: true }))
    );

    const { rerender } = render(<MapComponent />);
    fireEvent.click(screen.getByTestId('heightgraph-toggle'));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    mockUseDirectionsStore.mockImplementation((selector) =>
      selector(
        createMockDirectionsState({
          results,
          successful: true,
          activeRouteIndex: 1,
        })
      )
    );
    rerender(<MapComponent />);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
    expect(vi.mocked(global.fetch).mock.calls[1]?.[1]?.body).toContain(
      '"lat":52.56'
    );
  });

  it('should set initial view state from getInitialMapPosition', () => {
    render(<MapComponent />);
    const map = screen.getByTestId('map');

    expect(map).toHaveAttribute('data-longitude', '13.4');
    expect(map).toHaveAttribute('data-latitude', '52.5');
    expect(map).toHaveAttribute('data-zoom', '10');
  });

  it('should close the info popup opened by right click when clicking on map again', async () => {
    render(<MapComponent />);

    fireEvent.contextMenu(screen.getByTestId('map'));

    await waitFor(() => {
      expect(screen.getByTestId('place-details-panel')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('map'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();
    });
  });

  it('should close info popup when clicking on map again', async () => {
    vi.useFakeTimers();
    render(<MapComponent />);

    fireEvent.click(screen.getByTestId('map'));

    // advance timers to show popup
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(screen.getByTestId('place-details-panel')).toBeInTheDocument();

    // click again to close
    fireEvent.click(screen.getByTestId('map'));

    // popup should close immediately (no delay for closing)
    expect(screen.queryByTestId('place-details-panel')).not.toBeInTheDocument();

    vi.useRealTimers();
  });

  describe('double-click and double-tap behavior', () => {
    it('should not show popup on double-click (zoom only)', async () => {
      vi.useFakeTimers();
      render(<MapComponent />);

      const map = screen.getByTestId('map');

      // simulate double-click: click followed quickly by dblclick
      fireEvent.click(map);
      fireEvent.doubleClick(map);

      // advance timers past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      // popup should not appear because double-click cancelled it
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();

      vi.useRealTimers();
    });

    it('should cancel pending popup when double-click occurs before delay expires', async () => {
      vi.useFakeTimers();
      render(<MapComponent />);

      const map = screen.getByTestId('map');

      // first click starts the timer
      fireEvent.click(map);

      // popup should not be visible yet
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();

      // advance only 100ms (less than 200ms delay)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });

      // double-click cancels the pending popup
      fireEvent.doubleClick(map);

      // advance past the original delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      // popup should still not appear
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();

      vi.useRealTimers();
    });

    it('should cancel pending popup on double-tap (mobile)', async () => {
      vi.useFakeTimers();
      render(<MapComponent />);

      const map = screen.getByTestId('map');

      // create a mock touch event with single finger
      const createTouchEvent = () => ({
        touches: [{ identifier: 0, target: map }],
      });

      // first tap
      fireEvent.touchStart(map, createTouchEvent());
      fireEvent.click(map);

      // popup should not be visible yet
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();

      // second tap within 300ms threshold (simulating double-tap)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      fireEvent.touchStart(map, createTouchEvent());

      // advance past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      // popup should not appear because double-tap cancelled it
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();

      vi.useRealTimers();
    });

    it('should cancel pending popup on multi-finger touch (pinch-to-zoom)', async () => {
      vi.useFakeTimers();
      render(<MapComponent />);

      const map = screen.getByTestId('map');

      // first single-finger tap starts click timer
      fireEvent.touchStart(map, {
        touches: [{ identifier: 0, target: map }],
      });
      fireEvent.click(map);

      // popup should not be visible yet
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();

      // multi-finger touch (pinch gesture) should cancel pending popup
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
      fireEvent.touchStart(map, {
        touches: [
          { identifier: 0, target: map },
          { identifier: 1, target: map },
        ],
      });

      // advance past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      // popup should not appear because multi-touch cancelled it
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();

      vi.useRealTimers();
    });

    it('should show popup on single tap after double-tap threshold passes', async () => {
      vi.useFakeTimers();
      render(<MapComponent />);

      const map = screen.getByTestId('map');

      // first tap
      fireEvent.touchStart(map, {
        touches: [{ identifier: 0, target: map }],
      });
      fireEvent.click(map);

      // wait longer than double-tap threshold (300ms) + click delay (200ms)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      // popup should appear since no second tap occurred
      expect(screen.getByTestId('place-details-panel')).toBeInTheDocument();

      vi.useRealTimers();
    });
  });

  describe('geocode candidate markers', () => {
    const geocodeResult = (overrides: Record<string, unknown> = {}) => ({
      title: 'Result',
      displaylnglat: [13.4, 52.5] as [number, number],
      key: 0,
      addressindex: 0,
      ...overrides,
    });

    const waypointsWithResults = [
      {
        id: '0',
        userInput: 'test',
        geocodeResults: [
          geocodeResult({ title: 'Selected', selected: true }),
          geocodeResult({
            title: 'Candidate A',
            addressindex: 1,
            displaylnglat: [13.3, 52.4],
          }),
          geocodeResult({
            title: 'Candidate B',
            addressindex: 2,
            displaylnglat: [13.5, 52.6],
          }),
        ],
      },
      { id: '1', userInput: '', geocodeResults: [] },
    ];

    it('should render unselected geocode results as candidate markers on the directions tab', () => {
      mockUseDirectionsStore.mockImplementation((selector) =>
        selector(createMockDirectionsState({ waypoints: waypointsWithResults }))
      );

      render(<MapComponent />);

      const markers = screen.getAllByTestId('marker');
      expect(markers).toHaveLength(3);
      expect(markers[0]).toHaveAttribute('data-lng', '13.4');
      expect(markers[1]).toHaveAttribute('data-lng', '13.3');
      expect(markers[2]).toHaveAttribute('data-lng', '13.5');
    });

    it('should not render candidate markers when the directions tab is not active', () => {
      mockUseDirectionsStore.mockImplementation((selector) =>
        selector(createMockDirectionsState({ waypoints: waypointsWithResults }))
      );

      try {
        mockUseParams.mockReturnValue({ activeTab: 'tiles' });
        render(<MapComponent />);

        const markers = screen.getAllByTestId('marker');
        expect(markers).toHaveLength(1);
        expect(markers[0]).toHaveAttribute('data-lng', '13.4');
      } finally {
        mockUseParams.mockReturnValue({ activeTab: 'directions' });
      }
    });

    it('should render unselected geocode results as candidate markers on the isochrones tab', () => {
      mockIsochronesState.geocodeResults = [
        geocodeResult({ title: 'Selected iso', selected: true }),
        geocodeResult({
          title: 'Iso candidate',
          addressindex: 1,
          displaylnglat: [13.6, 52.7],
        }),
      ];

      try {
        mockUseParams.mockReturnValue({ activeTab: 'isochrones' });
        render(<MapComponent />);

        const markers = screen.getAllByTestId('marker');
        expect(markers).toHaveLength(2);
        expect(markers[0]).toHaveAttribute('data-lng', '13.4');
        expect(markers[1]).toHaveAttribute('data-lng', '13.6');
      } finally {
        mockUseParams.mockReturnValue({ activeTab: 'directions' });
      }
    });

    it('colors candidate markers by waypoint role (origin/destination/via)', () => {
      mockUseDirectionsStore.mockImplementation((selector) =>
        selector(
          createMockDirectionsState({
            waypoints: [0, 1, 2].map((index) => ({
              id: String(index),
              userInput: '',
              geocodeResults: [
                geocodeResult({
                  title: `Candidate ${index}`,
                  addressindex: index + 1,
                  displaylnglat: [13 + index * 0.1, 52 + index * 0.1],
                }),
              ],
            })),
          })
        )
      );

      render(<MapComponent />);

      const markers = screen.getAllByTestId('marker');
      // Origin candidates green, via candidates grey, destination red —
      // matching the selected waypoint markers.
      expect(
        markers[0]!.querySelector('[data-candidate]')?.className
      ).toContain('fill-[#28a745]');
      expect(
        markers[1]!.querySelector('[data-candidate]')?.className
      ).toContain('fill-[#6c757d]');
      expect(
        markers[2]!.querySelector('[data-candidate]')?.className
      ).toContain('fill-[#dc3545]');
    });

    it('should not show the info popup when clicking a candidate marker', async () => {
      vi.useFakeTimers();
      try {
        mockUseDirectionsStore.mockImplementation((selector) =>
          selector(
            createMockDirectionsState({
              waypoints: waypointsWithResults,
              updateTextInput: vi.fn(),
            })
          )
        );

        render(<MapComponent />);

        // The click bubbles from the marker icon (a data-candidate element)
        // to the map container, like maplibre's delegated map click does.
        const candidateIcon = screen
          .getAllByTestId('marker')[1]!
          .querySelector('[data-candidate]');
        expect(candidateIcon).not.toBeNull();
        fireEvent.click(candidateIcon!);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(250);
        });

        expect(
          screen.queryByTestId('place-details-panel')
        ).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it('should exclude candidate markers from fitBounds', () => {
      mockCommonState.coordinates = [[52.5, 13.4]];
      mockUseDirectionsStore.mockImplementation((selector) =>
        selector(
          createMockDirectionsState({
            waypoints: [
              {
                id: '0',
                userInput: '',
                geocodeResults: [
                  geocodeResult({ title: 'Selected', selected: true }),
                  geocodeResult({
                    title: 'Far away candidate',
                    addressindex: 1,
                    displaylnglat: [5, 5],
                  }),
                ],
              },
              { id: '1', userInput: '', geocodeResults: [] },
            ],
          })
        )
      );

      render(<MapComponent />);

      expect(mockMapRef.fitBounds).toHaveBeenCalled();
      const bounds = mockMapRef.fitBounds.mock.calls[0]?.[0] as number[][];
      expect(bounds[0]?.[0]).toBe(13.4);
      expect(bounds[0]?.[1]).toBe(52.5);
    });

    it('should select a directions candidate when its marker is clicked', async () => {
      const mockUpdateTextInput = vi.fn();
      mockUseDirectionsStore.mockImplementation((selector) =>
        selector(
          createMockDirectionsState({
            waypoints: [
              {
                id: '0',
                userInput: '',
                geocodeResults: [
                  geocodeResult({
                    title: 'Candidate',
                    addressindex: 2,
                    displaylnglat: [13.3, 52.4],
                  }),
                ],
              },
              { id: '1', userInput: '', geocodeResults: [] },
            ],
            updateTextInput: mockUpdateTextInput,
          })
        )
      );

      render(<MapComponent />);

      await userEvent.setup().click(screen.getByLabelText('Map marker'));

      expect(mockUpdateTextInput).toHaveBeenCalledWith({
        inputValue: 'Candidate',
        index: 0,
        addressindex: 2,
      });
      expect(mockDirectionsRefetch).toHaveBeenCalled();
    });

    it('should select an isochrones candidate when its marker is clicked', async () => {
      mockIsochronesState.geocodeResults = [
        geocodeResult({
          title: 'Iso candidate',
          addressindex: 1,
          displaylnglat: [13.3, 52.4],
        }),
      ];

      try {
        mockUseParams.mockReturnValue({ activeTab: 'isochrones' });
        render(<MapComponent />);

        await userEvent.setup().click(screen.getByLabelText('Map marker'));

        expect(mockIsochronesState.updateTextInput).toHaveBeenCalledWith({
          userInput: 'Iso candidate',
          addressIndex: 1,
        });
        expect(mockIsochronesRefetch).toHaveBeenCalled();
      } finally {
        mockUseParams.mockReturnValue({ activeTab: 'directions' });
      }
    });
  });

  describe('map search tool', () => {
    const searchResult = (overrides: Record<string, unknown> = {}) => ({
      title: 'Search result',
      displaylnglat: [13.4, 52.5] as [number, number],
      key: 0,
      addressindex: 0,
      ...overrides,
    });

    it('should render search-tool results as candidate markers on the directions tab', () => {
      mockMapSearchState.geocodeResults = [
        searchResult({
          title: 'Search candidate',
          addressindex: 1,
          displaylnglat: [13.3, 52.4],
        }),
      ];

      render(<MapComponent />);

      const markers = screen.getAllByTestId('marker');
      expect(markers).toHaveLength(1);
      expect(markers[0]).toHaveAttribute('data-lng', '13.3');
      // Unselected results render as candidates.
      expect(markers[0]!.querySelector('[data-candidate]')).not.toBeNull();
    });

    it('should render search-tool results on the isochrones tab too', () => {
      mockMapSearchState.geocodeResults = [
        searchResult({ displaylnglat: [13.6, 52.7] }),
      ];

      try {
        mockUseParams.mockReturnValue({ activeTab: 'isochrones' });
        render(<MapComponent />);

        const markers = screen.getAllByTestId('marker');
        expect(markers).toHaveLength(1);
        expect(markers[0]).toHaveAttribute('data-lng', '13.6');
      } finally {
        mockUseParams.mockReturnValue({ activeTab: 'directions' });
      }
    });

    it('should render the selected search result as a solid marker', () => {
      mockMapSearchState.geocodeResults = [
        searchResult({ title: 'Pinned place', selected: true }),
        searchResult({
          title: 'Still a candidate',
          addressindex: 1,
          displaylnglat: [13.5, 52.6],
        }),
      ];

      render(<MapComponent />);

      const markers = screen.getAllByTestId('marker');
      expect(markers).toHaveLength(2);
      expect(markers[0]).toHaveAttribute('data-lng', '13.4');
      expect(markers[0]!.querySelector('[data-candidate]')).toBeNull();
      expect(markers[1]!.querySelector('[data-candidate]')).not.toBeNull();
    });

    it('should select a search candidate when its marker is clicked and fly to it', async () => {
      mockMapSearchState.geocodeResults = [
        searchResult({
          title: 'Search candidate',
          addressindex: 1,
          displaylnglat: [13.3, 52.4],
        }),
      ];

      render(<MapComponent />);

      await userEvent.setup().click(screen.getByLabelText('Map marker'));

      expect(mockMapSearchState.updateTextInput).toHaveBeenCalledWith({
        userInput: 'Search candidate',
        addressIndex: 1,
      });
      expect(mockMapRef.flyTo).toHaveBeenCalledWith({
        center: [13.3, 52.4],
      });
      expect(screen.getByTestId('place-details-panel')).toBeInTheDocument();
      // Search selection never touches the tab queries.
      expect(mockDirectionsRefetch).not.toHaveBeenCalled();
      expect(mockIsochronesRefetch).not.toHaveBeenCalled();
    });
  });

  describe('dawarich markers', () => {
    const dawarichLocation = (
      id: string,
      name: string,
      timestamp: number,
      lat = 52.48,
      lng = 13.42
    ) => ({ id, name, latitude: lat, longitude: lng, timestamp });

    const titleFor = (name: string, timestamp: number) =>
      `${name} · ${formatDistanceToNow(new Date(timestamp * 1000), {
        addSuffix: true,
      })}`;

    it('renders fetched locations as dot markers centered on the fix, with a hover tooltip and no annotation', () => {
      mockDawarichLocationsQuery.mockReturnValue({
        data: [dawarichLocation('self', 'You', 1760000000)],
      });

      render(<MapComponent />);

      const title = titleFor('You', 1760000000);

      const dot = screen.getByLabelText(title);
      expect(dot).toHaveAttribute('title', title);
      expect(dot).toHaveAttribute('data-testid', 'marker-dot');
      // Solid dot inside a wider translucent halo, colored blue.
      expect(dot.querySelector('svg')).toHaveClass('fill-[#007bff]');
      expect(dot.querySelectorAll('circle')).toHaveLength(2);
      // Centered on the fix (not bottom-anchored like the waypoint pins).
      const marker = dot.closest('[data-testid="marker"]')!;
      expect(marker).toHaveAttribute('data-lng', '13.42');
      expect(marker).toHaveAttribute('data-lat', '52.48');
      expect(marker).toHaveAttribute('data-anchor', 'center');
      // No number/initial annotation on the marker.
      expect(dot.textContent).toBe('');
    });

    it('colors each person differently: blue for self, members by stable id order', () => {
      // Listed unsorted on purpose: colors must follow the sorted ids, not
      // the API's ordering.
      mockDawarichLocationsQuery.mockReturnValue({
        data: [
          dawarichLocation('self', 'You', 1760000000),
          dawarichLocation('member-7', 'Sam', 1760000500, 52.49, 13.43),
          dawarichLocation('member-2', 'Alex', 1760000100, 52.47, 13.41),
        ],
      });

      render(<MapComponent />);

      const classOf = (name: string, timestamp: number) =>
        screen
          .getByLabelText(titleFor(name, timestamp))
          .querySelector('svg')!
          .getAttribute('class')!;

      // Self anchors on blue; members take the next palette colors in
      // sorted-id order (member-2 before member-7), regardless of the
      // order dawarich returned them.
      expect(classOf('You', 1760000000)).toContain('fill-[#007bff]');
      expect(classOf('Alex', 1760000100)).toContain('fill-[#28a745]');
      expect(classOf('Sam', 1760000500)).toContain('fill-[#6f42c1]');
    });

    it('cycles the palette when a family outgrows it', () => {
      mockDawarichLocationsQuery.mockReturnValue({
        data: [
          dawarichLocation('self', 'You', 1760000000),
          ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
            dawarichLocation(`member-${n}`, `Member ${n}`, 1760000000 + n)
          ),
        ],
      });

      render(<MapComponent />);

      // 8 member slots, 7 member colors: the 8th member (sorted last,
      // member-8) wraps back onto the first member color.
      const first = screen
        .getByLabelText(titleFor('Member 1', 1760000001))
        .querySelector('svg')!
        .getAttribute('class')!;
      const eighth = screen
        .getByLabelText(titleFor('Member 8', 1760000008))
        .querySelector('svg')!
        .getAttribute('class')!;
      expect(first).toContain('fill-[#28a745]');
      expect(eighth).toContain('fill-[#28a745]');
    });

    it('renders no dawarich markers while no locations are loaded', () => {
      render(<MapComponent />);

      expect(screen.queryByTestId('marker-dot')).not.toBeInTheDocument();
    });
  });

  describe('tiles tab behavior', () => {
    beforeEach(() => {
      mockUseParams.mockReturnValue({ activeTab: 'tiles' });
      mockQueryRenderedFeatures.mockClear();
      mockGetLayer.mockClear();
    });

    afterEach(() => {
      mockUseParams.mockReturnValue({ activeTab: 'directions' });
    });

    it('should show tiles info popup when clicking on tiles with features', async () => {
      vi.useFakeTimers();
      mockGetLayer.mockReturnValue(true);
      mockQueryRenderedFeatures.mockReturnValue([
        {
          type: 'Feature',
          sourceLayer: 'edges',
          properties: { id: '123', speed: 50 },
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 0],
              [1, 1],
            ],
          },
          layer: { id: 'valhalla-edges' },
        },
      ]);

      render(<MapComponent />);

      fireEvent.click(screen.getByTestId('map'));

      // advance timers past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      expect(screen.getByTestId('tiles-info-popup')).toBeInTheDocument();

      vi.useRealTimers();
    });

    it('should not show tiles info popup when no features are found', async () => {
      vi.useFakeTimers();
      mockGetLayer.mockReturnValue(true);
      mockQueryRenderedFeatures.mockReturnValue([]);

      render(<MapComponent />);

      fireEvent.click(screen.getByTestId('map'));

      // advance timers past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      expect(screen.queryByTestId('tiles-info-popup')).not.toBeInTheDocument();

      vi.useRealTimers();
    });

    it('should not query features when valhalla layers do not exist', async () => {
      vi.useFakeTimers();
      mockGetLayer.mockReturnValue(undefined);

      render(<MapComponent />);

      fireEvent.click(screen.getByTestId('map'));

      // advance timers past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      expect(mockQueryRenderedFeatures).not.toHaveBeenCalled();
      expect(screen.queryByTestId('tiles-info-popup')).not.toBeInTheDocument();

      vi.useRealTimers();
    });

    it('should only query available layers when some layers exist', async () => {
      vi.useFakeTimers();
      // Only edges layer exists, nodes layer does not
      mockGetLayer.mockImplementation((layerId?: string) =>
        layerId === 'valhalla-edges' ? { id: 'valhalla-edges' } : undefined
      );
      mockQueryRenderedFeatures.mockReturnValue([
        {
          type: 'Feature',
          sourceLayer: 'edges',
          properties: { id: '123' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 0],
              [1, 1],
            ],
          },
          layer: { id: 'valhalla-edges' },
        },
      ]);

      render(<MapComponent />);

      fireEvent.click(screen.getByTestId('map'));

      // advance timers past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      expect(mockQueryRenderedFeatures).toHaveBeenCalledWith(
        { x: 100, y: 100 },
        { layers: ['valhalla-edges'] }
      );

      vi.useRealTimers();
    });

    it('should close tiles info popup when close button is clicked', async () => {
      vi.useFakeTimers();
      mockGetLayer.mockReturnValue(true);
      mockQueryRenderedFeatures.mockReturnValue([
        {
          type: 'Feature',
          sourceLayer: 'edges',
          properties: { id: '123' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 0],
              [1, 1],
            ],
          },
          layer: { id: 'valhalla-edges' },
        },
      ]);

      render(<MapComponent />);

      fireEvent.click(screen.getByTestId('map'));

      // advance timers past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      expect(screen.getByTestId('tiles-info-popup')).toBeInTheDocument();

      vi.useRealTimers();

      const user = userEvent.setup();
      await user.click(
        screen.getByRole('button', { name: 'Close Tiles Popup' })
      );

      await waitFor(() => {
        expect(
          screen.queryByTestId('tiles-info-popup')
        ).not.toBeInTheDocument();
      });
    });

    it('should not show the info popup on right click in tiles tab', () => {
      render(<MapComponent />);

      fireEvent.contextMenu(screen.getByTestId('map'));

      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();
    });

    it('should not show info popup on click in tiles tab', async () => {
      vi.useFakeTimers();
      mockGetLayer.mockReturnValue(undefined);
      mockQueryRenderedFeatures.mockReturnValue([]);

      render(<MapComponent />);

      fireEvent.click(screen.getByTestId('map'));

      // advance timers past the click delay
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });

      // should not show info popup (only tiles popup behavior)
      expect(
        screen.queryByTestId('place-details-panel')
      ).not.toBeInTheDocument();

      vi.useRealTimers();
    });
  });
});
