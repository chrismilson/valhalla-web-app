import { useState, useCallback, useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { isValidCoordinates } from '@/utils/geom';
import { forward_geocode, parseGeocodeResponse } from '@/utils/photon';
import type { ActiveWaypoint, GeocodeResult } from '@/components/types';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { ChevronsUpDownIcon, ExternalLink, Search } from 'lucide-react';
import { useMap } from 'react-map-gl/maplibre';
import { useCommonStore } from '@/stores/common-store';

interface WaypointSearchProps {
  index?: number;
  userInput: string;
  geocodeResults: ActiveWaypoint[];
  onGeocodeResults?: (addresses: ActiveWaypoint[]) => void;
  onResultSelect: (result: ActiveWaypoint) => void;
  placeholder?: string;
  testId?: string;
  className?: string;
  triggerClassName?: string;
  leftContent?: React.ReactNode;
  rightContent?: React.ReactNode;
}

export const WaypointSearch = ({
  index = 0,
  userInput,
  geocodeResults,
  onGeocodeResults,
  onResultSelect,
  placeholder = 'Select a waypoint...',
  testId,
  className = '',
  triggerClassName = '',
  leftContent,
  rightContent,
}: WaypointSearchProps) => {
  const { mainMap } = useMap();
  const use_geocoding = useCommonStore((state) => state.settings.use_geocoding);

  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState('');
  // Last trimmed input a geocode query was fired for, to avoid duplicate
  // requests for an identical input.
  const lastQueriedValueRef = useRef<string | null>(null);
  // The map center the last query was biased to; when the user pans far
  // enough from it we offer to re-run the search for the new view.
  const lastQueryCenterRef = useRef<[number, number] | null>(null);
  const [movedSinceQuery, setMovedSinceQuery] = useState(false);

  const {
    mutate: geocodeMutate,
    isPending: isGeocoding,
    isSuccess,
  } = useMutation({
    mutationFn: async () => {
      const trimmedValue = internalValue.trim();

      if (use_geocoding) {
        // Bias results toward what the user is currently looking at; the map
        // may not exist yet, in which case the search runs unbiased.
        const bias = mainMap
          ? {
              lat: mainMap.getCenter().lat,
              lon: mainMap.getCenter().lng,
              zoom: mainMap.getZoom(),
            }
          : undefined;
        const response = await forward_geocode(trimmedValue, bias);
        return { type: 'forward' as const, data: response.data };
      }

      // coordinate parsing
      const coords = trimmedValue.split(/[\s,;]+/);
      if (coords.length === 2) {
        const lat = coords[1];
        const lng = coords[0];
        if (isValidCoordinates(lat!, lng!)) {
          const lngLat: [number, number] = [parseFloat(lng!), parseFloat(lat!)];
          return { type: 'coordinates' as const, lngLat };
        }
      }

      return { type: 'error' as const, data: null };
    },
    onSuccess: (result) => {
      if (result.type === 'coordinates') {
        const addresses: ActiveWaypoint[] = [
          {
            title: internalValue.trim(),
            description: '',
            selected: false,
            addresslnglat: result.lngLat,
            sourcelnglat: result.lngLat,
            displaylnglat: result.lngLat,
            key: index,
            addressindex: 0,
          },
        ];
        onGeocodeResults?.(addresses);
      } else if (result.type === 'forward') {
        const lngLat: [number, number] | undefined = undefined;
        const addresses = parseGeocodeResponse(
          result.data as GeocodeResult | GeocodeResult[],
          lngLat!
        );
        onGeocodeResults?.(addresses as ActiveWaypoint[]);
      } else {
        onGeocodeResults?.([]);
      }
    },
    onError: (error) => {
      console.error('Geocoding error:', error);
      onGeocodeResults?.([]);
    },
  });

  const runGeocodeQuery = useCallback(
    (value: string, options?: { force?: boolean }) => {
      const trimmedValue = value.trim();
      if (trimmedValue.length === 0) return;
      if (!options?.force && trimmedValue === lastQueriedValueRef.current)
        return;
      lastQueriedValueRef.current = trimmedValue;
      // Record the center the query is biased to, so we can tell when the
      // view has moved far enough away to offer a re-search.
      if (use_geocoding && mainMap) {
        const center = mainMap.getCenter();
        lastQueryCenterRef.current = [center.lng, center.lat];
        setMovedSinceQuery(false);
      }
      geocodeMutate();
    },
    [geocodeMutate, use_geocoding, mainMap]
  );

  // While the popover is open, watch for pans/zooms that move far enough
  // away from the center the last query was biased to — once the old bias
  // center is about to leave the viewport (half the diagonal from the view
  // center), the result set no longer matches what's on screen, so offer a
  // re-search. A threshold much smaller than that would nag on every nudge
  // of the map.
  useEffect(() => {
    if (!open || !use_geocoding || !mainMap) return;

    const checkMoved = () => {
      const lastQueryCenter = lastQueryCenterRef.current;
      if (!lastQueryCenter) {
        setMovedSinceQuery(false);
        return;
      }
      const center = mainMap.getCenter();
      const bounds = mainMap.getBounds();
      const threshold =
        bounds.getNorthEast().distanceTo(bounds.getSouthWest()) / 2;
      setMovedSinceQuery(
        center.distanceTo({ lat: lastQueryCenter[1], lng: lastQueryCenter[0] }) >
          threshold
      );
    };

    checkMoved();
    mainMap.on('moveend', checkMoved);
    return () => {
      mainMap.off('moveend', checkMoved);
    };
  }, [open, use_geocoding, mainMap]);

  // Re-run the current query against the new map view. The mutation reads
  // the map center when it fires, so the results get the new bias; force
  // bypasses the same-input dedupe, which would otherwise swallow it.
  const handleSearchArea = useCallback(() => {
    setMovedSinceQuery(false);
    runGeocodeQuery(internalValue, { force: true });
  }, [internalValue, runGeocodeQuery]);

  const fetchGeocodeResults = useCallback(() => {
    runGeocodeQuery(internalValue);
  }, [internalValue, runGeocodeQuery]);

  // Live search: fire the geocode query ~275ms after the last keystroke.
  // The effect re-runs (and thus drops any pending timer) whenever the input
  // value changes, the popover closes, or the component unmounts.
  useEffect(() => {
    const trimmedValue = internalValue.trim();
    if (!open || !use_geocoding || trimmedValue.length === 0) return;

    const timer = setTimeout(() => {
      runGeocodeQuery(trimmedValue);
    }, 275);
    return () => clearTimeout(timer);
  }, [open, use_geocoding, internalValue, runGeocodeQuery]);

  const handleResultSelect = useCallback(
    (result: ActiveWaypoint) => {
      setOpen(false);

      if (result.addresslnglat) {
        if (mainMap) {
          mainMap.flyTo({
            center: [result.addresslnglat[0], result.addresslnglat[1]],
          });
        }
      }

      onResultSelect(result);
    },
    [mainMap, onResultSelect]
  );

  return (
    <div className={`flex items-center gap-2 w-full ${className}`}>
      {leftContent}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className={`justify-between w-full min-w-0 shrink ${triggerClassName}`}
            data-testid={testId}
          >
            <span className="truncate">{userInput || placeholder}</span>
            <ChevronsUpDownIcon className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0">
          <Command shouldFilter={false} value={internalValue}>
            <CommandInput
              placeholder="Search for a place..."
              onValueChange={(value) => {
                setInternalValue(value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && internalValue.trim().length > 0) {
                  fetchGeocodeResults();
                }
              }}
            />
            <CommandList>
              {movedSinceQuery && (
                <div className="px-2 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={handleSearchArea}
                    data-testid="search-this-area"
                  >
                    <Search className="size-4" />
                    Search this area
                  </Button>
                </div>
              )}
              <CommandEmpty>
                {isGeocoding && 'Searching...'}
                {isSuccess &&
                  geocodeResults.length === 0 &&
                  'No search results found'}
              </CommandEmpty>
              <CommandGroup>
                {geocodeResults.map((result) => (
                  <CommandItem
                    key={result.key}
                    value={result.displaylnglat?.toString() ?? ''}
                    onSelect={() => handleResultSelect(result)}
                  >
                    <div data-testid="search-result">
                      <span className="font-medium line-clamp-2">
                        {result.title}
                      </span>
                      {result.description && result.description.length > 0 && (
                        <div className="flex mt-1 items-center gap-1">
                          <ExternalLink className="size-3 text-blue-700" />
                          <a
                            className="text-xs font-bold text-blue-700"
                            target="_blank"
                            rel="noopener noreferrer"
                            href={result.description}
                            onClick={(e) => e.stopPropagation()}
                          >
                            OSM Link
                          </a>
                        </div>
                      )}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {rightContent}
    </div>
  );
};
