import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MapSearch } from './map-search';

const mockMapSearchState = vi.hoisted(() => ({
  userInput: 'Flinders Street',
  geocodeResults: [] as unknown[],
  updateTextInput: vi.fn(),
  receiveGeocodeResults: vi.fn(),
  clearSearch: vi.fn(),
}));

vi.mock('@/stores/map-search-store', () => ({
  useMapSearchStore: vi.fn((selector) => selector(mockMapSearchState)),
}));

vi.mock('@/components/ui/waypoint-search', () => ({
  WaypointSearch: vi.fn(
    ({
      userInput,
      onGeocodeResults,
      onResultSelect,
      rightContent,
    }: {
      userInput: string;
      onGeocodeResults: (addresses: unknown[]) => void;
      onResultSelect: (result: unknown) => void;
      rightContent?: React.ReactNode;
    }) => (
      <div data-testid="mock-waypoint-search">
        <span data-testid="waypoint-user-input">{userInput}</span>
        <button
          data-testid="trigger-geocode"
          onClick={() => onGeocodeResults([{ title: 'Result A' }])}
        >
          Trigger Geocode
        </button>
        <button
          data-testid="select-result"
          onClick={() =>
            onResultSelect({ title: 'Flinders Station', addressindex: 2 })
          }
        >
          Select Result
        </button>
        {rightContent}
      </div>
    )
  ),
}));

describe('MapSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMapSearchState.userInput = 'Flinders Street';
    mockMapSearchState.geocodeResults = [];
  });

  it('should render the waypoint search with the store input', () => {
    render(<MapSearch />);
    expect(screen.getByTestId('mock-waypoint-search')).toBeInTheDocument();
    expect(screen.getByTestId('waypoint-user-input')).toHaveTextContent(
      'Flinders Street'
    );
  });

  it('should forward geocode results to the store', async () => {
    render(<MapSearch />);

    await userEvent.setup().click(screen.getByTestId('trigger-geocode'));

    expect(mockMapSearchState.receiveGeocodeResults).toHaveBeenCalledWith([
      { title: 'Result A' },
    ]);
  });

  it('should update the store input when a result is selected', async () => {
    render(<MapSearch />);

    await userEvent.setup().click(screen.getByTestId('select-result'));

    expect(mockMapSearchState.updateTextInput).toHaveBeenCalledWith({
      userInput: 'Flinders Station',
      addressIndex: 2,
    });
  });

  it('should notify the caller with the selected place', async () => {
    const onPlaceSelect = vi.fn();
    render(<MapSearch onPlaceSelect={onPlaceSelect} />);

    await userEvent.setup().click(screen.getByTestId('select-result'));

    expect(onPlaceSelect).toHaveBeenCalledWith({
      title: 'Flinders Station',
      addressindex: 2,
    });
  });

  it('should not render the clear button when there is nothing to clear', () => {
    render(<MapSearch />);
    expect(
      screen.queryByTestId('clear-map-search-button')
    ).not.toBeInTheDocument();
  });

  it('should clear the search when the clear button is clicked', async () => {
    mockMapSearchState.geocodeResults = [
      {
        title: 'Flinders Station',
        displaylnglat: [151.2, -33.87],
        key: 0,
        addressindex: 0,
      },
    ];

    render(<MapSearch />);

    expect(screen.getByTestId('clear-map-search-button')).toBeInTheDocument();

    await userEvent
      .setup()
      .click(screen.getByTestId('clear-map-search-button'));

    expect(mockMapSearchState.clearSearch).toHaveBeenCalledTimes(1);
  });
});
