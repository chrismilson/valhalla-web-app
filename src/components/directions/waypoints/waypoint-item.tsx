import { useCallback, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMap } from 'react-map-gl/maplibre';
import { formatDistanceToNow } from 'date-fns';

import type { ActiveWaypoint } from '@/components/types';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { WaypointSearch } from '@/components/ui/waypoint-search';
import { GripVertical, Locate, Search, Trash } from 'lucide-react';
import { toast } from 'sonner';
import { useDirectionsStore } from '@/stores/directions-store';
import {
  useDirectionsQuery,
  useSetWaypointFromCoords,
} from '@/hooks/use-directions-queries';
import { useDawarichLocate } from '@/hooks/use-dawarich-queries';
import type { LastKnownLocation } from '@/utils/dawarich';
import { reverse_geocode } from '@/utils/photon';

interface WaypointProps {
  id: string;
  index: number;
}

export const Waypoint = ({ id, index }: WaypointProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  const waypoints = useDirectionsStore((state) => state.waypoints);
  const receiveGeocodeResults = useDirectionsStore(
    (state) => state.receiveGeocodeResults
  );
  const updateTextInput = useDirectionsStore((state) => state.updateTextInput);
  const { refetch: refetchDirections } = useDirectionsQuery();
  const { setWaypointFromCoords } = useSetWaypointFromCoords();
  const doRemoveWaypoint = useDirectionsStore(
    (state) => state.doRemoveWaypoint
  );
  const { mainMap } = useMap();
  const waypoint = waypoints[index];
  const { userInput, geocodeResults } = waypoint!;
  const selectedCoords = geocodeResults?.find((r) => r.selected)?.displaylnglat;
  const locate = useDawarichLocate();
  // Multi-candidate picker state: dawarich answers with the account's own
  // last point plus family members, so the button may need to ask which
  // person to use. Null = nothing to pick.
  const [locationPicker, setLocationPicker] = useState<{
    open: boolean;
    candidates: LastKnownLocation[];
  } | null>(null);

  const handleGeocodeResults = useCallback(
    (addresses: ActiveWaypoint[]) => {
      receiveGeocodeResults({ addresses, index });
    },
    [receiveGeocodeResults, index]
  );

  const applyDawarichLocation = useCallback(
    async (location: LastKnownLocation) => {
      setLocationPicker(null);
      // Human-readable label via photon reverse geocoding; on failure the
      // waypoint falls back to the raw coordinates title.
      let name: string | undefined;
      try {
        const { data } = await reverse_geocode(
          location.longitude,
          location.latitude
        );
        const displayName = data[0]?.display_name;
        if (displayName) name = displayName;
      } catch {
        // coordinates fallback
      }
      await setWaypointFromCoords(
        location.longitude,
        location.latitude,
        index,
        {
          name,
        }
      );
      refetchDirections();
    },
    [setWaypointFromCoords, refetchDirections, index]
  );

  const handleUseCurrentLocation = useCallback(async () => {
    const locations = await locate();
    if (!locations) return; // no key → sent to settings; error → toasted
    if (locations.length === 0) {
      toast.info('Dawarich has no locations for you yet.');
      return;
    }
    if (locations.length === 1) {
      await applyDawarichLocation(locations[0]!);
      return;
    }
    // Self + family members: ask which person to use.
    setLocationPicker({ open: true, candidates: locations });
  }, [locate, applyDawarichLocation]);

  const handleZoomToWaypoint = useCallback(() => {
    if (!mainMap || !selectedCoords) return;
    mainMap.flyTo({ center: [selectedCoords[0], selectedCoords[1]], zoom: 14 });
  }, [mainMap, selectedCoords]);

  const handleResultSelect = useCallback(
    (result: ActiveWaypoint) => {
      updateTextInput({
        inputValue: result.title,
        index: index,
        addressindex: result.addressindex,
      });

      refetchDirections();
    },
    [updateTextInput, index, refetchDirections]
  );

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      role="listitem"
      aria-label={`Waypoint ${index + 1}`}
      className="cursor-auto"
    >
      <WaypointSearch
        index={index}
        userInput={userInput}
        geocodeResults={geocodeResults}
        onGeocodeResults={handleGeocodeResults}
        onResultSelect={handleResultSelect}
        placeholder="Select a waypoint..."
        testId={`waypoint-input-${index}`}
        leftContent={
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                className="cursor-grab active:cursor-grabbing"
                size="sm"
                {...listeners}
                aria-label={`Drag handle for waypoint ${index + 1}. Press space bar to pick up, use arrow keys to move, space bar to drop.`}
              >
                {index + 1}
                <GripVertical className="size-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Re-shuffle this waypoint</p>
            </TooltipContent>
          </Tooltip>
        }
        rightContent={
          <div className="flex items-center gap-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenu
                  open={locationPicker?.open ?? false}
                  onOpenChange={(open) => {
                    if (open) {
                      // Only open for real candidates — the trigger's click
                      // also fires when fetching/setting directly.
                      if (
                        locationPicker &&
                        locationPicker.candidates.length > 0
                      ) {
                        setLocationPicker({ ...locationPicker, open: true });
                      }
                      return;
                    }
                    setLocationPicker(null);
                  }}
                >
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={handleUseCurrentLocation}
                      data-testid="use-current-location-button"
                      aria-label={`Use my current location for waypoint ${index + 1}`}
                    >
                      <Locate className="size-3" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    data-testid="dawarich-location-picker"
                  >
                    {locationPicker?.candidates.map((location) => (
                      <DropdownMenuItem
                        key={location.id}
                        onSelect={() => applyDawarichLocation(location)}
                        data-testid={`dawarich-location-${location.id}`}
                      >
                        <span className="flex-1">{location.name}</span>
                        <span className="text-muted-foreground text-xs">
                          {formatDistanceToNow(
                            new Date(location.timestamp * 1000),
                            { addSuffix: true }
                          )}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </TooltipTrigger>
              <TooltipContent>
                <p>Use my current location</p>
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={handleZoomToWaypoint}
                  disabled={!selectedCoords}
                  data-testid="zoom-to-waypoint-button"
                  aria-label={`Zoom map to waypoint ${index + 1}`}
                >
                  <Search className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Zoom to this waypoint</p>
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => {
                    doRemoveWaypoint({ index });
                    refetchDirections();
                  }}
                  data-testid="remove-waypoint-button"
                  disabled={
                    waypoints.length < 3 &&
                    !geocodeResults?.some((r) => r.selected)
                  }
                >
                  <Trash className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Remove this waypoint</p>
              </TooltipContent>
            </Tooltip>
          </div>
        }
      />
    </div>
  );
};
