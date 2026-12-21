import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlaceDetailsPanel } from './place-details-panel';

vi.mock('../utils', () => ({
  convertDDToDMS: vi.fn((value: number) => `${Math.abs(value)}° 0' 0"`),
}));

const defaultProps = {
  popupLngLat: { lng: 10.123456, lat: 50.654321 },
  elevation: '250 m',
  isHeightLoading: false,
  place: { name: 'Brandenburg Gate', context: 'Berlin, Germany' },
  isPlaceLoading: false,
  directionsPanelOpen: false,
  onClose: vi.fn(),
};

async function openCoordinatesTab(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('tab', { name: 'Coordinates' }));
}

describe('PlaceDetailsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should render without crashing', () => {
    expect(() => render(<PlaceDetailsPanel {...defaultProps} />)).not.toThrow();
  });

  it('should call onClose when close button is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<PlaceDetailsPanel {...defaultProps} onClose={onClose} />);

    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    await user.click(closeButtons[0]!);
    expect(onClose).toHaveBeenCalled();
  });

  it('should show the reverse geocoded place name on the place tab', () => {
    render(<PlaceDetailsPanel {...defaultProps} />);

    expect(screen.getByTestId('place-name')).toHaveTextContent(
      'Brandenburg Gate'
    );
    expect(screen.getByTestId('place-name')).toHaveTextContent(
      'Berlin, Germany'
    );
  });

  it('should link the place name to a web search when the search URL is configured', () => {
    vi.stubEnv(
      'VITE_WEB_SEARCH_URL',
      'https://search.shlappas.com/search?q={query}'
    );
    render(<PlaceDetailsPanel {...defaultProps} />);

    const link = screen.getByTestId('place-link');
    expect(link).toHaveAttribute(
      'href',
      'https://search.shlappas.com/search?q=Brandenburg%20Gate'
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('should render the place name as plain text when no search URL is configured', () => {
    vi.stubEnv('VITE_WEB_SEARCH_URL', '');
    render(<PlaceDetailsPanel {...defaultProps} />);

    expect(screen.queryByTestId('place-link')).not.toBeInTheDocument();
    expect(screen.getByTestId('place-name')).toHaveTextContent(
      'Brandenburg Gate'
    );
  });

  it('should show a loading state while the place lookup is in flight', () => {
    render(<PlaceDetailsPanel {...defaultProps} isPlaceLoading={true} />);

    expect(screen.getByTestId('place-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('place-name')).not.toBeInTheDocument();
  });

  it('should fall back to a hint when no place name was found', () => {
    render(<PlaceDetailsPanel {...defaultProps} place={null} />);

    expect(screen.getByTestId('place-unavailable')).toBeInTheDocument();
    expect(screen.queryByTestId('place-name')).not.toBeInTheDocument();
  });

  it('should show the coordinate rows after switching to the coordinates tab', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('dd-button')).toHaveTextContent(
      '10.123456, 50.654321'
    );
  });

  it('should display latitude, longitude format', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('latlng-button')).toHaveTextContent(
      '50.654321, 10.123456'
    );
  });

  it('should display coordinates in DMS format', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('dms-button')).toBeInTheDocument();
  });

  it('should display elevation value', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} elevation="500 m" />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('elevation-button')).toHaveTextContent('500 m');
  });

  it('should show elevation loading state', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} isHeightLoading={true} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('elevation-button')).toBeInTheDocument();
  });

  it('should display Valhalla Location JSON label', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('location-json-button')).toHaveTextContent(
      'Valhalla Location JSON'
    );
  });

  it('should format coordinates to 6 decimal places', async () => {
    const user = userEvent.setup();
    render(
      <PlaceDetailsPanel
        {...defaultProps}
        popupLngLat={{ lng: 10.123456789, lat: 50.987654321 }}
      />
    );

    await openCoordinatesTab(user);

    expect(screen.getByTestId('dd-button')).toHaveTextContent(
      '10.123457, 50.987654'
    );
  });

  it('should have copy buttons for coordinate rows with copyable values', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('dd-copy-button')).toBeInTheDocument();
    expect(screen.getByTestId('latlng-copy-button')).toBeInTheDocument();
    expect(screen.getByTestId('dms-copy-button')).toBeInTheDocument();
    expect(screen.getByTestId('location-json-copy-button')).toBeInTheDocument();
  });

  it('should not have copy button for elevation (non-copyable value)', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(
      screen.queryByTestId('elevation-copy-button')
    ).not.toBeInTheDocument();
  });

  it('should have a copy button for the place name', () => {
    render(<PlaceDetailsPanel {...defaultProps} />);

    expect(screen.getByTestId('place-copy-button')).toBeInTheDocument();
  });

  it('should show directions actions under the place name on the directions tab', async () => {
    const onDirectionsFromHere = vi.fn();
    const onAddViaPoint = vi.fn();
    const onDirectionsToHere = vi.fn();
    const user = userEvent.setup();
    render(
      <PlaceDetailsPanel
        {...defaultProps}
        onDirectionsFromHere={onDirectionsFromHere}
        onAddViaPoint={onAddViaPoint}
        onDirectionsToHere={onDirectionsToHere}
      />
    );

    await user.click(
      screen.getByRole('button', { name: 'Directions from here' })
    );
    await user.click(screen.getByRole('button', { name: 'Add as via point' }));
    await user.click(
      screen.getByRole('button', { name: 'Directions to here' })
    );

    expect(onDirectionsFromHere).toHaveBeenCalledWith('Brandenburg Gate');
    expect(onAddViaPoint).toHaveBeenCalledWith('Brandenburg Gate');
    expect(onDirectionsToHere).toHaveBeenCalledWith('Brandenburg Gate');
  });

  it('should show the center-isochrones action above coordinates on the isochrones tab', async () => {
    const onCenterIsochronesHere = vi.fn();
    const user = userEvent.setup();
    render(
      <PlaceDetailsPanel
        {...defaultProps}
        onCenterIsochronesHere={onCenterIsochronesHere}
      />
    );

    await openCoordinatesTab(user);
    await user.click(
      screen.getByRole('button', { name: 'Center isochrones here' })
    );

    expect(onCenterIsochronesHere).toHaveBeenCalledTimes(1);
  });

  it('should show a mobile peek with a pull-up affordance that expands the panel', async () => {
    const user = userEvent.setup();
    render(<PlaceDetailsPanel {...defaultProps} />);

    expect(screen.getByTestId('place-details-mobile-title')).toHaveTextContent(
      'Brandenburg Gate'
    );
    expect(screen.getByText('Pull up for details')).toBeInTheDocument();

    const toggle = screen.getByTestId('toggle-place-details-button');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('should expand when dragged up and collapse when dragged down', () => {
    render(<PlaceDetailsPanel {...defaultProps} />);
    const toggle = screen.getByTestId('toggle-place-details-button');

    fireEvent.pointerDown(toggle, {
      pointerId: 1,
      pointerType: 'touch',
      clientY: 600,
    });
    fireEvent.pointerMove(toggle, {
      pointerId: 1,
      pointerType: 'touch',
      clientY: 520,
    });
    fireEvent.pointerUp(toggle, {
      pointerId: 1,
      pointerType: 'touch',
      clientY: 520,
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.pointerDown(toggle, {
      pointerId: 2,
      pointerType: 'touch',
      clientY: 400,
    });
    fireEvent.pointerMove(toggle, {
      pointerId: 2,
      pointerType: 'touch',
      clientY: 480,
    });
    fireEvent.pointerUp(toggle, {
      pointerId: 2,
      pointerType: 'touch',
      clientY: 480,
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('should label the directions actions with visible from/via/to text', () => {
    render(<PlaceDetailsPanel {...defaultProps} />);

    const actions = screen.getByTestId('place-directions-actions');
    expect(actions).toHaveTextContent('Directions: from via to');
    expect(
      screen.getByRole('button', { name: 'Directions from here' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add as via point' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Directions to here' })
    ).toBeInTheDocument();
  });

  it('should label the save tab "Saved" and show saved details', async () => {
    const onRemoveSavedLocation = vi.fn();
    const user = userEvent.setup();
    render(
      <PlaceDetailsPanel
        {...defaultProps}
        savedLocation={{
          list: {
            id: 'list-1',
            name: 'Favourites',
            icon: '⭐',
            locations: [],
          },
          location: {
            id: 'loc-1',
            name: 'Brandenburg Gate',
            notes: 'Best at sunset',
            lng: 10.123456,
            lat: 50.654321,
          },
        }}
        onRemoveSavedLocation={onRemoveSavedLocation}
      />
    );

    expect(screen.queryByRole('tab', { name: 'Save' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Saved' }));
    expect(screen.getByTestId('saved-location-details')).toHaveTextContent(
      'Favourites'
    );
    expect(
      screen.getByTestId('saved-location-details-notes')
    ).toHaveTextContent('Best at sunset');

    await user.click(screen.getByTestId('delete-saved-location-popup-button'));
    expect(onRemoveSavedLocation).toHaveBeenCalledTimes(1);
  });
});
