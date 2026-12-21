import { useEffect, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from 'react-map-gl/maplibre';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSearchAreaStore } from '@/stores/search-area-store';

// Floating "search this area" affordance, centered near the bottom of the
// map. A geocode search is biased to the view it was fired from and returns
// a truncated result list, so once the user pans far enough that the bias
// center is no longer representative of the viewport, the result set no
// longer matches what's on screen — offer to re-run the query against the
// new view.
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
      // A small fraction of the viewport diagonal: the button arms after
      // roughly any deliberate pan, not just after the bias center leaves
      // the viewport.
      const threshold =
        bounds.getNorthEast().distanceTo(bounds.getSouthWest()) / 10;
      setMovedFar(
        center.distanceTo(
          new maplibregl.LngLat(lastQuery.center[0], lastQuery.center[1])
        ) > threshold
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
    <div className="absolute left-1/2 bottom-[calc(4rem+var(--safe-bottom))] z-10 -translate-x-1/2">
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
