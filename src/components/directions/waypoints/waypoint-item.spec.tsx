import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Waypoint } from './waypoint-item';

const mockReceiveGeocodeResults = vi.fn();
const mockUpdateTextInput = vi.fn();
const mockDoRemoveWaypoint = vi.fn();
const mockRefetchDirections = vi.fn();
const mockSetWaypointFromCoords = vi.fn().mockResolvedValue([]);
const mockFlyTo = vi.fn();
const mockDawarichLocate = vi.hoisted(() => vi.fn());
const mockReverseGeocode = vi.hoisted(() => vi.fn());
const { mockToastError, mockToastInfo } = vi.hoisted(() => ({
  mockToastError: vi.fn(),
  mockToastInfo: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { error: mockToastError, info: mockToastInfo },
}));

vi.mock('@/utils/photon', () => ({
  reverse_geocode: mockReverseGeocode,
}));

vi.mock('@/hooks/use-dawarich-queries', () => ({
  useDawarichLocate: vi.fn(() => mockDawarichLocate),
}));

vi.mock('react-map-gl/maplibre', () => ({
  useMap: vi.fn(() => ({ mainMap: { flyTo: mockFlyTo } })),
}));

vi.mock('@dnd-kit/sortable', () => ({
  useSortable: vi.fn(() => ({
    attributes: { role: 'button' },
    listeners: { onKeyDown: vi.fn() },
    setNodeRef: vi.fn(),
    transform: null,
    transition: null,
    isDragging: false,
  })),
}));

vi.mock('@dnd-kit/utilities', () => ({
  CSS: {
    Transform: {
      toString: vi.fn(() => null),
    },
  },
}));

vi.mock('@/stores/directions-store', () => ({
  useDirectionsStore: vi.fn((selector) =>
    selector({
      waypoints: [
        {
          id: 'wp-1',
          userInput: 'Berlin',
          geocodeResults: [
            {
              title: 'Berlin, Germany',
              addressindex: 0,
              displaylnglat: [13.4, 52.5],
              selected: true,
            },
          ],
        },
        {
          id: 'wp-2',
          userInput: 'Munich',
          geocodeResults: [],
        },
      ],
      receiveGeocodeResults: mockReceiveGeocodeResults,
      updateTextInput: mockUpdateTextInput,
      doRemoveWaypoint: mockDoRemoveWaypoint,
    })
  ),
  defaultWaypoints: [
    { id: 'default-1', userInput: '', geocodeResults: [] },
    { id: 'default-2', userInput: '', geocodeResults: [] },
  ],
}));

vi.mock('@/hooks/use-directions-queries', () => ({
  useDirectionsQuery: vi.fn(() => ({
    refetch: mockRefetchDirections,
  })),
  useSetWaypointFromCoords: vi.fn(() => ({
    setWaypointFromCoords: mockSetWaypointFromCoords,
  })),
}));

vi.mock('@/components/ui/waypoint-search', () => ({
  WaypointSearch: vi.fn(
    ({
      userInput,
      onGeocodeResults,
      onResultSelect,
      leftContent,
      rightContent,
      testId,
    }) => (
      <div data-testid={testId}>
        <span data-testid="waypoint-user-input">{userInput}</span>
        <button
          data-testid="trigger-geocode"
          onClick={() =>
            onGeocodeResults([
              { title: 'Test Result', addressindex: 0, lngLat: [0, 0] },
            ])
          }
        >
          Trigger Geocode
        </button>
        <button
          data-testid="select-result"
          onClick={() =>
            onResultSelect({
              title: 'Selected',
              addressindex: 0,
              lngLat: [0, 0],
            })
          }
        >
          Select Result
        </button>
        {leftContent}
        {rightContent}
      </div>
    )
  ),
}));

describe('Waypoint', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render without crashing', () => {
    expect(() => render(<Waypoint id="wp-1" index={0} />)).not.toThrow();
  });

  it('should render waypoint with correct index number', () => {
    render(<Waypoint id="wp-1" index={0} />);
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('should render waypoint input with testId', () => {
    render(<Waypoint id="wp-1" index={0} />);
    expect(screen.getByTestId('waypoint-input-0')).toBeInTheDocument();
  });

  it('should display user input value', () => {
    render(<Waypoint id="wp-1" index={0} />);
    expect(screen.getByTestId('waypoint-user-input')).toHaveTextContent(
      'Berlin'
    );
  });

  it('should render drag handle button', () => {
    render(<Waypoint id="wp-1" index={0} />);
    expect(
      screen.getByRole('button', { name: /Drag handle for waypoint 1/i })
    ).toBeInTheDocument();
  });

  it('should render remove waypoint button', () => {
    render(<Waypoint id="wp-1" index={0} />);
    expect(screen.getByTestId('remove-waypoint-button')).toBeInTheDocument();
  });

  it('should call receiveGeocodeResults when geocode results are received', async () => {
    const user = userEvent.setup();
    render(<Waypoint id="wp-1" index={0} />);

    await user.click(screen.getByTestId('trigger-geocode'));

    expect(mockReceiveGeocodeResults).toHaveBeenCalledWith({
      addresses: [{ title: 'Test Result', addressindex: 0, lngLat: [0, 0] }],
      index: 0,
    });
  });

  it('should call updateTextInput and refetchDirections when result is selected', async () => {
    const user = userEvent.setup();
    render(<Waypoint id="wp-1" index={0} />);

    await user.click(screen.getByTestId('select-result'));

    expect(mockUpdateTextInput).toHaveBeenCalledWith({
      inputValue: 'Selected',
      index: 0,
      addressindex: 0,
    });
    expect(mockRefetchDirections).toHaveBeenCalled();
  });

  it('should call doRemoveWaypoint and refetchDirections when remove button is clicked', async () => {
    const user = userEvent.setup();
    render(<Waypoint id="wp-1" index={0} />);

    await user.click(screen.getByTestId('remove-waypoint-button'));

    expect(mockDoRemoveWaypoint).toHaveBeenCalledWith({ index: 0 });
    expect(mockRefetchDirections).toHaveBeenCalled();
  });

  it('should disable remove button when there are fewer than 3 waypoints and current waypoint is not selected', () => {
    render(<Waypoint id="wp-2" index={1} />);

    expect(screen.getByTestId('remove-waypoint-button')).toBeDisabled();
  });

  it('should have correct aria-label for waypoint', () => {
    render(<Waypoint id="wp-1" index={0} />);
    expect(screen.getByRole('listitem')).toHaveAttribute(
      'aria-label',
      'Waypoint 1'
    );
  });

  it('should render second waypoint with correct index', () => {
    render(<Waypoint id="wp-2" index={1} />);
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveAttribute(
      'aria-label',
      'Waypoint 2'
    );
  });

  describe('zoom-to-waypoint button', () => {
    it('flies the map to the selected waypoint coords', async () => {
      const user = userEvent.setup();
      render(<Waypoint id="wp-1" index={0} />);

      await user.click(screen.getByTestId('zoom-to-waypoint-button'));

      expect(mockFlyTo).toHaveBeenCalledWith({
        center: [13.4, 52.5],
        zoom: 14,
      });
    });

    it('is disabled when the waypoint has no selected coords', () => {
      render(<Waypoint id="wp-2" index={1} />);

      expect(screen.getByTestId('zoom-to-waypoint-button')).toBeDisabled();
    });
  });

  describe('use current location button (Dawarich)', () => {
    beforeEach(() => {
      mockSetWaypointFromCoords.mockClear().mockResolvedValue([]);
      mockReverseGeocode.mockReset();
    });

    it('sets the waypoint from the single dawarich location, labelled by photon', async () => {
      mockDawarichLocate.mockResolvedValueOnce([
        {
          id: 'self',
          name: 'You',
          latitude: 52.5,
          longitude: 13.4,
          timestamp: 1760000000,
        },
      ]);
      mockReverseGeocode.mockResolvedValueOnce({
        data: [{ display_name: 'Somewhere, Berlin, Germany' }],
      });
      const user = userEvent.setup();
      render(<Waypoint id="wp-1" index={0} />);

      await user.click(screen.getByTestId('use-current-location-button'));

      await waitFor(() => {
        expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(13.4, 52.5, 0, {
          name: 'Somewhere, Berlin, Germany',
        });
      });
      expect(mockRefetchDirections).toHaveBeenCalled();
      expect(mockToastError).not.toHaveBeenCalled();
    });

    it('falls back to raw coordinates when photon fails', async () => {
      mockDawarichLocate.mockResolvedValueOnce([
        {
          id: 'self',
          name: 'You',
          latitude: 52.5,
          longitude: 13.4,
          timestamp: 1760000000,
        },
      ]);
      mockReverseGeocode.mockRejectedValueOnce(new Error('geocoder down'));
      const user = userEvent.setup();
      render(<Waypoint id="wp-1" index={0} />);

      await user.click(screen.getByTestId('use-current-location-button'));

      await waitFor(() => {
        expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(13.4, 52.5, 0, {
          name: undefined,
        });
      });
    });

    it('asks which person to use when dawarich returns several', async () => {
      mockDawarichLocate.mockResolvedValueOnce([
        {
          id: 'self',
          name: 'You',
          latitude: 52.5,
          longitude: 13.4,
          timestamp: 1760000000,
        },
        {
          id: 'member-7',
          name: 'Sam',
          latitude: -36.85,
          longitude: 174.76,
          timestamp: 1760001000,
        },
      ]);
      mockReverseGeocode.mockResolvedValue({
        data: [{ display_name: 'Auckland, New Zealand' }],
      });
      const user = userEvent.setup();
      render(<Waypoint id="wp-1" index={0} />);

      await user.click(screen.getByTestId('use-current-location-button'));

      const picker = await screen.findByTestId('dawarich-location-picker');
      expect(picker).toBeInTheDocument();
      await user.click(screen.getByTestId('dawarich-location-member-7'));

      await waitFor(() => {
        expect(mockSetWaypointFromCoords).toHaveBeenCalledWith(
          174.76,
          -36.85,
          0,
          { name: 'Auckland, New Zealand' }
        );
      });
      expect(mockRefetchDirections).toHaveBeenCalled();
    });

    it('toasts when dawarich has no locations', async () => {
      mockDawarichLocate.mockResolvedValueOnce([]);
      const user = userEvent.setup();
      render(<Waypoint id="wp-1" index={0} />);

      await user.click(screen.getByTestId('use-current-location-button'));

      await waitFor(() => {
        expect(mockToastInfo).toHaveBeenCalledWith(
          'Dawarich has no locations for you yet.'
        );
      });
      expect(mockSetWaypointFromCoords).not.toHaveBeenCalled();
    });

    it('does nothing when locate aborts (no key → settings tab)', async () => {
      mockDawarichLocate.mockResolvedValueOnce(null);
      const user = userEvent.setup();
      render(<Waypoint id="wp-1" index={0} />);

      await user.click(screen.getByTestId('use-current-location-button'));

      expect(mockSetWaypointFromCoords).not.toHaveBeenCalled();
      expect(mockToastError).not.toHaveBeenCalled();
      expect(mockToastInfo).not.toHaveBeenCalled();
    });
  });
});
