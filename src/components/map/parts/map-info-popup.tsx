import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { CoordinateRow } from '@/components/ui/coordinate-row';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  X,
  Locate,
  Globe,
  Compass,
  MapPin,
  ArrowUpDown,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { convertDDToDMS } from '../utils';
import { webSearchUrl } from '@/utils/web-search';
import type { PlaceLabel } from '@/utils/photon';
import { SaveLocationForm } from './save-location-form';

interface MapInfoPopupProps {
  popupLngLat: { lng: number; lat: number };
  elevation: string;
  isHeightLoading: boolean;
  /** Reverse geocoded place label, or null when nothing was found */
  place: PlaceLabel | null;
  isPlaceLoading: boolean;
  onClose: () => void;
}

export function MapInfoPopup({
  popupLngLat,
  elevation,
  isHeightLoading,
  place,
  isPlaceLoading,
  onClose,
}: MapInfoPopupProps) {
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

  return (
    <div className="flex flex-col gap-2 px-4 py-6" data-testid="map-info-popup">
      <Button
        variant="ghost"
        size="icon-xs"
        onClick={onClose}
        className="absolute right-1 top-1"
        aria-label="Close"
      >
        <X className="size-4" />
      </Button>

      <Tabs defaultValue="place">
        <TabsList className="mr-8">
          <TabsTrigger value="place">Place</TabsTrigger>
          <TabsTrigger value="save">Save</TabsTrigger>
          <TabsTrigger value="coordinates">Coordinates</TabsTrigger>
        </TabsList>

        <TabsContent value="place" className="min-w-72">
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
        </TabsContent>

        <TabsContent value="save">
          <SaveLocationForm
            lng={popupLngLat.lng}
            lat={popupLngLat.lat}
            placeName={place?.name}
            onClose={onClose}
          />
        </TabsContent>

        <TabsContent value="coordinates" className="flex flex-col gap-2">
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
  );
}
