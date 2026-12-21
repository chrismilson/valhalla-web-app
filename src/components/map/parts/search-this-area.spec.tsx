import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { SearchThisArea } from './search-this-area';

const mocks = vi.hoisted(() => {
  const moveEndHandlers: Array<() => void> = [];
  return {
    refetch: vi.fn(),
    centerDistance: vi.fn(() => 0),
    moveEndHandlers,
    on: vi.fn((event: string, cb: () => void) => {
      if (event === 'moveend') moveEndHandlers.push(cb);
    }),
    off: vi.fn((event: string, cb: () => void) => {
      const index = moveEndHandlers.indexOf(cb);
      if (index >= 0) moveEndHandlers.splice(index, 1);
    }),
  };
});

const mockLastQuery: { current: unknown } = { current: null };

vi.mock('react-map-gl/maplibre', () => ({
  useMap: vi.fn(() => ({
    mainMap: {
      getCenter: vi.fn(() => ({
        lng: 13.4,
        lat: 52.5,
        distanceTo: mocks.centerDistance,
      })),
      getBounds: vi.fn(() => ({
        getNorthEast: () => ({ distanceTo: () => 1000 }),
        getSouthWest: () => ({ distanceTo: () => 0 }),
      })),
      on: mocks.on,
      off: mocks.off,
    },
  })),
}));

vi.mock('@/stores/search-area-store', () => ({
  useSearchAreaStore: vi.fn((selector) =>
    selector({
      lastQuery: mockLastQuery.current as {
        id: string;
        center: [number, number];
        refetch: () => void;
      } | null,
      setLastQuery: vi.fn(),
      clearLastQuery: vi.fn(),
    })
  ),
}));

const fireMoveEnd = () => {
  act(() => {
    for (const handler of mocks.moveEndHandlers) handler();
  });
};

describe('SearchThisArea', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.centerDistance.mockReturnValue(0);
    mocks.moveEndHandlers.length = 0;
    mockLastQuery.current = {
      id: 'search-1',
      center: [13.4, 52.5],
      refetch: mocks.refetch,
    };
  });

  afterEach(() => {
    mockLastQuery.current = null;
  });

  it('renders nothing when no query has been fired', () => {
    mockLastQuery.current = null;
    const { container } = render(<SearchThisArea />);
    fireMoveEnd();

    expect(container).toBeEmptyDOMElement();
  });

  it('registers a moveend listener while mounted', () => {
    const { unmount } = render(<SearchThisArea />);

    expect(mocks.on).toHaveBeenCalledWith('moveend', expect.any(Function));
    unmount();
    expect(mocks.off).toHaveBeenCalledWith('moveend', expect.any(Function));
  });

  it('stays hidden while the view is near the query center', () => {
    mocks.centerDistance.mockReturnValue(50); // threshold is 100
    const { container } = render(<SearchThisArea />);
    fireMoveEnd();

    expect(screen.queryByTestId('search-this-area')).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it('appears centered on the map after the view moves far from the query center', () => {
    mocks.centerDistance.mockReturnValue(150); // threshold is 100
    render(<SearchThisArea />);
    fireMoveEnd();

    const button = screen.getByTestId('search-this-area');
    expect(button).toBeInTheDocument();
    expect(button).toHaveTextContent('Search this area');
    expect(button.closest('div')).toHaveClass(
      'left-1/2',
      'bottom-[calc(4rem+var(--safe-bottom))]'
    );
  });

  it('shows immediately when a new query was fired while the view was already far away', () => {
    mocks.centerDistance.mockReturnValue(150);
    render(<SearchThisArea />);
    // lastQuery changes → the effect re-checks without waiting for a pan.
    mockLastQuery.current = {
      id: 'search-2',
      center: [13.0, 52.0],
      refetch: mocks.refetch,
    };
    fireMoveEnd();

    expect(screen.getByTestId('search-this-area')).toBeInTheDocument();
  });

  it('hides again when the view moves back near the query center', () => {
    mocks.centerDistance.mockReturnValue(150);
    render(<SearchThisArea />);
    fireMoveEnd();
    expect(screen.getByTestId('search-this-area')).toBeInTheDocument();

    mocks.centerDistance.mockReturnValue(50);
    fireMoveEnd();

    expect(screen.queryByTestId('search-this-area')).not.toBeInTheDocument();
  });

  it('refires the recorded query when clicked', () => {
    mocks.centerDistance.mockReturnValue(150);
    render(<SearchThisArea />);
    fireMoveEnd();
    fireEvent.click(screen.getByTestId('search-this-area'));

    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });
});
