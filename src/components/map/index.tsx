import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import maplibregl from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import type { MapGeoJSONFeature } from 'maplibre-gl';
import { useParams, useSearch, useNavigate } from '@tanstack/react-router';
import {
  Map,
  Marker,
  Popup,
  type MapRef,
  NavigationControl,
} from 'react-map-gl/maplibre';
import type { MaplibreTerradrawControl } from '@watergis/maplibre-gl-terradraw';
import 'maplibre-gl/dist/maplibre-gl.css';

import { throttle } from 'throttle-debounce';
import { useTheme } from 'next-themes';
import {
  getValhallaUrl,
  buildHeightRequest,
  getValhallaHeaders,
} from '@/utils/valhalla';
import { buildHeightgraphData } from '@/utils/heightgraph';
import { reverse_geocode_place, type PlaceLabel } from '@/utils/photon';
import type { ThemeFlavor } from '@/utils/theme';
import { getEffectiveTheme } from '@/utils/theme';
import HeightGraph from '@/components/heightgraph';
import { DrawControl } from './draw-control';
import type { ParsedDirectionsGeometry, Summary } from '@/components/types';
import type { FeatureCollection } from 'geojson';
import RoutingIcon from '@/images/routing_icon_minimal_bw.svg?url';
import IsochronesIcon from '@/images/isochrones_icon_minimal_bw.svg?url';
import MvtIcon from '@/images/mvt_icon_minimal_bw.svg?url';
import OSMIcon from '@/images/osm_icon.png';
import { ToolButton } from './parts/tool-button';

import { MapStyleControl } from './map-style-control';
import { getInitialMapStyle, getCustomStyle, getMapStyleUrl } from './utils';
import {
  CLICK_DELAY_MS,
  DEFAULT_MAP_STYLE_ID,
  DOUBLE_TAP_THRESHOLD_MS,
} from './constants';
import type { MapStyleType } from './types';
import { RouteLines } from './parts/route-lines';
import { HighlightSegment } from './parts/highlight-segment';
import { IsochronePolygons } from './parts/isochrone-polygons';
import { IsochroneLocations } from './parts/isochrone-locations';
import { HeightgraphHoverMarker } from './parts/heightgraph-hover-marker';
import { BrandLogos } from './parts/brand-logos';
import { MapInfoPopup } from './parts/map-info-popup';
import { SearchThisArea } from './parts/search-this-area';
import { MapSearch } from './parts/map-search';
import { DawarichLocate } from './parts/dawarich-locate';
import { MapContextMenu } from './parts/map-context-menu';
import { RouteHoverPopup } from './parts/route-hover-popup';
import { TilesInfoPopup } from './parts/tiles-info-popup';
import { SavedLocationMarker } from './parts/saved-location-marker';
import { SavedLocationPopup } from './parts/saved-location-popup';
import {
  VALHALLA_EDGES_LAYER_ID,
  VALHALLA_NODES_LAYER_ID,
  VALHALLA_SHORTCUTS_LAYER_ID,
  VALHALLA_ACCESS_RESTRICTIONS_PERMANENT_LAYER_ID,
  VALHALLA_ACCESS_RESTRICTIONS_TIMED_LAYER_ID,
} from '@/components/tiles/valhalla-layers';
import { MarkerIcon, MarkerDot, type MarkerColor } from './parts/marker-icon';

// PMTiles protocol: the basemap source is a single pmtiles archive fetched by
// HTTP range requests (see public/styles/pmtiles.json). Must run before the
// first Map is created — module scope guarantees that.
const pmtilesProtocol = new Protocol();
maplibregl.addProtocol('pmtiles', (params, abortController) =>
  pmtilesProtocol.tile(params, abortController)
);
import { maxBounds } from './constants';
import { formatMapHash, getInitialMapPosition, LAST_CENTER_KEY } from './utils';
import { useCommonStore } from '@/stores/common-store';
import { useDirectionsStore } from '@/stores/directions-store';
import { useIsochronesStore } from '@/stores/isochrones-store';
import { useSearchAreaStore } from '@/stores/search-area-store';
import { useMapSearchStore } from '@/stores/map-search-store';
import { usePinnedLocationsStore } from '@/stores/pinned-locations-store';
import { formatSavedLocationName } from '@/utils/pinned-locations';
import { useDawarichLocationsQuery } from '@/hooks/use-dawarich-queries';
import type { LastKnownLocation } from '@/utils/dawarich';
import { formatDistanceToNow } from 'date-fns';
import {
  useDirectionsQuery,
  useSetWaypointFromCoords,
} from '@/hooks/use-directions-queries';
import {
  useIsochronesQuery,
  useReverseGeocodeIsochrones,
} from '@/hooks/use-isochrones-queries';

interface MarkerData {
  id: string;
  lng: number;
  lat: number;
  type: 'waypoint' | 'isocenter' | 'candidate' | 'search' | 'dawarich';
  /** Which feature a candidate belongs to (the tab pickers vs the search tool). */
  source?: 'search';
  index?: number;
  title?: string;
  color?: MarkerColor;
  shape?: string;
  number?: string;
  /** Index of the geocode result within its waypoint's result list. */
  addressindex?: number;
}

// Dot colors for Dawarich markers, one person each: blue anchors the key
// owner, family members take the rest in stable id order (cycling when a
// family outgrows the palette).
const DAWARICH_MARKER_COLORS: MarkerColor[] = [
  'blue',
  'green',
  'purple',
  'red',
  'orange',
  'teal',
  'pink',
  'grey',
];

export const MapComponent = () => {
  const { activeTab } = useParams({ from: '/$activeTab' });
  const navigate = useNavigate({ from: '/$activeTab' });
  const coordinates = useCommonStore((state) => state.coordinates);
  const directionsPanelOpen = useCommonStore(
    (state) => state.directionsPanelOpen
  );
  const toggleDirections = useCommonStore((state) => state.toggleDirections);
  const updateSettings = useCommonStore((state) => state.updateSettings);
  const setMapReady = useCommonStore((state) => state.setMapReady);
  const { style, wps } = useSearch({ from: '/$activeTab' });
  const [showInfoPopup, setShowInfoPopup] = useState(false);
  const [showContextPopup, setShowContextPopup] = useState(false);
  const [selectedSavedLocation, setSelectedSavedLocation] = useState<{
    listId: string;
    locationId: string;
  } | null>(null);
  const [isHeightLoading, setIsHeightLoading] = useState(false);
  const [popupLngLat, setPopupLngLat] = useState<{
    lng: number;
    lat: number;
  } | null>(null);
  const [elevation, setElevation] = useState('');
  const [place, setPlace] = useState<PlaceLabel | null>(null);
  const [isPlaceLoading, setIsPlaceLoading] = useState(false);
  const [heightPayload, setHeightPayload] = useState<{
    range: boolean;
    shape: { lat: number; lon: number }[];
    id: string;
  } | null>(null);
  const [heightgraphData, setHeightgraphData] = useState<FeatureCollection[]>(
    []
  );
  const [isHeightgraphExpanded, setIsHeightgraphExpanded] = useState(false);
  const pinnedLists = usePinnedLocationsStore((state) => state.lists);
  const deleteSavedLocation = usePinnedLocationsStore(
    (state) => state.deleteLocation
  );
  const waypoints = useDirectionsStore((state) => state.waypoints);
  const directionResults = useDirectionsStore((state) => state.results);
  const directionsSuccessful = useDirectionsStore((state) => state.successful);
  const activeRouteIndex = useDirectionsStore(
    (state) => state.activeRouteIndex
  );
  const setActiveRouteIndex = useDirectionsStore(
    (state) => state.setActiveRouteIndex
  );

  const { refetch: refetchDirections } = useDirectionsQuery();
  const { refetch: refetchIsochrones } = useIsochronesQuery();
  const dawarichLocations = useDawarichLocationsQuery();
  const { setWaypointFromCoords } = useSetWaypointFromCoords();
  const { reverseGeocode: reverseGeocodeIsochrones } =
    useReverseGeocodeIsochrones();
  const [heightgraphHoverDistance, setHeightgraphHoverDistance] = useState<
    number | null
  >(null);
  const [routeHoverPopup, setRouteHoverPopup] = useState<{
    lng: number;
    lat: number;
    summary: Summary;
  } | null>(null);
  const isDraggingMarkerRef = useRef(false);
  const [tilesPopup, setTilesPopup] = useState<{
    lng: number;
    lat: number;
    features: MapGeoJSONFeature[];
  } | null>(null);
  const [viewState, setViewState] = useState(() => {
    const { center, zoom } = getInitialMapPosition({
      mapHash: window.location.hash,
      hasWaypoints: Boolean(wps),
    });
    return { longitude: center[0], latitude: center[1], zoom };
  });
  const [currentMapStyle, setCurrentMapStyle] = useState<MapStyleType>(
    getInitialMapStyle(style)
  );
  const [customStyleData, setCustomStyleData] =
    useState<maplibregl.StyleSpecification | null>(() => getCustomStyle());

  // Theme flavor driving the basemap (light/dark protomaps variant).
  // resolvedTheme is undefined until next-themes mounts, so the initial
  // value is resolved synchronously (same logic) to fetch the right style
  // on the first render.
  const { resolvedTheme } = useTheme();
  const [themeFlavor, setThemeFlavor] = useState<ThemeFlavor>(() =>
    getEffectiveTheme()
  );
  useEffect(() => {
    if (resolvedTheme === 'light' || resolvedTheme === 'dark') {
      setThemeFlavor(resolvedTheme);
    }
  }, [resolvedTheme]);

  const resolvedMapStyle = useMemo(() => {
    if (currentMapStyle === 'custom') {
      return customStyleData ?? getMapStyleUrl(DEFAULT_MAP_STYLE_ID);
    }
    return getMapStyleUrl(currentMapStyle, themeFlavor);
  }, [
    currentMapStyle,
    customStyleData,
    themeFlavor,
  ]) as unknown as maplibregl.StyleSpecification;

  const mapRef = useRef<MapRef>(null);
  const drawRef = useRef<MaplibreTerradrawControl | null>(null);
  const touchStartTimeRef = useRef<number | null>(null);
  const touchLocationRef = useRef<{ x: number; y: number } | null>(null);
  const handledLongPressRef = useRef<boolean>(false);
  const clickStateRef = useRef<{
    timer: ReturnType<typeof setTimeout> | null;
    pendingLngLat: { lng: number; lat: number } | null;
    lastTapTime: number;
  }>({
    timer: null,
    pendingLngLat: null,
    lastTapTime: 0,
  });

  const cancelPendingClick = useCallback(() => {
    if (clickStateRef.current.timer) {
      clearTimeout(clickStateRef.current.timer);
      clickStateRef.current.timer = null;
      clickStateRef.current.pendingLngLat = null;
    }
  }, []);

  const throttledSetHeightgraphHoverDistance = useMemo(
    () => throttle(50, setHeightgraphHoverDistance),
    []
  );

  const handleStyleChange = useCallback((style: MapStyleType) => {
    setCurrentMapStyle(style);

    const url = new URL(window.location.href);
    if (style !== DEFAULT_MAP_STYLE_ID) {
      url.searchParams.set('style', style);
    } else {
      url.searchParams.delete('style');
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  const handleCustomStyleLoaded = useCallback(
    (styleData: maplibregl.StyleSpecification) => {
      setCustomStyleData(styleData);
      setCurrentMapStyle('custom');

      const url = new URL(window.location.href);
      url.searchParams.set('style', 'custom');
      window.history.replaceState({}, '', url.toString());
    },
    []
  );

  const updateExcludePolygons = useCallback(() => {
    if (!drawRef.current) return;
    const terraDrawInstance = drawRef.current.getTerraDrawInstance();
    if (!terraDrawInstance) return;

    const snapshot = terraDrawInstance.getSnapshot();
    const excludePolygons: number[][][] = [];

    snapshot.forEach((feature) => {
      if (feature.geometry.type === 'Polygon') {
        const coords = feature.geometry.coordinates[0];
        if (coords) {
          const lngLatArray = coords.map((coord) => [
            coord[0] ?? 0,
            coord[1] ?? 0,
          ]);
          excludePolygons.push(lngLatArray);
        }
      }
    });

    updateSettings('exclude_polygons', excludePolygons as unknown as string);

    if (activeTab === 'directions') {
      refetchDirections();
    } else {
      refetchIsochrones();
    }
  }, [activeTab, refetchDirections, updateSettings, refetchIsochrones]);

  const updateWaypointPosition = useCallback(
    (object: { latLng: { lat: number; lng: number }; index: number }) => {
      setWaypointFromCoords(
        object.latLng.lng,
        object.latLng.lat,
        object.index
      ).then(() => {
        refetchDirections();
      });
    },
    [setWaypointFromCoords, refetchDirections]
  );

  const updateIsoPosition = useCallback(
    (lng: number, lat: number) => {
      reverseGeocodeIsochrones(lng, lat).then(() => {
        refetchIsochrones();
      });
    },
    [reverseGeocodeIsochrones, refetchIsochrones]
  );

  const handleOpenOSM = useCallback(() => {
    if (!mapRef.current) return;
    const { lng, lat } = mapRef.current.getCenter();
    const zoom = Math.round(mapRef.current.getZoom());
    const osmURL = `https://www.openstreetmap.org/#map=${zoom}/${lat}/${lng}`;
    window.open(osmURL, '_blank');
  }, []);

  // Camera move for the Dawarich locate button: fly to the owner's last
  // point when there is one, otherwise frame everyone (single member without
  // own data, or a spread family).
  const flyToDawarichLocations = useCallback(
    (locations: LastKnownLocation[]) => {
      if (!mapRef.current || locations.length === 0) return;

      if (locations.length === 1) {
        const location = locations[0]!;
        mapRef.current.flyTo({
          center: [location.longitude, location.latitude],
          zoom: 14,
        });
        return;
      }

      const first = locations[0]!;
      const bounds = locations.reduce(
        (acc, location) => acc.extend([location.longitude, location.latitude]),
        new maplibregl.LngLatBounds(
          [first.longitude, first.latitude],
          [first.longitude, first.latitude]
        )
      );
      mapRef.current.fitBounds(bounds, { padding: 80, maxZoom: 14 });
    },
    []
  );

  const handleNavigateToTab = useCallback(
    (tab: string) => {
      if (!directionsPanelOpen) {
        toggleDirections();
      }
      navigate({ params: { activeTab: tab }, hash: true });
    },
    [directionsPanelOpen, toggleDirections, navigate]
  );

  const getHeight = useCallback(async (lng: number, lat: number) => {
    setIsHeightLoading(true);

    try {
      const response = await fetch(`${getValhallaUrl()}/height`, {
        method: 'POST',
        headers: getValhallaHeaders(),
        body: JSON.stringify(buildHeightRequest([[lat, lng]])),
      });

      if (!response.ok) {
        throw new Error('Could not fetch resource');
      }

      const data = await response.json();

      if ('height' in data) {
        setElevation(data.height[0] + ' m');
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsHeightLoading(false);
    }
  }, []);

  const getPlace = useCallback(
    async (lng: number, lat: number, zoom: number) => {
      setIsPlaceLoading(true);
      setPlace(null);

      try {
        setPlace(await reverse_geocode_place(lng, lat, zoom));
      } catch (error) {
        console.error(error);
      } finally {
        setIsPlaceLoading(false);
      }
    },
    []
  );

  const handleAddWaypoint = useCallback(
    (index: number) => {
      if (!popupLngLat) return;
      setShowContextPopup(false);

      updateWaypointPosition({
        latLng: { lat: popupLngLat.lat, lng: popupLngLat.lng },
        index,
      });
    },
    [popupLngLat, updateWaypointPosition]
  );

  const handleAddIsoWaypoint = useCallback(() => {
    if (!popupLngLat) return;
    setShowContextPopup(false);
    updateIsoPosition(popupLngLat.lng, popupLngLat.lat);
  }, [popupLngLat, updateIsoPosition]);

  const getHeightData = useCallback(async () => {
    const activeRoute =
      activeRouteIndex === 0
        ? directionResults.data
        : (directionResults.data?.alternates?.[activeRouteIndex - 1] as
            | ParsedDirectionsGeometry
            | undefined);
    if (!activeRoute?.decodedGeometry) return;

    const heightPayloadNew = buildHeightRequest(
      activeRoute.decodedGeometry as [number, number][]
    );

    if (JSON.stringify(heightPayload) !== JSON.stringify(heightPayloadNew)) {
      setIsHeightLoading(true);
      setHeightPayload(heightPayloadNew);

      try {
        const response = await fetch(`${getValhallaUrl()}/height`, {
          method: 'POST',
          headers: getValhallaHeaders(),
          body: JSON.stringify(heightPayloadNew),
        });

        if (!response.ok) {
          throw new Error('Could not fetch resource');
        }

        const data = await response.json();

        const reversedGeometry = JSON.parse(
          JSON.stringify(activeRoute.decodedGeometry)
        ).map((pair: number[]) => {
          return [...pair.reverse()];
        });
        const heightData = buildHeightgraphData(
          reversedGeometry,
          data.range_height
        );
        setHeightgraphData(heightData);
      } catch (error) {
        console.error(error);
      } finally {
        setIsHeightLoading(false);
      }
    }
  }, [directionResults, activeRouteIndex, heightPayload]);

  useEffect(() => {
    if (isHeightgraphExpanded) {
      getHeightData();
    }
  }, [isHeightgraphExpanded, getHeightData]);

  // Update markers when waypoints or isochrone centers change
  const geocodeResults = useIsochronesStore((state) => state.geocodeResults);
  const updateDirectionsInput = useDirectionsStore(
    (state) => state.updateTextInput
  );
  const updateIsochroneInput = useIsochronesStore(
    (state) => state.updateTextInput
  );
  const clearSearchAreaQuery = useSearchAreaStore(
    (state) => state.clearLastQuery
  );
  // The search-area button is only ever shown for the current last query,
  // so taking it down on candidate selection means clearing that query.
  const lastSearchAreaQuery = useSearchAreaStore((state) => state.lastQuery);
  const searchGeocodeResults = useMapSearchStore(
    (state) => state.geocodeResults
  );
  const updateSearchInput = useMapSearchStore((state) => state.updateTextInput);
  const markers = useMemo(() => {
    const newMarkers: MarkerData[] = [];

    // Add waypoint markers
    waypoints.forEach((waypoint, index) => {
      const isOrigin = index === 0;
      const isDestination =
        index === waypoints.length - 1 && waypoints.length > 1;
      const color: MarkerColor = isOrigin
        ? 'green'
        : isDestination
          ? 'red'
          : 'grey';
      waypoint.geocodeResults.forEach((address) => {
        // Skip malformed entries (no coordinates to pin — e.g. a stale
        // no-result sentinel) rather than crashing the marker derivation.
        if (address.selected && address.displaylnglat) {
          newMarkers.push({
            id: `waypoint-${index}`,
            lng: address.displaylnglat[0],
            lat: address.displaylnglat[1],
            type: 'waypoint',
            index: index,
            title: address.title,
            color,
            number: (index + 1).toString(),
          });
        }
      });
    });

    // Add isochrone center marker
    geocodeResults.forEach((address) => {
      if (address.selected && address.displaylnglat) {
        newMarkers.push({
          id: 'iso-center',
          lng: address.displaylnglat[0],
          lat: address.displaylnglat[1],
          type: 'isocenter',
          title: address.title,
          color: 'purple',
          shape: 'star',
          number: '1',
        });
      }
    });

    // Unselected geocode results of the active tab: transient candidate
    // markers, so every possibility stays visible until one is picked.
    // Never draggable, and excluded from fitBounds (see the effect below).
    if (activeTab === 'directions') {
      waypoints.forEach((waypoint, index) => {
        // Same role colors as the selected waypoint markers, so candidates
        // for the origin / destination / vias stay distinguishable.
        const isOrigin = index === 0;
        const isDestination =
          index === waypoints.length - 1 && waypoints.length > 1;
        const candidateColor: MarkerColor = isOrigin
          ? 'green'
          : isDestination
            ? 'red'
            : 'grey';
        waypoint.geocodeResults.forEach((address) => {
          if (!address.selected && address.displaylnglat) {
            newMarkers.push({
              id: `candidate-waypoint-${index}-${address.addressindex}`,
              lng: address.displaylnglat[0],
              lat: address.displaylnglat[1],
              type: 'candidate',
              index: index,
              addressindex: address.addressindex,
              title: address.title,
              color: candidateColor,
            });
          }
        });
      });
    } else if (activeTab === 'isochrones') {
      geocodeResults.forEach((address) => {
        if (!address.selected && address.displaylnglat) {
          newMarkers.push({
            id: `candidate-iso-center-${address.addressindex}`,
            lng: address.displaylnglat[0],
            lat: address.displaylnglat[1],
            type: 'candidate',
            addressindex: address.addressindex,
            title: address.title,
            color: 'blue',
          });
        }
      });
    }

    // Map-search tool results: shown on every tab, independent of the
    // active picker. The selected result pins the place the map last flew
    // to; unselected ones stay visible as candidates, mirroring the
    // waypoint/isochrone pickers. Never draggable, and excluded from
    // fitBounds (search flies with its own flyTo).
    searchGeocodeResults.forEach((address) => {
      if (!address.displaylnglat) return;
      if (address.selected) {
        newMarkers.push({
          id: 'search-result',
          lng: address.displaylnglat[0],
          lat: address.displaylnglat[1],
          type: 'search',
          title: address.title,
          color: 'blue',
        });
      } else {
        newMarkers.push({
          id: `candidate-search-${address.addressindex}`,
          lng: address.displaylnglat[0],
          lat: address.displaylnglat[1],
          type: 'candidate',
          source: 'search',
          addressindex: address.addressindex,
          title: address.title,
          color: 'blue',
        });
      }
    });

    // Dawarich last-known locations (self + family members): shown on every
    // tab once fetched, as dots centered on the fix (MarkerDot). The hover
    // tooltip names the person and clicking one flies to it. Never
    // draggable, and excluded from fitBounds (the locate button moves the
    // camera itself).
    // Per-person colors: "You" anchors on blue; family members take the
    // remaining palette colors in stable id order, so each person keeps
    // their own color across reloads and API orderings. A family larger
    // than the member palette cycles it.
    const memberIds = (dawarichLocations.data ?? [])
      .filter((location) => location.id !== 'self')
      .map((location) => location.id)
      .sort();
    const dawarichColorFor = (location: LastKnownLocation): MarkerColor => {
      if (location.id === 'self') return DAWARICH_MARKER_COLORS[0] ?? 'blue';
      const index = memberIds.indexOf(location.id);
      const paletteSize = DAWARICH_MARKER_COLORS.length - 1;
      return DAWARICH_MARKER_COLORS[1 + (index % paletteSize)] ?? 'grey';
    };
    dawarichLocations.data?.forEach((location) => {
      newMarkers.push({
        id: `dawarich-${location.id}`,
        lng: location.longitude,
        lat: location.latitude,
        type: 'dawarich',
        title: `${location.name} · ${formatDistanceToNow(
          new Date(location.timestamp * 1000),
          { addSuffix: true }
        )}`,
        color: dawarichColorFor(location),
      });
    });

    return newMarkers;
  }, [
    waypoints,
    geocodeResults,
    activeTab,
    searchGeocodeResults,
    dawarichLocations.data,
  ]);

  const savedLocationMarkers = useMemo(
    () =>
      pinnedLists.flatMap((list) =>
        list.locations.map((location) => ({ list, location }))
      ),
    [pinnedLists]
  );

  const selectedSavedLocationEntry = useMemo(() => {
    if (!selectedSavedLocation) return null;
    const list = pinnedLists.find(
      (entry) => entry.id === selectedSavedLocation.listId
    );
    const location = list?.locations.find(
      (entry) => entry.id === selectedSavedLocation.locationId
    );
    return list && location ? { list, location } : null;
  }, [pinnedLists, selectedSavedLocation]);

  // Clicking a candidate marker selects that geocode result, mirroring what
  // picking the same entry in the search dropdown does.
  const handleCandidateSelect = useCallback(
    (candidate: MarkerData) => {
      if (candidate.type !== 'candidate') return;

      if (candidate.source === 'search') {
        // Search-tool candidates are tab-independent: selecting one pins it
        // and flies to it, mirroring picking it in the search dropdown.
        updateSearchInput({
          userInput: candidate.title ?? '',
          addressIndex: candidate.addressindex,
        });
        mapRef.current?.flyTo({
          center: [candidate.lng, candidate.lat],
        });
      } else if (activeTab === 'directions') {
        updateDirectionsInput({
          inputValue: candidate.title ?? '',
          index: candidate.index ?? 0,
          addressindex: candidate.addressindex ?? 0,
        });
        refetchDirections();
      } else if (activeTab === 'isochrones') {
        updateIsochroneInput({
          userInput: candidate.title ?? '',
          addressIndex: candidate.addressindex,
        });
        refetchIsochrones();
      }
      // The owning search is resolved — take its "search this area" button
      // down (it doesn't know about marker selection).
      if (lastSearchAreaQuery) clearSearchAreaQuery(lastSearchAreaQuery.id);
    },
    [
      activeTab,
      updateDirectionsInput,
      updateIsochroneInput,
      updateSearchInput,
      refetchDirections,
      refetchIsochrones,
      clearSearchAreaQuery,
      lastSearchAreaQuery,
    ]
  );

  //Stores the route content
  const lastZoomedCoordKeyRef = useRef<string | null>(null);

  useEffect(() => {
    //When a route is cleared resets the key to null
    if (!coordinates || coordinates.length === 0) {
      lastZoomedCoordKeyRef.current = null;
      return;
    }

    //If No Cordinates then return early
    if (!mapRef.current) return;

    //First Point
    const firstCoord = coordinates[0];
    if (!firstCoord || firstCoord[0] == null || firstCoord[1] == null) return;

    //Last Point
    const lastCoord = coordinates[coordinates.length - 1]!;

    const coordKey =
      coordinates.length +
      ':' +
      firstCoord[0] +
      ',' +
      firstCoord[1] +
      ':' +
      lastCoord[0] +
      ',' +
      lastCoord[1];
    //Compare with what was last zoomed
    if (coordKey === lastZoomedCoordKeyRef.current) return;
    //Store the new Key
    lastZoomedCoordKeyRef.current = coordKey;

    const routeBounds = coordinates.reduce<
      [[number, number], [number, number]]
    >(
      (acc, coord) => {
        if (!coord || coord[0] == null || coord[1] == null) return acc;
        return [
          [Math.min(acc[0][0], coord[1]), Math.min(acc[0][1], coord[0])],
          [Math.max(acc[1][0], coord[1]), Math.max(acc[1][1], coord[0])],
        ];
      },
      [
        [firstCoord[1], firstCoord[0]],
        [firstCoord[1], firstCoord[0]],
      ]
    );

    //Markers sit on the geocoded address, which can be off the routed
    //geometry - include the ones belonging to this tab so they stay in view
    const activeTabMarkerType =
      activeTab === 'isochrones' ? 'isocenter' : 'waypoint';
    const bounds = markers
      .filter((marker) => marker.type === activeTabMarkerType)
      .reduce<[[number, number], [number, number]]>(
        (acc, marker) => [
          [Math.min(acc[0][0], marker.lng), Math.min(acc[0][1], marker.lat)],
          [Math.max(acc[1][0], marker.lng), Math.max(acc[1][1], marker.lat)],
        ],
        routeBounds
      );

    //Read panel from the store directly
    //avoids re-running the effect when panels open or close
    const state = useCommonStore.getState();
    const dpOpen = state.directionsPanelOpen;
    const spOpen = state.settingsPanelOpen;

    const paddingTopLeft = [
      window.innerWidth < 550 ? 80 : dpOpen ? 450 : 80,
      80,
    ];
    const paddingBottomRight = [
      window.innerWidth < 550 ? 80 : spOpen ? 450 : 80,
      80,
    ];

    mapRef.current.fitBounds(bounds, {
      padding: {
        top: paddingTopLeft[1] as number,
        bottom: paddingBottomRight[1] as number,
        left: paddingTopLeft[0] as number,
        right: paddingBottomRight[0] as number,
      },
      maxZoom: coordinates.length === 1 ? 11 : 18,
    });
    //the coordKey guard above keeps this to one fit per route
    //panel change no longer rerun this
  }, [coordinates, markers, activeTab]);

  const handleMapTilesClick = useCallback(
    (event: maplibregl.MapLayerMouseEvent) => {
      if (!mapRef.current) return;

      const map = mapRef.current.getMap();

      const availableLayers = [
        VALHALLA_EDGES_LAYER_ID,
        VALHALLA_NODES_LAYER_ID,
        VALHALLA_SHORTCUTS_LAYER_ID,
        VALHALLA_ACCESS_RESTRICTIONS_PERMANENT_LAYER_ID,
        VALHALLA_ACCESS_RESTRICTIONS_TIMED_LAYER_ID,
      ].filter((layerId) => map.getLayer(layerId));

      if (availableLayers.length === 0) return;

      const features = map.queryRenderedFeatures(event.point, {
        layers: availableLayers,
      });

      const { lng, lat } = event.lngLat;

      if (features && features.length > 0) {
        setTilesPopup({ lng, lat, features });
      }
    },
    []
  );

  const handleMapClick = useCallback(
    (event: maplibregl.MapLayerMouseEvent) => {
      // Prevent click if we just handled a long press
      if (handledLongPressRef.current) {
        handledLongPressRef.current = false;
        return;
      }

      // Clicks on a candidate (unselected geocode result) or saved-location
      // marker handle their own selection; don't also drop the
      // info/elevation popup underneath them.
      const clickTarget = event.originalEvent?.target as HTMLElement | null;
      if (
        clickTarget?.closest?.('[data-candidate], [data-saved-location-marker]')
      ) {
        return;
      }

      if (showContextPopup) {
        setShowContextPopup(false);
        return;
      }

      if (showInfoPopup) {
        setShowInfoPopup(false);
        return;
      }

      if (selectedSavedLocation) {
        setSelectedSavedLocation(null);
        return;
      }

      // Check if TerraDraw is in an active drawing mode
      if (drawRef.current) {
        const terraDrawInstance = drawRef.current.getTerraDrawInstance();
        if (terraDrawInstance) {
          const mode = terraDrawInstance.getMode();
          if (
            mode === 'polygon' ||
            mode === 'select' ||
            mode === 'delete-selection'
          ) {
            return;
          }
        }
      }

      // Check if click is on a route line (hit-target layer is the wider,
      // transparent stand-in for routes-line — same source/properties).
      const routeFeature = event.features?.find(
        (f) =>
          f.layer?.id === 'routes-line' || f.layer?.id === 'routes-hit-target'
      );

      if (
        routeFeature &&
        typeof routeFeature.properties?.routeIndex === 'number'
      ) {
        setActiveRouteIndex(routeFeature.properties.routeIndex);
        return;
      }

      const { lngLat } = event;

      cancelPendingClick();

      // store the pending location in ref to avoid stale closure issues
      clickStateRef.current.pendingLngLat = lngLat;

      // delay showing popup to distinguish single click from double-click/double-tap
      clickStateRef.current.timer = setTimeout(() => {
        const pendingLngLat = clickStateRef.current.pendingLngLat;
        if (pendingLngLat) {
          if (activeTab === 'tiles') {
            handleMapTilesClick(event);
          } else {
            setPopupLngLat(pendingLngLat);
            setShowInfoPopup(true);
            getHeight(pendingLngLat.lng, pendingLngLat.lat);
            getPlace(
              pendingLngLat.lng,
              pendingLngLat.lat,
              mapRef.current?.getZoom() ?? 14
            );
          }
        }
        clickStateRef.current.timer = null;
        clickStateRef.current.pendingLngLat = null;
      }, CLICK_DELAY_MS);
    },
    [
      getHeight,
      getPlace,
      showInfoPopup,
      showContextPopup,
      selectedSavedLocation,
      cancelPendingClick,
      activeTab,
      handleMapTilesClick,
      setActiveRouteIndex,
    ]
  );

  // handle double-click to cancel the pending single-click popup
  const handleMapDblClick = useCallback(() => {
    cancelPendingClick();
  }, [cancelPendingClick]);

  // cleanup timeout on unmount
  useEffect(() => {
    return () => {
      cancelPendingClick();
    };
  }, [cancelPendingClick]);

  const handleMapContextMenu = useCallback(
    (event: { lngLat: { lng: number; lat: number } }) => {
      if (activeTab === 'tiles') return;

      const { lngLat } = event;
      setPopupLngLat(lngLat);
      setShowInfoPopup(false);
      setSelectedSavedLocation(null);
      setShowContextPopup(true);
    },
    [activeTab]
  );

  // Persist the position to localStorage and the `#map=` URL hash
  const handleMoveEnd = useCallback(() => {
    if (!mapRef.current) return;
    const { lng, lat } = mapRef.current.getCenter();
    const zoom = mapRef.current.getZoom();

    const last_center = JSON.stringify({
      center: [lat, lng],
      zoom_level: zoom,
    });
    localStorage.setItem(LAST_CENTER_KEY, last_center);

    navigate({
      search: true,
      hash: formatMapHash(zoom, lat, lng),
      hashScrollIntoView: false,
      replace: true,
    });
  }, [navigate]);

  const handleTouchStart = useCallback(
    (event: maplibregl.MapTouchEvent) => {
      if (activeTab === 'tiles') return;

      const now = Date.now();
      const touchCount = event.originalEvent.touches.length;

      // multi-finger touch (pinch-to-zoom, etc.) - cancel any pending click popup
      if (touchCount > 1) {
        cancelPendingClick();
        return;
      }

      touchStartTimeRef.current = now;
      touchLocationRef.current = { x: event.point.x, y: event.point.y };
      handledLongPressRef.current = false;

      // detect double-tap: if two single-finger taps occur within threshold, cancel pending click
      if (now - clickStateRef.current.lastTapTime < DOUBLE_TAP_THRESHOLD_MS) {
        cancelPendingClick();
      }
      clickStateRef.current.lastTapTime = now;
    },
    [cancelPendingClick, activeTab]
  );

  const handleTouchEnd = useCallback(
    (event: maplibregl.MapTouchEvent) => {
      if (activeTab === 'tiles') return;

      const longTouchTimeMS = 100;
      const acceptableMoveDistance = 20;

      if (touchStartTimeRef.current && touchLocationRef.current) {
        const touchTime = new Date().getTime() - touchStartTimeRef.current;
        const didNotMoveMap =
          Math.abs(event.point.x - touchLocationRef.current.x) <
            acceptableMoveDistance &&
          Math.abs(event.point.y - touchLocationRef.current.y) <
            acceptableMoveDistance;

        if (touchTime > longTouchTimeMS && didNotMoveMap) {
          if (drawRef.current) {
            const terraDrawInstance = drawRef.current.getTerraDrawInstance();
            if (terraDrawInstance) {
              const mode = terraDrawInstance.getMode();
              if (
                mode === 'polygon' ||
                mode === 'select' ||
                mode === 'delete-selection'
              ) {
                touchStartTimeRef.current = null;
                touchLocationRef.current = null;
                return;
              }
            }
          }

          handledLongPressRef.current = true;
          handleMapContextMenu({ lngLat: event.lngLat });
        }
      }

      touchStartTimeRef.current = null;
      touchLocationRef.current = null;
    },
    [handleMapContextMenu, activeTab]
  );

  // Handle route line hover
  const onRouteLineHover = useCallback(
    (event: maplibregl.MapLayerMouseEvent) => {
      if (!mapRef.current) return;

      const map = mapRef.current.getMap();
      map.getCanvas().style.cursor = 'pointer';

      const feature = event.features?.[0];
      if (feature && feature.properties?.summary) {
        // Parse the summary if it's a string
        const summary =
          typeof feature.properties.summary === 'string'
            ? JSON.parse(feature.properties.summary)
            : feature.properties.summary;

        setRouteHoverPopup({
          lng: event.lngLat.lng,
          lat: event.lngLat.lat,
          summary: summary as Summary,
        });
      }
    },
    []
  );

  const handleMouseMove = useCallback(
    (event: maplibregl.MapLayerMouseEvent) => {
      if (!mapRef.current || showInfoPopup) return; // Don't show if click popup is visible

      //re-rendering mid-drag would reset the marker position.
      if (isDraggingMarkerRef.current) return;

      const features = event.features;
      // Check if we're hovering over the routes-line / hit-target layer
      const topLayerId = features?.[0]?.layer?.id;
      const isOverRoute =
        topLayerId === 'routes-line' || topLayerId === 'routes-hit-target';

      const isOverTiles =
        features &&
        features.length > 0 &&
        (features[0]?.layer?.id === VALHALLA_EDGES_LAYER_ID ||
          features[0]?.layer?.id === VALHALLA_NODES_LAYER_ID ||
          features[0]?.layer?.id === VALHALLA_SHORTCUTS_LAYER_ID ||
          features[0]?.layer?.id ===
            VALHALLA_ACCESS_RESTRICTIONS_PERMANENT_LAYER_ID ||
          features[0]?.layer?.id ===
            VALHALLA_ACCESS_RESTRICTIONS_TIMED_LAYER_ID);

      if (isOverRoute) {
        onRouteLineHover(event);
      } else if (isOverTiles) {
        const map = mapRef.current.getMap();
        map.getCanvas().style.cursor = 'pointer';
      } else {
        // Clear popup and cursor when not over route
        if (routeHoverPopup) {
          setRouteHoverPopup(null);
        }
        const map = mapRef.current.getMap();
        if (map.getCanvas().style.cursor === 'pointer') {
          map.getCanvas().style.cursor = '';
        }
      }
    },
    [showInfoPopup, routeHoverPopup, onRouteLineHover]
  );

  const handleMouseLeave = useCallback(() => {
    if (!mapRef.current) return;
    const map = mapRef.current.getMap();
    map.getCanvas().style.cursor = '';
    setRouteHoverPopup(null);
  }, []);

  return (
    <>
      <Map
        ref={mapRef}
        {...viewState}
        onMove={(evt) => setViewState(evt.viewState)}
        onMoveEnd={handleMoveEnd}
        onLoad={() => setMapReady(true)}
        onClick={handleMapClick}
        onDblClick={handleMapDblClick}
        onContextMenu={handleMapContextMenu}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        interactiveLayerIds={
          activeTab === 'tiles'
            ? [
                VALHALLA_EDGES_LAYER_ID,
                VALHALLA_NODES_LAYER_ID,
                VALHALLA_SHORTCUTS_LAYER_ID,
                VALHALLA_ACCESS_RESTRICTIONS_PERMANENT_LAYER_ID,
                VALHALLA_ACCESS_RESTRICTIONS_TIMED_LAYER_ID,
              ]
            : ['routes-line', 'routes-hit-target']
        }
        mapStyle={resolvedMapStyle}
        style={{ width: '100%', height: '100vh' }}
        maxBounds={maxBounds}
        minZoom={2}
        maxZoom={23}
        data-testid="map"
        id="mainMap"
      >
        <NavigationControl />
        <DawarichLocate flyToLocations={flyToDawarichLocations} />
        <DrawControl onUpdate={updateExcludePolygons} controlRef={drawRef} />
        <MapStyleControl
          customStyleData={customStyleData}
          onStyleChange={handleStyleChange}
          onCustomStyleLoaded={handleCustomStyleLoaded}
        />
        <RouteLines />
        <HighlightSegment />
        <IsochronePolygons />
        <IsochroneLocations />
        <SearchThisArea />
        {/* Saved pins render before the live markers so waypoints, isochrone
            centers, search results, candidates, and Dawarich current-location
            dots all stack above them. */}
        {savedLocationMarkers.map(({ list, location }) => (
          <Marker
            anchor="center"
            key={`saved-${list.id}-${location.id}`}
            longitude={location.lng}
            latitude={location.lat}
          >
            <SavedLocationMarker
              emoji={list.icon}
              title={`${formatSavedLocationName(location)} · ${list.name}`}
              onClick={() => {
                setShowInfoPopup(false);
                setShowContextPopup(false);
                setSelectedSavedLocation({
                  listId: list.id,
                  locationId: location.id,
                });
              }}
            />
          </Marker>
        ))}
        {markers.map((marker) => (
          <Marker
            anchor={marker.type === 'dawarich' ? 'center' : 'bottom'}
            key={marker.id}
            longitude={marker.lng}
            latitude={marker.lat}
            draggable={
              marker.type !== 'candidate' &&
              marker.type !== 'search' &&
              marker.type !== 'dawarich'
            }
            onDragStart={() => {
              isDraggingMarkerRef.current = true;
              setRouteHoverPopup(null);
            }}
            onDragEnd={(e) => {
              isDraggingMarkerRef.current = false;
              if (marker.type === 'waypoint') {
                updateWaypointPosition({
                  latLng: { lat: e.lngLat.lat, lng: e.lngLat.lng },
                  index: marker.index ?? 0,
                });
              } else if (marker.type === 'isocenter') {
                updateIsoPosition(e.lngLat.lng, e.lngLat.lat);
              }
            }}
          >
            {marker.type === 'dawarich' ? (
              <MarkerDot
                color={marker.color!}
                title={marker.title}
                onClick={() => {
                  const location = dawarichLocations.data?.find(
                    (entry) => `dawarich-${entry.id}` === marker.id
                  );
                  if (location) flyToDawarichLocations([location]);
                }}
              />
            ) : (
              <MarkerIcon
                color={marker.color!}
                number={marker.number}
                variant={marker.type === 'candidate' ? 'candidate' : undefined}
                onClick={
                  marker.type === 'candidate'
                    ? () => handleCandidateSelect(marker)
                    : undefined
                }
              />
            )}
          </Marker>
        ))}

        <HeightgraphHoverMarker
          hoverDistance={heightgraphHoverDistance}
          heightgraphData={heightgraphData}
        />

        {showContextPopup && popupLngLat && (
          <Popup
            longitude={popupLngLat.lng}
            latitude={popupLngLat.lat}
            closeButton={false}
            closeOnClick={false}
            maxWidth="none"
          >
            <MapContextMenu
              activeTab={activeTab}
              onAddWaypoint={handleAddWaypoint}
              onAddIsoWaypoint={handleAddIsoWaypoint}
              popupLocation={popupLngLat}
            />
          </Popup>
        )}

        {showInfoPopup && popupLngLat && (
          <Popup
            longitude={popupLngLat.lng}
            latitude={popupLngLat.lat}
            closeButton={false}
            closeOnClick={false}
            maxWidth="none"
          >
            <MapInfoPopup
              popupLngLat={popupLngLat}
              elevation={elevation}
              isHeightLoading={isHeightLoading}
              place={place}
              isPlaceLoading={isPlaceLoading}
              onClose={() => {
                setShowInfoPopup(false);
              }}
            />
          </Popup>
        )}

        {selectedSavedLocationEntry && (
          <Popup
            longitude={selectedSavedLocationEntry.location.lng}
            latitude={selectedSavedLocationEntry.location.lat}
            closeButton={false}
            closeOnClick={false}
            maxWidth="none"
          >
            <SavedLocationPopup
              list={selectedSavedLocationEntry.list}
              location={selectedSavedLocationEntry.location}
              onClose={() => setSelectedSavedLocation(null)}
              onDelete={() => {
                deleteSavedLocation(
                  selectedSavedLocationEntry.list.id,
                  selectedSavedLocationEntry.location.id
                );
                setSelectedSavedLocation(null);
              }}
            />
          </Popup>
        )}

        {routeHoverPopup && (
          <RouteHoverPopup
            lng={routeHoverPopup.lng}
            lat={routeHoverPopup.lat}
            summary={routeHoverPopup.summary}
          />
        )}

        {tilesPopup && (
          <Popup
            longitude={tilesPopup.lng}
            latitude={tilesPopup.lat}
            closeButton={false}
            maxWidth="none"
            onClose={() => setTilesPopup(null)}
          >
            <TilesInfoPopup
              features={tilesPopup.features}
              onClose={() => setTilesPopup(null)}
            />
          </Popup>
        )}

        <BrandLogos />

        <div className="absolute bottom-10 right-4 z-10 flex flex-col gap-2">
          <HeightGraph
            data={heightgraphData}
            disabled={!directionsSuccessful}
            width={
              directionsPanelOpen
                ? window.innerWidth * 0.75
                : window.innerWidth * 0.9
            }
            height={200}
            onExpand={setIsHeightgraphExpanded}
            onHighlight={throttledSetHeightgraphHoverDistance}
          />
          <ToolButton
            title="Open on osm.org"
            icon={
              <img
                src={OSMIcon}
                width={28}
                height={28}
                alt="openstreetmap.org link"
                className="dark:invert"
              />
            }
            onClick={handleOpenOSM}
            data-testid="osm-button"
          />
        </div>
      </Map>

      <div
        className="absolute top-4 left-4 z-10 flex flex-col gap-2"
        aria-label="Panel shortcuts"
      >
        <MapSearch />
        <ToolButton
          title="Directions"
          icon={
            <img
              src={RoutingIcon}
              width={42}
              height={42}
              alt="Directions"
              className="dark:invert"
            />
          }
          onClick={() => handleNavigateToTab('directions')}
          data-testid="tab-directions-button"
        />
        <ToolButton
          title="Isochrones"
          icon={
            <img
              src={IsochronesIcon}
              width={42}
              height={42}
              alt="Isochrones"
              className="dark:invert"
            />
          }
          onClick={() => handleNavigateToTab('isochrones')}
          data-testid="tab-isochrones-button"
        />
        <ToolButton
          title="Tiles"
          icon={
            <img
              src={MvtIcon}
              width={42}
              height={42}
              alt="Tiles"
              className="dark:invert"
            />
          }
          onClick={() => handleNavigateToTab('tiles')}
          data-testid="tab-tiles-button"
        />
      </div>
    </>
  );
};
