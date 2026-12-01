import { useState, useCallback, useEffect, useId, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { isValidCoordinates } from '@/utils/geom';
import { forward_geocode, parseGeocodeResponse } from '@/utils/photon';
import type { ActiveWaypoint, GeocodeResult } from '@/components/types';
import { useSearchAreaStore } from '@/stores/search-area-store';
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
import { ChevronsUpDownIcon, ExternalLink } from 'lucide-react';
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
  const setLastQuery = useSearchAreaStore((state) => state.setLastQuery);
  const clearLastQuery = useSearchAreaStore((state) => state.clearLastQuery);
  // Identifies this search instance in the search-area store (the map's
  // "search this area" button re-fires the query it records).
  const searchId = useId();

  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState('');
  // Last trimmed input a geocode query was fired for, to avoid duplicate
  // requests for an identical input.
  const lastQueriedValueRef = useRef<string | null>(null);
  // Latest value/runGeocodeQuery for the refetch closure, which must
  // survive without re-binding every render. Synced in effects (writing
  // refs during render is a lint error here).
  const inputValueRef = useRef(internalValue);
  const runQueryRef = useRef<
    (value: string, options?: { force?: boolean }) => void
  >(() => {});
  useEffect(() => {
    inputValueRef.current = internalValue;
  }, [internalValue]);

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
      if (use_geocoding && mainMap) {
        // Record the center this query is biased to — the map's floating
        // "search this area" button watches for the view moving away from
        // it and refires through the latest runGeocodeQuery.
        const center = mainMap.getCenter();
        setLastQuery({
          id: searchId,
          center: [center.lng, center.lat],
          refetch: () =>
            runQueryRef.current(inputValueRef.current, { force: true }),
        });
      } else {
        // No bias without a map/geocoding — a stale button would re-fire
        // against a query this search didn't just run.
        clearLastQuery(searchId);
      }
      geocodeMutate();
    },
    [
      geocodeMutate,
      use_geocoding,
      mainMap,
      searchId,
      setLastQuery,
      clearLastQuery,
    ]
  );
  useEffect(() => {
    runQueryRef.current = runGeocodeQuery;
  }, [runGeocodeQuery]);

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
      // The query is resolved; take the "search this area" button down if
      // it belongs to this search.
      clearLastQuery(searchId);

      if (result.addresslnglat) {
        if (mainMap) {
          mainMap.flyTo({
            center: [result.addresslnglat[0], result.addresslnglat[1]],
          });
        }
      }

      onResultSelect(result);
    },
    [mainMap, onResultSelect, searchId, clearLastQuery]
  );

  // Take the button down with us if this search owns it (e.g. the waypoint
  // was removed).
  useEffect(() => () => clearLastQuery(searchId), [searchId, clearLastQuery]);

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
