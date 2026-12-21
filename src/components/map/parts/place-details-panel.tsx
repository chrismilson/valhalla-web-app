import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  ChevronUp,
  Compass,
  Crosshair,
  ExternalLink,
  Globe,
  Loader2,
  Locate,
  MapPin,
  Trash2,
  X,
} from 'lucide-react';

import { ListIcon } from '@/components/lists/list-icon';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { CoordinateRow } from '@/components/ui/coordinate-row';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { webSearchUrl } from '@/utils/web-search';
import type { PlaceLabel } from '@/utils/photon';
import {
  formatSavedLocationName,
  type PinnedLocation,
  type PinnedLocationList,
} from '@/utils/pinned-locations';
import { convertDDToDMS } from '../utils';
import { SaveLocationForm } from './save-location-form';

interface PlaceDetailsSavedLocation {
  list: PinnedLocationList;
  location: PinnedLocation;
}

interface PlaceDetailsPanelProps {
  popupLngLat: { lng: number; lat: number };
  elevation: string;
  isHeightLoading: boolean;
  /** Reverse geocoded place label, or null when nothing was found */
  place: PlaceLabel | null;
  isPlaceLoading: boolean;
  savedLocation?: PlaceDetailsSavedLocation | null;
  directionsPanelOpen: boolean;
  onDirectionsFromHere?: (name?: string) => void;
  onAddViaPoint?: (name?: string) => void;
  onDirectionsToHere?: (name?: string) => void;
  onCenterIsochronesHere?: () => void;
  onRemoveSavedLocation?: () => void;
  onClose: () => void;
}

export function PlaceDetailsPanel({
  popupLngLat,
  elevation,
  isHeightLoading,
  place,
  isPlaceLoading,
  savedLocation,
  directionsPanelOpen,
  onDirectionsFromHere,
  onAddViaPoint,
  onDirectionsToHere,
  onCenterIsochronesHere,
  onRemoveSavedLocation,
  onClose,
}: PlaceDetailsPanelProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const [peekHeightPx, setPeekHeightPx] = useState(0);
  const panelRef = useRef<HTMLElement>(null);
  const dragHandleRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startOffset: number;
    maxOffset: number;
    captureTarget: Element | null;
    dragging: boolean;
  } | null>(null);
  const suppressToggleRef = useRef(false);

  useLayoutEffect(() => {
    const handle = dragHandleRef.current;
    if (!handle) return;
    const updatePeekHeight = () => {
      const height = handle.getBoundingClientRect().height;
      if (height > 0) setPeekHeightPx(height);
    };
    updatePeekHeight();
    const observer = new ResizeObserver(updatePeekHeight);
    observer.observe(handle);
    return () => observer.disconnect();
  }, []);

  const lngLatStr = `${popupLngLat.lng.toFixed(6)}, ${popupLngLat.lat.toFixed(6)}`;
  const latLngStr = `${popupLngLat.lat.toFixed(6)}, ${popupLngLat.lng.toFixed(6)}`;
  const dmsStr = `${convertDDToDMS(popupLngLat.lat)} N ${convertDDToDMS(popupLngLat.lng)} E`;
  const valhallaJson = JSON.stringify(
    {
      lon: Number(popupLngLat.lng.toFixed(6)),
      lat: Number(popupLngLat.lat.toFixed(6)),
    },
    null,
    2
  );
  const placeCopyText = place?.context
    ? `${place.name}, ${place.context}`
    : place?.name;
  const placeSearchHref = place ? webSearchUrl(place.name) : null;
  const placeTitle = isPlaceLoading
    ? 'Looking up place name…'
    : (place?.name ??
      `${popupLngLat.lat.toFixed(5)}, ${popupLngLat.lng.toFixed(5)}`);
  const placeSubtitle = isPlaceLoading ? '' : (place?.context ?? '');

  const toggleMobileExpanded = () => {
    if (suppressToggleRef.current) {
      suppressToggleRef.current = false;
      return;
    }
    setMobileExpanded((expanded) => !expanded);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const panel = panelRef.current;
    const handle = dragHandleRef.current;
    if (!panel || !handle) return;
    const panelHeight =
      panel.getBoundingClientRect().height || window.innerHeight * 0.85;
    const handleHeight = handle.getBoundingClientRect().height;
    const maxOffset = Math.max(0, panelHeight - handleHeight);
    const captureTarget =
      event.target instanceof Element &&
      typeof event.target.setPointerCapture === 'function'
        ? event.target
        : event.currentTarget;
    if (typeof captureTarget.setPointerCapture === 'function') {
      captureTarget.setPointerCapture(event.pointerId);
    }
    dragStateRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startOffset: mobileExpanded ? 0 : maxOffset,
      maxOffset,
      captureTarget,
      dragging: false,
    };
    suppressToggleRef.current = false;
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId) return;
    const deltaY = event.clientY - dragState.startY;
    if (!dragState.dragging) {
      if (Math.abs(deltaY) <= 6) return;
      dragState.dragging = true;
      suppressToggleRef.current = true;
      setIsDraggingSheet(true);
    }
    const offset = Math.min(
      dragState.maxOffset,
      Math.max(0, dragState.startOffset + deltaY)
    );
    setDragOffset(offset);
    if (event.cancelable) event.preventDefault();
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    const captureTarget = dragState.captureTarget;
    if (
      captureTarget &&
      typeof captureTarget.hasPointerCapture === 'function' &&
      captureTarget.hasPointerCapture(event.pointerId) &&
      typeof captureTarget.releasePointerCapture === 'function'
    ) {
      captureTarget.releasePointerCapture(event.pointerId);
    }
    if (!dragState.dragging) return;
    const deltaY = event.clientY - dragState.startY;
    setIsDraggingSheet(false);
    setDragOffset(null);
    if (deltaY < -30) {
      setMobileExpanded(true);
    } else if (deltaY > 30) {
      setMobileExpanded(false);
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    const dragState = dragStateRef.current;
    if (dragState && dragState.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    setIsDraggingSheet(false);
    setDragOffset(null);
    suppressToggleRef.current = false;
  };

  const handleLostPointerCapture = () => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    setIsDraggingSheet(false);
    setDragOffset(null);
  };

  const sheetStyle: CSSProperties & { '--place-sheet-peek': string } = {
    '--place-sheet-peek': peekHeightPx > 0 ? `${peekHeightPx}px` : '4.5rem',
    ...(isDraggingSheet && dragOffset !== null
      ? { transform: `translateY(${dragOffset}px)`, transition: 'none' }
      : {}),
  };

  const contentClassName = cn(
    'safe-area-bottom-sheet-content flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4 pt-1',
    !mobileExpanded && !isDraggingSheet && 'hidden md:flex'
  );

  return (
    <aside
      ref={panelRef}
      aria-label="Place details"
      data-testid="place-details-panel"
      style={sheetStyle}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 flex h-[85dvh] flex-col overflow-hidden rounded-t-xl border-t bg-background shadow-lg transition-transform duration-200 ease-out',
        'md:inset-y-0 md:right-auto md:top-0 md:h-full md:w-[360px] md:translate-y-0 md:rounded-none md:border-t-0 md:border-r md:transition-none',
        directionsPanelOpen ? 'md:left-[400px]' : 'md:left-0',
        mobileExpanded
          ? 'translate-y-0'
          : 'translate-y-[calc(100%-var(--place-sheet-peek))]'
      )}
    >
      <div
        ref={dragHandleRef}
        className="safe-area-bottom-sheet-header flex shrink-0 touch-none select-none flex-col gap-1 px-4 pb-3 pt-2 md:hidden"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handleLostPointerCapture}
      >
        <div className="flex items-start gap-2">
          <button
            type="button"
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-left"
            aria-expanded={mobileExpanded}
            aria-label={
              mobileExpanded ? 'Collapse place details' : 'Expand place details'
            }
            onClick={toggleMobileExpanded}
            data-testid="toggle-place-details-button"
          >
            <span
              aria-hidden
              className="h-1.5 w-10 rounded-full bg-muted-foreground/40"
            />
            <span className="flex w-full items-center gap-2">
              <span className="min-w-0 flex-1">
                <span
                  className="block truncate text-sm font-medium"
                  data-testid="place-details-mobile-title"
                >
                  {placeTitle}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  {mobileExpanded
                    ? placeSubtitle || '\u00a0'
                    : 'Pull up for details'}
                </span>
              </span>
              <ChevronUp
                aria-hidden
                className={cn(
                  'size-4 shrink-0 text-muted-foreground transition-transform',
                  mobileExpanded && 'rotate-180'
                )}
              />
            </span>
          </button>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={onClose}
            onPointerDown={(event) => event.stopPropagation()}
            aria-label="Close"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      <div className="hidden shrink-0 items-center justify-between border-b px-4 py-2.5 md:flex">
        <h2 className="text-sm font-semibold">Place details</h2>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onClose}
          aria-label="Close"
        >
          <X className="size-4" />
        </Button>
      </div>

      <div className={contentClassName} data-testid="map-info-popup">
        <Tabs defaultValue="place">
          <TabsList>
            <TabsTrigger value="place">Place</TabsTrigger>
            <TabsTrigger value="save">
              {savedLocation ? 'Saved' : 'Save'}
            </TabsTrigger>
            <TabsTrigger value="coordinates">Coordinates</TabsTrigger>
          </TabsList>

          <TabsContent value="place" className="min-w-0">
            {isPlaceLoading ? (
              <div
                className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground"
                data-testid="place-loading"
              >
                <Loader2 className="size-4 animate-spin" />
                Looking up place name…
              </div>
            ) : place ? (
              <div
                className="flex items-start justify-between gap-2 rounded-lg border px-2 py-2"
                data-testid="place-name"
              >
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div>
                    <div className="text-sm font-medium leading-tight">
                      {placeSearchHref ? (
                        <a
                          href={placeSearchHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline-offset-2 hover:underline"
                          data-testid="place-link"
                        >
                          {place.name}
                          <ExternalLink className="ml-1 inline size-3 align-baseline text-muted-foreground" />
                        </a>
                      ) : (
                        place.name
                      )}
                    </div>
                    {place.context && (
                      <div className="text-xs text-muted-foreground">
                        {place.context}
                      </div>
                    )}
                  </div>
                </div>
                <CopyButton
                  variant="ghost"
                  value={placeCopyText ?? ''}
                  data-testid="place-copy-button"
                />
              </div>
            ) : (
              <div
                className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground"
                data-testid="place-unavailable"
              >
                <MapPin className="size-4" />
                No place name found — see the Coordinates tab
              </div>
            )}

            <div
              className="mt-2 flex items-center justify-center gap-1.5"
              data-testid="place-directions-actions"
            >
              <span className="text-muted-foreground text-sm">Directions:</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Directions from here"
                title="Directions from here"
                onClick={() => onDirectionsFromHere?.(place?.name)}
                data-testid="directions-from-here-button"
              >
                from
              </Button>
              <ArrowRight
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Add as via point"
                title="Add as via point"
                onClick={() => onAddViaPoint?.(place?.name)}
                data-testid="add-via-point-button"
              >
                via
              </Button>
              <ArrowRight
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Directions to here"
                title="Directions to here"
                onClick={() => onDirectionsToHere?.(place?.name)}
                data-testid="directions-to-here-button"
              >
                to
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="save">
            {savedLocation ? (
              <div
                className="flex min-w-0 flex-col gap-2"
                data-testid="saved-location-details"
              >
                <div className="flex items-start gap-2 rounded-lg border px-2 py-2">
                  <ListIcon emoji={savedLocation.list.icon} size="md" />
                  <div className="min-w-0">
                    <div className="text-muted-foreground text-xs">
                      {savedLocation.list.name}
                    </div>
                    <div className="text-sm font-medium leading-tight">
                      {formatSavedLocationName(savedLocation.location)}
                    </div>
                  </div>
                </div>
                {savedLocation.location.notes && (
                  <p
                    className="whitespace-pre-wrap rounded-md border px-2 py-1.5 text-sm"
                    data-testid="saved-location-details-notes"
                  >
                    {savedLocation.location.notes}
                  </p>
                )}
                <Button
                  type="button"
                  variant="destructive-outline"
                  size="sm"
                  onClick={onRemoveSavedLocation}
                  data-testid="delete-saved-location-popup-button"
                >
                  <Trash2 className="size-3.5" />
                  Remove from list
                </Button>
              </div>
            ) : (
              <SaveLocationForm
                lng={popupLngLat.lng}
                lat={popupLngLat.lat}
                placeName={place?.name}
                onClose={onClose}
              />
            )}
          </TabsContent>

          <TabsContent value="coordinates" className="flex flex-col gap-2">
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Center isochrones here"
                title="Center isochrones here"
                onClick={onCenterIsochronesHere}
                data-testid="center-isochrones-here-button"
              >
                <Crosshair className="size-4" />
              </Button>
            </div>

            <CoordinateRow
              label="Longitude, Latitude"
              value={lngLatStr}
              copyText={lngLatStr.replace(' ', '')}
              icon={<Locate className="size-3.5" />}
              testId="dd"
            />

            <CoordinateRow
              label="Latitude, Longitude"
              value={latLngStr}
              copyText={latLngStr.replace(' ', '')}
              icon={<Globe className="size-3.5" />}
              testId="latlng"
            />

            <CoordinateRow
              label="Latitude, Longitude (DMS)"
              value={dmsStr}
              copyText={dmsStr}
              icon={<Compass className="size-3.5" />}
              testId="dms"
            />

            <CoordinateRow
              label="Valhalla location object for API requests"
              value="Valhalla Location JSON"
              copyText={valhallaJson}
              icon={<MapPin className="size-3.5" />}
              testId="location-json"
            />

            <CoordinateRow
              label="Elevation at this point"
              value={elevation}
              icon={<ArrowUpDown className="size-3.5" />}
              isLoading={isHeightLoading}
              testId="elevation"
            />
          </TabsContent>
        </Tabs>
      </div>
    </aside>
  );
}
