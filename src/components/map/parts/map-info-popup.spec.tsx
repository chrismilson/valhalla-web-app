import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MapInfoPopup } from './map-info-popup';

vi.mock('../utils', () => ({
  convertDDToDMS: vi.fn((value: number) => `${Math.abs(value)}° 0' 0"`),
}));

const defaultProps = {
  popupLngLat: { lng: 10.123456, lat: 50.654321 },
  elevation: '250 m',
  isHeightLoading: false,
  place: { name: 'Brandenburg Gate', context: 'Berlin, Germany' },
  isPlaceLoading: false,
  onClose: vi.fn(),
};

async function openCoordinatesTab(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('tab', { name: 'Coordinates' }));
}

describe('MapInfoPopup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should render without crashing', () => {
    expect(() => render(<MapInfoPopup {...defaultProps} />)).not.toThrow();
  });

  it('should call onClose when close button is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { container } = render(
      <MapInfoPopup {...defaultProps} onClose={onClose} />
    );

    const closeButton = container.querySelector('.absolute');
    if (closeButton) {
      await user.click(closeButton);
      expect(onClose).toHaveBeenCalled();
    }
  });

  it('should show the reverse geocoded place name on the place tab', () => {
    render(<MapInfoPopup {...defaultProps} />);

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
    render(<MapInfoPopup {...defaultProps} />);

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
    render(<MapInfoPopup {...defaultProps} />);

    expect(screen.queryByTestId('place-link')).not.toBeInTheDocument();
    expect(screen.getByTestId('place-name')).toHaveTextContent(
      'Brandenburg Gate'
    );
  });

  it('should show a loading state while the place lookup is in flight', () => {
    render(<MapInfoPopup {...defaultProps} isPlaceLoading={true} />);

    expect(screen.getByTestId('place-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('place-name')).not.toBeInTheDocument();
  });

  it('should fall back to a hint when no place name was found', () => {
    render(<MapInfoPopup {...defaultProps} place={null} />);

    expect(screen.getByTestId('place-unavailable')).toBeInTheDocument();
    expect(screen.queryByTestId('place-name')).not.toBeInTheDocument();
  });

  it('should show the coordinate rows after switching to the coordinates tab', async () => {
    const user = userEvent.setup();
    render(<MapInfoPopup {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('dd-button')).toHaveTextContent(
      '10.123456, 50.654321'
    );
  });

  it('should display latitude, longitude format', async () => {
    const user = userEvent.setup();
    render(<MapInfoPopup {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('latlng-button')).toHaveTextContent(
      '50.654321, 10.123456'
    );
  });

  it('should display coordinates in DMS format', async () => {
    const user = userEvent.setup();
    render(<MapInfoPopup {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('dms-button')).toBeInTheDocument();
  });

  it('should display elevation value', async () => {
    const user = userEvent.setup();
    render(<MapInfoPopup {...defaultProps} elevation="500 m" />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('elevation-button')).toHaveTextContent('500 m');
  });

  it('should show elevation loading state', async () => {
    const user = userEvent.setup();
    render(<MapInfoPopup {...defaultProps} isHeightLoading={true} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('elevation-button')).toBeInTheDocument();
  });

  it('should display Valhalla Location JSON label', async () => {
    const user = userEvent.setup();
    render(<MapInfoPopup {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('location-json-button')).toHaveTextContent(
      'Valhalla Location JSON'
    );
  });

  it('should format coordinates to 6 decimal places', async () => {
    const user = userEvent.setup();
    render(
      <MapInfoPopup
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
    render(<MapInfoPopup {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(screen.getByTestId('dd-copy-button')).toBeInTheDocument();
    expect(screen.getByTestId('latlng-copy-button')).toBeInTheDocument();
    expect(screen.getByTestId('dms-copy-button')).toBeInTheDocument();
    expect(screen.getByTestId('location-json-copy-button')).toBeInTheDocument();
  });

  it('should not have copy button for elevation (non-copyable value)', async () => {
    const user = userEvent.setup();
    render(<MapInfoPopup {...defaultProps} />);

    await openCoordinatesTab(user);

    expect(
      screen.queryByTestId('elevation-copy-button')
    ).not.toBeInTheDocument();
  });

  it('should have a copy button for the place name', () => {
    render(<MapInfoPopup {...defaultProps} />);

    expect(screen.getByTestId('place-copy-button')).toBeInTheDocument();
  });
});
