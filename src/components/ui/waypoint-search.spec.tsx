import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WaypointSearch } from './waypoint-search';

const mocks = vi.hoisted(() => ({
  onResultSelect: vi.fn(),
  onGeocodeResults: vi.fn(),
  mutate: vi.fn(),
  flyTo: vi.fn(),
  settings: { use_geocoding: false },
}));

const mockOnResultSelect = mocks.onResultSelect;
const mockFlyTo = mocks.flyTo;

vi.mock('react-map-gl/maplibre', () => ({
  useMap: vi.fn(() => ({
    mainMap: {
      flyTo: mockFlyTo,
    },
  })),
}));

vi.mock('@/stores/common-store', () => ({
  useCommonStore: vi.fn((selector) =>
    selector({
      settings: {
        use_geocoding: mocks.settings.use_geocoding,
      },
    })
  ),
}));

vi.mock('@tanstack/react-query', () => ({
  useMutation: vi.fn(() => ({
    mutate: mocks.mutate,
    isPending: false,
    isSuccess: true,
  })),
}));

const mockGeocodeResults = [
  {
    title: 'Berlin, Germany',
    description: 'https://osm.org/node/123',
    selected: false,
    addresslnglat: [13.4, 52.5] as [number, number],
    sourcelnglat: [13.4, 52.5] as [number, number],
    displaylnglat: [13.4, 52.5] as [number, number],
    key: 0,
    addressindex: 0,
  },
  {
    title: 'Berlin, New Hampshire',
    description: '',
    selected: false,
    addresslnglat: [-71.3, 44.5] as [number, number],
    sourcelnglat: [-71.3, 44.5] as [number, number],
    displaylnglat: [-71.3, 44.5] as [number, number],
    key: 1,
    addressindex: 1,
  },
];

describe('WaypointSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.settings.use_geocoding = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should render without crashing', () => {
    expect(() =>
      render(
        <WaypointSearch
          userInput=""
          geocodeResults={[]}
          onResultSelect={mockOnResultSelect}
        />
      )
    ).not.toThrow();
  });

  it('should render with placeholder text', () => {
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={[]}
        onResultSelect={mockOnResultSelect}
        placeholder="Search for a location..."
      />
    );

    expect(screen.getByText('Search for a location...')).toBeInTheDocument();
  });

  it('should display user input when provided', () => {
    render(
      <WaypointSearch
        userInput="Berlin"
        geocodeResults={[]}
        onResultSelect={mockOnResultSelect}
      />
    );

    expect(screen.getByText('Berlin')).toBeInTheDocument();
  });

  it('should render with custom testId', () => {
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={[]}
        onResultSelect={mockOnResultSelect}
        testId="custom-waypoint-search"
      />
    );

    expect(screen.getByTestId('custom-waypoint-search')).toBeInTheDocument();
  });

  it('should render left content when provided', () => {
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={[]}
        onResultSelect={mockOnResultSelect}
        leftContent={<span data-testid="left-content">Left</span>}
      />
    );

    expect(screen.getByTestId('left-content')).toBeInTheDocument();
  });

  it('should render right content when provided', () => {
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={[]}
        onResultSelect={mockOnResultSelect}
        rightContent={<span data-testid="right-content">Right</span>}
      />
    );

    expect(screen.getByTestId('right-content')).toBeInTheDocument();
  });

  it('should open popover when button is clicked', async () => {
    const user = userEvent.setup();
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={[]}
        onResultSelect={mockOnResultSelect}
      />
    );

    await user.click(screen.getByRole('combobox'));

    expect(
      screen.getByPlaceholderText('Search for a place...')
    ).toBeInTheDocument();
  });

  it('should display geocode results when available', async () => {
    const user = userEvent.setup();
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={mockGeocodeResults}
        onResultSelect={mockOnResultSelect}
      />
    );

    await user.click(screen.getByRole('combobox'));

    expect(screen.getByText('Berlin, Germany')).toBeInTheDocument();
    expect(screen.getByText('Berlin, New Hampshire')).toBeInTheDocument();
  });

  it('should show OSM Link for results with description', async () => {
    const user = userEvent.setup();
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={mockGeocodeResults}
        onResultSelect={mockOnResultSelect}
      />
    );

    await user.click(screen.getByRole('combobox'));

    expect(screen.getByText('OSM Link')).toBeInTheDocument();
  });

  it('should call onResultSelect when a result is clicked', async () => {
    const user = userEvent.setup();
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={mockGeocodeResults}
        onResultSelect={mockOnResultSelect}
      />
    );

    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByText('Berlin, Germany'));

    expect(mockOnResultSelect).toHaveBeenCalledWith(mockGeocodeResults[0]);
  });

  it('should fly to location when result is selected', async () => {
    const user = userEvent.setup();
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={mockGeocodeResults}
        onResultSelect={mockOnResultSelect}
      />
    );

    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByText('Berlin, Germany'));

    expect(mockFlyTo).toHaveBeenCalledWith({
      center: [13.4, 52.5],
    });
  });

  it('should close popover after selecting a result', async () => {
    const user = userEvent.setup();
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={mockGeocodeResults}
        onResultSelect={mockOnResultSelect}
      />
    );

    await user.click(screen.getByRole('combobox'));
    expect(
      screen.getByPlaceholderText('Search for a place...')
    ).toBeInTheDocument();

    await user.click(screen.getByText('Berlin, Germany'));

    await waitFor(() => {
      expect(
        screen.queryByPlaceholderText('Search for a place...')
      ).not.toBeInTheDocument();
    });
  });

  it('should have combobox role on trigger button', () => {
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={[]}
        onResultSelect={mockOnResultSelect}
      />
    );

    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('should apply custom className', () => {
    render(
      <WaypointSearch
        userInput=""
        geocodeResults={[]}
        onResultSelect={mockOnResultSelect}
        className="custom-class"
      />
    );

    const container = screen.getByRole('combobox').parentElement;
    expect(container).toHaveClass('custom-class');
  });

  describe('live search', () => {
    const PLACEHOLDER = 'Search for a place...';

    const renderSearch = (
      props?: Partial<Parameters<typeof WaypointSearch>[0]>
    ) =>
      render(
        <WaypointSearch
          userInput=""
          geocodeResults={[]}
          onResultSelect={mockOnResultSelect}
          onGeocodeResults={mocks.onGeocodeResults}
          {...props}
        />
      );

    const openPopover = () => {
      fireEvent.click(screen.getByRole('combobox'));
    };

    const typeText = (text: string) => {
      const input = screen.getByPlaceholderText(
        PLACEHOLDER
      ) as HTMLInputElement;
      for (const char of text) {
        fireEvent.change(input, { target: { value: input.value + char } });
      }
    };

    const pressEnter = () => {
      fireEvent.keyDown(screen.getByPlaceholderText(PLACEHOLDER), {
        key: 'Enter',
      });
    };

    const pressEscape = () => {
      fireEvent.keyDown(screen.getByPlaceholderText(PLACEHOLDER), {
        key: 'Escape',
      });
    };

    it('fires a single debounced query after the user stops typing', () => {
      mocks.settings.use_geocoding = true;
      vi.useFakeTimers();
      renderSearch();
      openPopover();

      typeText('berlin');
      expect(mocks.mutate).not.toHaveBeenCalled();

      // Not yet debounced...
      vi.advanceTimersByTime(200);
      expect(mocks.mutate).not.toHaveBeenCalled();

      // ...but fired once after the debounce window.
      vi.advanceTimersByTime(100);
      expect(mocks.mutate).toHaveBeenCalledTimes(1);
    });

    it('does not refire the query for repeated keystrokes in the same window', () => {
      mocks.settings.use_geocoding = true;
      vi.useFakeTimers();
      renderSearch();
      openPopover();

      typeText('berlin');
      vi.advanceTimersByTime(300);

      expect(mocks.mutate).toHaveBeenCalledTimes(1);
    });

    it('fires the query immediately on Enter, bypassing a pending debounce', () => {
      mocks.settings.use_geocoding = true;
      vi.useFakeTimers();
      renderSearch();
      openPopover();

      typeText('berlin');
      pressEnter();

      expect(mocks.mutate).toHaveBeenCalledTimes(1);

      // The pending debounce must not fire a second query afterwards.
      vi.advanceTimersByTime(400);
      expect(mocks.mutate).toHaveBeenCalledTimes(1);
    });

    it('does not fire a query while typing when use_geocoding is off', () => {
      vi.useFakeTimers();
      renderSearch();
      openPopover();

      typeText('52.5 13.4');
      vi.advanceTimersByTime(400);

      expect(mocks.mutate).not.toHaveBeenCalled();

      // Coordinate parsing still works via Enter.
      pressEnter();
      expect(mocks.mutate).toHaveBeenCalledTimes(1);
    });

    it('cancels the pending debounce when the popover closes', () => {
      mocks.settings.use_geocoding = true;
      vi.useFakeTimers();
      renderSearch();
      openPopover();

      typeText('berlin');
      pressEscape();
      vi.advanceTimersByTime(400);

      expect(mocks.mutate).not.toHaveBeenCalled();
    });

    it('cancels the pending debounce on unmount', () => {
      mocks.settings.use_geocoding = true;
      vi.useFakeTimers();
      const { unmount } = renderSearch();
      openPopover();

      typeText('berlin');
      unmount();
      vi.advanceTimersByTime(400);

      expect(mocks.mutate).not.toHaveBeenCalled();
    });

    it('does not refetch for an identical input on Enter', () => {
      mocks.settings.use_geocoding = true;
      vi.useFakeTimers();
      renderSearch();
      openPopover();

      typeText('berlin');
      vi.advanceTimersByTime(300);
      pressEnter();

      expect(mocks.mutate).toHaveBeenCalledTimes(1);
    });

    it('keeps the popover open while typing', () => {
      mocks.settings.use_geocoding = true;
      renderSearch();
      openPopover();

      typeText('berlin');

      expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeInTheDocument();
    });
  });
});
