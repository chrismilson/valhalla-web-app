import { useCallback, type ReactNode } from 'react';
import { WaypointSearch } from '@/components/ui/waypoint-search';
import type { ActiveWaypoint } from '@/components/types';
import { useMapSearchStore } from '@/stores/map-search-store';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { Trash } from 'lucide-react';

interface MapSearchProps {
  leadingControl?: ReactNode;
  onPlaceSelect?: (result: ActiveWaypoint) => void;
}

// Floating place search on the map, next to the sidebar opener. Reuses the
// waypoint search machinery (photon geocoding, live results, the "search
// this area" button) but feeds a tab-independent store: picking a result
// just flies to it — no route or isochrone is created. The map pins the
// possibilities as markers for every tab while the results last.
export function MapSearch({ leadingControl, onPlaceSelect }: MapSearchProps) {
  const userInput = useMapSearchStore((state) => state.userInput);
  const geocodeResults = useMapSearchStore((state) => state.geocodeResults);
  const receiveGeocodeResults = useMapSearchStore(
    (state) => state.receiveGeocodeResults
  );
  const updateTextInput = useMapSearchStore((state) => state.updateTextInput);
  const clearSearch = useMapSearchStore((state) => state.clearSearch);

  const handleResultSelect = useCallback(
    (result: ActiveWaypoint) => {
      updateTextInput({
        userInput: result.title,
        addressIndex: result.addressindex,
      });
      onPlaceSelect?.(result);
    },
    [updateTextInput, onPlaceSelect]
  );

  const handleRemove = useCallback(() => clearSearch(), [clearSearch]);

  const hasResults = geocodeResults.length > 0;

  return (
    <div
      className={cn(
        'flex max-w-[calc(100vw-2rem)] items-center',
        leadingControl ? 'w-[328px] gap-0' : 'w-[280px] gap-2'
      )}
      data-testid="map-search"
    >
      {leadingControl}
      <div className="min-w-0 flex-1">
        <WaypointSearch
          userInput={userInput}
          geocodeResults={geocodeResults}
          onGeocodeResults={receiveGeocodeResults}
          onResultSelect={handleResultSelect}
          placeholder="Search for a place..."
          testId="map-search-trigger"
          triggerClassName={cn(
            'shadow-[0_0_0_2px_var(--border)]',
            leadingControl && 'rounded-l-none'
          )}
          rightContent={
            hasResults ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    onClick={handleRemove}
                    data-testid="clear-map-search-button"
                    className="shadow-[0_0_0_2px_var(--border)]"
                  >
                    <Trash className="size-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Clear search results</p>
                </TooltipContent>
              </Tooltip>
            ) : undefined
          }
        />
      </div>
    </div>
  );
}
