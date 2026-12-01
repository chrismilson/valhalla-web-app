import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';

import type {
  ActiveWaypoint,
  ParsedDirectionsGeometry,
  ValhallaRouteResponse,
} from '@/components/types';
import {
  getValhallaUrl,
  buildDirectionsRequest,
  parseDirectionsGeometry,
  showValhallaWarnings,
  getValhallaHeaders,
} from '@/utils/valhalla';
import {
  TRANSIT_ROUTE_VARIANTS,
  mergeTransitVariantOutcomes,
  type TransitVariantOutcome,
} from '@/utils/transit-route-variants';
import { refineStationWalks } from '@/utils/transit-station-walks';
import { forward_geocode, parseGeocodeResponse } from '@/utils/photon';
import { filterProfileSettings } from '@/utils/filter-profile-settings';
import { getDirectionsLanguage } from '@/utils/directions-language';
import { useCommonStore } from '@/stores/common-store';
import { useDirectionsStore, type Waypoint } from '@/stores/directions-store';
import { router } from '@/routes';

const getActiveWaypoints = (waypoints: Waypoint[]): ActiveWaypoint[] =>
  waypoints.flatMap((wp) => wp.geocodeResults.filter((r) => r.selected));

const requestRoute = async (
  jsonRequest: unknown
): Promise<ValhallaRouteResponse> => {
  const params = new URLSearchParams({
    json: JSON.stringify(jsonRequest),
  });

  const response = await fetch(`${getValhallaUrl()}/route?${params}`, {
    headers: getValhallaHeaders(),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    let errorMsg = errorData.error || 'Could not fetch resource';

    // Append context for route-specific error
    if (errorData.error_code === 154) {
      errorMsg += ` for route.`;
    }

    throw new Error(errorMsg);
  }

  return response.json();
};

const parseRouteGeometry = (
  routeResponse: ValhallaRouteResponse
): ParsedDirectionsGeometry => {
  const data = routeResponse as ParsedDirectionsGeometry;

  // Parse geometry for main route
  data.decodedGeometry = parseDirectionsGeometry(data);

  // Parse geometry for alternates
  data.alternates?.forEach((alternate, i) => {
    if (alternate) {
      (data.alternates![i] as ParsedDirectionsGeometry).decodedGeometry =
        parseDirectionsGeometry(alternate);
    }
  });

  return data;
};

async function fetchTransitDirections({
  activeWaypoints,
  settings,
  dateTime,
  language,
}: {
  activeWaypoints: ActiveWaypoint[];
  settings: ReturnType<typeof filterProfileSettings>;
  dateTime: { type: number; value: string };
  language: string;
}) {
  // Valhalla ignores `alternates` for multimodal (time-dependent searches get
  // no alternates), so route options come from the fan-out below instead.
  const variantOutcomes = await Promise.all(
    TRANSIT_ROUTE_VARIANTS.map(
      async (variant): Promise<TransitVariantOutcome> => {
        const valhallaRequest = buildDirectionsRequest({
          profile: 'transit',
          activeWaypoints,
          // @ts-expect-error todo: initial settings and filtered settings types mismatch
          settings,
          dateTime,
          language,
          costingOverrides: variant.overrides,
          requestId: variant.id,
        });
        // One itinerary per variant. Valhalla ignores `alternates` on multimodal
        // requests today; this keeps the fan-out one-response-per-variant if
        // that ever changes.
        valhallaRequest.json.alternates = 0;

        try {
          const routeResponse = await requestRoute(valhallaRequest.json);
          return { variant, response: routeResponse };
        } catch (variantError) {
          // A biased variant can be unsatisfiable (e.g. "Prefer trains" where
          // only buses run) — it just drops out of the offered options.
          console.info(
            `Transit route option "${variant.label}" unavailable:`,
            variantError
          );
          return {
            variant,
            error:
              variantError instanceof Error
                ? variantError
                : new Error(String(variantError)),
          };
        }
      }
    )
  );

  const merged = mergeTransitVariantOutcomes(variantOutcomes);

  // Valhalla teleports the walk legs onto and off of station platforms with
  // synthetic connector geometry. Re-route those steps as tiny pedestrian-
  // only requests once per surviving itinerary, before the geometry is
  // parsed from the shapes.
  await refineStationWalks(merged, requestRoute, {
    pedestrianCosting: (
      settings.costing as { pedestrian?: Record<string, unknown> }
    ).pedestrian,
    excludePolygons: settings.directions.exclude_polygons,
  });

  showValhallaWarnings(merged.trip.warnings);
  return parseRouteGeometry(merged);
}

async function fetchDirections() {
  const waypoints = useDirectionsStore.getState().waypoints;
  const profile = router.state.location.search.profile;
  const { dateTime, settings: rawSettings } = useCommonStore.getState();

  const activeWaypoints = getActiveWaypoints(waypoints);
  if (activeWaypoints.length < 2) {
    return null;
  }

  const settings = filterProfileSettings(profile || 'bicycle', rawSettings);
  const language = getDirectionsLanguage();

  if (profile === 'transit') {
    return fetchTransitDirections({
      activeWaypoints,
      settings,
      dateTime,
      language,
    });
  }

  const valhallaRequest = buildDirectionsRequest({
    profile: profile || 'bicycle',
    activeWaypoints,
    // @ts-expect-error todo: initial settings and filtered settings types mismatch
    settings,
    dateTime,
    language,
  });

  const routeResponse = await requestRoute(valhallaRequest.json);
  const data = parseRouteGeometry(routeResponse);

  showValhallaWarnings(data.trip.warnings);

  return data;
}

export function useDirectionsQuery() {
  const showLoading = useCommonStore((state) => state.showLoading);
  const zoomTo = useCommonStore((state) => state.zoomTo);
  const receiveRouteResults = useDirectionsStore(
    (state) => state.receiveRouteResults
  );
  const clearRoutes = useDirectionsStore((state) => state.clearRoutes);

  return useQuery({
    queryKey: ['directions'],
    queryFn: async () => {
      showLoading(true);
      try {
        const data = await fetchDirections();
        if (data) {
          receiveRouteResults({ data });
          zoomTo(data.decodedGeometry);
        }
        return data;
      } catch (error) {
        clearRoutes();
        if (error instanceof Error) {
          toast.warning('Error', {
            description: error.message,
            position: 'bottom-center',
            duration: 5000,
            closeButton: true,
          });
        }
        throw error;
      } finally {
        setTimeout(() => showLoading(false), 500);
      }
    },
    enabled: false,
    retry: false,
  });
}

export function useSetWaypointFromCoords() {
  const receiveGeocodeResults = useDirectionsStore(
    (state) => state.receiveGeocodeResults
  );
  const updateTextInput = useDirectionsStore((state) => state.updateTextInput);
  const addEmptyWaypointToEnd = useDirectionsStore(
    (state) => state.addEmptyWaypointToEnd
  );
  const updatePlaceholderAddressAtIndex = useDirectionsStore(
    (state) => state.updatePlaceholderAddressAtIndex
  );

  const setWaypointFromCoords = async (
    lng: number,
    lat: number,
    index: number,
    options?: { isPermalink?: boolean; name?: string }
  ) => {
    // For permalink loading, add waypoint if needed
    if (options?.isPermalink) {
      const waypointCount = useDirectionsStore.getState().waypoints.length;
      const missingWaypoints = index + 1 - waypointCount;

      for (let i = 0; i < missingWaypoints; i++) {
        addEmptyWaypointToEnd();
      }
    }

    // Set placeholder immediately
    updatePlaceholderAddressAtIndex(index, lng, lat);

    const lngLat: [number, number] = [lng, lat];
    // A human-readable name (from the permalink's wpn param) is preferred
    // over raw coordinates, so shared links show the original place names.
    const title = options?.name || `${lng.toFixed(6)}, ${lat.toFixed(6)}`;
    const address: ActiveWaypoint = {
      title,
      key: 0,
      selected: true,
      addresslnglat: lngLat,
      sourcelnglat: lngLat,
      displaylnglat: lngLat,
      addressindex: 0,
    };
    const addresses = [address];
    receiveGeocodeResults({ addresses, index });
    updateTextInput({
      inputValue: title,
      index,
      addressindex: 0,
    });
    return addresses;
  };

  return { setWaypointFromCoords };
}

async function fetchForwardGeocode(
  userInput: string,
  lngLat?: [number, number]
): Promise<ActiveWaypoint[]> {
  if (lngLat) {
    return [
      {
        title: lngLat.toString(),
        key: 0,
        selected: false,
        addresslnglat: lngLat,
        sourcelnglat: lngLat,
        displaylnglat: lngLat,
        addressindex: 0,
      },
    ];
  }

  const response = await forward_geocode(userInput);
  const addresses = parseGeocodeResponse(response.data);

  if (addresses.length === 0) {
    toast.warning('No addresses', {
      description: 'Sorry, no addresses can be found.',
      position: 'bottom-center',
      duration: 5000,
      closeButton: true,
    });
  }

  return addresses as ActiveWaypoint[];
}

export function useForwardGeocodeDirections() {
  const receiveGeocodeResults = useDirectionsStore(
    (state) => state.receiveGeocodeResults
  );

  const forwardGeocode = async (
    userInput: string,
    index: number,
    lngLat?: [number, number]
  ) => {
    try {
      const addresses = await fetchForwardGeocode(userInput, lngLat);
      receiveGeocodeResults({
        addresses,
        index,
      });
      return addresses;
    } catch (error) {
      console.error('Forward geocode error:', error);
      throw error;
    }
  };

  return { forwardGeocode };
}
