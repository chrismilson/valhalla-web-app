import { useEffect, useState } from 'react';
import { useMap } from 'react-map-gl/maplibre';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSearchAreaStore } from '@/stores/search-area-store';

// Floating "search this area" affordance, centered on the map. A geocode
// search is biased to the view it was fired from and returns a truncated
// result list, so once the user pans far enough that the old bias center
// is about to leave the viewport, the result set no longer matches what's
// on screen — offer to re-run the query against the new view.
export function SearchThisArea() {
  const { mainMap } = useMap();
  const lastQuery = useSearchAreaStore((state) => state.lastQuery);

  const [movedFar, setMovedFar] = useState(false);

  useEffect(() => {
    if (!mainMap) return;

    // Re-registered whenever lastQuery changes, so `lastQuery` in the
    // closure is always the fresh query.
    const checkMoved = () => {
      if (!lastQuery) {
        setMovedFar(false);
        return;
      }
      const center = mainMap.getCenter();
      const bounds = mainMap.getBounds();
      const threshold =
        bounds.getNorthEast().distanceTo(bounds.getSouthWest()) / 2;
      setMovedFar(
        center.distanceTo({
          lat: lastQuery.center[1],
          lng: lastQuery.center[0],
        }) > threshold
      );
    };

    checkMoved();
    mainMap.on('moveend', checkMoved);
    return () => {
      mainMap.off('moveend', checkMoved);
    };
  }, [mainMap, lastQuery]);

  if (!lastQuery || !movedFar) return null;

  return (
    <div className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
      <Button
        variant="outline"
        className="bg-background/70 backdrop-blur-sm shadow-md opacity-80 hover:opacity-100"
        onClick={() => lastQuery.refetch()}
        data-testid="search-this-area"
      >
        <Search className="size-4" />
        Search this area
      </Button>
    </div>
  );
}
