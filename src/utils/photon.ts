import type { GeocodeResult } from '@/components/types';

// Photon geocoder (https://photon.komoot.io), served at /photon on the same
// origin by the maps composition. Replaces the previous Nominatim backend:
// same role (forward + reverse geocoding for waypoint entry), different API —
// GeoJSON FeatureCollections instead of Nominatim's flat JSON objects. The
// functions below return nominatim-shaped results so parseGeocodeResponse and
// its call sites are unchanged.
const PHOTON_URL = import.meta.env.VITE_PHOTON_URL || '/photon';

interface PhotonProperties {
  name?: string;
  housenumber?: string;
  street?: string;
  osm_key?: string;
  city?: string;
  town?: string;
  village?: string;
  district?: string;
  county?: string;
  state?: string;
  country?: string;
  postcode?: string;
  osm_type?: string;
  osm_id?: number;
}

interface PhotonFeature {
  geometry: {
    coordinates: [number, number]; // [lon, lat]
  };
  properties: PhotonProperties;
}

interface PhotonResponse {
  features: PhotonFeature[];
}

// The 'error' field mirrors Nominatim's miss response; parseGeocodeResponse
// treats it as "no result" and falls back to the raw coordinates. Only
// reverse_geocode emits this — forward searches that find nothing return an
// empty list (see the comment there).
const noResult = (): GeocodeResult => ({
  error: 'unable to geocode',
  osm_type: '',
  osm_id: 0,
  lat: '0',
  lon: '0',
  display_name: '',
});

const osmType = (letter?: string): string => {
  switch (letter) {
    case 'N':
      return 'node';
    case 'W':
      return 'way';
    case 'R':
      return 'relation';
    default:
      return '';
  }
};

const displayName = (p: PhotonProperties): string => {
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const parts = [
    p.name || street,
    p.city || p.town || p.village,
    p.state,
    p.country,
  ].filter(Boolean) as string[];
  return parts.join(', ');
};

const toGeocodeResult = (feature: PhotonFeature): GeocodeResult => {
  const [lon, lat] = feature.geometry.coordinates;
  return {
    display_name: displayName(feature.properties),
    osm_type: osmType(feature.properties.osm_type),
    osm_id: feature.properties.osm_id ?? 0,
    lat: String(lat),
    lon: String(lon),
  };
};

export const forward_geocode = async (
  userInput: string,
  bias?: { lat: number; lon: number; zoom?: number }
) => {
  const params = new URLSearchParams({
    q: userInput,
    limit: '5',
    lang: 'en',
  });
  if (bias) {
    params.set('lat', bias.lat.toString());
    params.set('lon', bias.lon.toString());
    if (bias.zoom !== undefined) {
      // photon's zoom param is parsed as an integer server-side — a
      // fractional map zoom (maplibre keeps the fractional part) is
      // rejected with a 400 TYPE_CONVERSION_FAILED, so round it.
      params.set('zoom', Math.round(bias.zoom).toString());
    }
  }
  const response = await fetch(`${PHOTON_URL}/api?${params}`);

  if (!response.ok) {
    throw new Error(`Could not fetch resource`);
  }

  const data: PhotonResponse = await response.json();
  const results = data.features.map(toGeocodeResult);
  // Empty results stay empty: the noResult() sentinel is only for
  // reverse_geocode, where parseGeocodeResponse needs it to fall back to
  // the raw coordinates (and always has a lngLat to attach). Emitting it
  // for text searches would push a selected:true entry with no
  // displaylnglat into the stores, which crashes the dropdown and the
  // map's marker derivation.
  return { data: results };
};

export const reverse_geocode = async (lon: number, lat: number) => {
  const params = new URLSearchParams({
    lon: lon.toString(),
    lat: lat.toString(),
  });
  const response = await fetch(`${PHOTON_URL}/reverse?${params}`);

  if (!response.ok) {
    throw new Error(`Could not fetch resource`);
  }

  const data: PhotonResponse = await response.json();
  const results = data.features.map(toGeocodeResult);
  return { data: results.length > 0 ? results : [noResult()] };
};

// ---- reverse-geocoded place label (map click popup) ----

export interface PlaceLabel {
  /** Primary label, e.g. "Sydney Parliament House Post Office" */
  name: string;
  /** Locating context, e.g. "Macquarie Street, Sydney, NSW, Australia" */
  context: string;
}

const POI_OSM_KEYS = new Set([
  'amenity',
  'shop',
  'tourism',
  'leisure',
  'craft',
  'office',
  'healthcare',
]);

type FeatureKind = 'poi' | 'street' | 'place' | 'other';

const featureKind = (feature: PhotonFeature): FeatureKind => {
  const key = feature.properties.osm_key;
  if (key && POI_OSM_KEYS.has(key)) return 'poi';
  if (key === 'highway') return 'street';
  if (key === 'place') return 'place';
  return 'other';
};

const featureName = (feature: PhotonFeature): string => {
  const properties = feature.properties;
  return (
    properties.name ||
    [properties.housenumber, properties.street].filter(Boolean).join(' ')
  );
};

// Reverse geocode a clicked point into a human-readable place label.
// Photon sorts /reverse results nearest-first regardless of zoom, so the
// zoom-dependent choice (POI up close, street/suburb further out) is made
// here from the full result list. Returns null when nothing usable was
// found inside the search radius.
export const reverse_geocode_place = async (
  lon: number,
  lat: number,
  zoom: number
): Promise<PlaceLabel | null> => {
  // Search radius tracks the map zoom: ~50 m at z17 and up, doubling per
  // zoom level out, capped at 10 km so sparse clicks can still find
  // something.
  const radius = Math.min(10, Math.max(0.05, 0.05 * 2 ** (17 - zoom)));
  const params = new URLSearchParams({
    lon: lon.toString(),
    lat: lat.toString(),
    radius: radius.toString(),
    limit: '15',
    lang: 'en',
  });
  const response = await fetch(`${PHOTON_URL}/reverse?${params}`);

  if (!response.ok) {
    throw new Error(`Could not fetch resource`);
  }

  const data: PhotonResponse = await response.json();
  // Unnamed features (address points without names, unnamed paths) are not
  // useful as labels.
  const namedFeatures = data.features.filter(
    (feature) => featureName(feature).length > 0
  );
  if (namedFeatures.length === 0) return null;

  const firstOfKind = (kind: FeatureKind) =>
    namedFeatures.find((feature) => featureKind(feature) === kind);

  // Zoomed in, the nearest feature is what the user pointed at. Further
  // out, a shop a few hundred metres away reads worse than the street or
  // suburb it sits on.
  const feature =
    zoom >= 16
      ? namedFeatures[0]
      : zoom >= 14
        ? (firstOfKind('street') ?? firstOfKind('place') ?? namedFeatures[0])
        : (firstOfKind('place') ?? firstOfKind('street') ?? namedFeatures[0]);

  if (!feature) return null;

  const properties = feature.properties;
  const context = [
    properties.street,
    properties.city || properties.town || properties.village,
    properties.state,
    properties.country,
  ]
    .filter(Boolean)
    .join(', ');

  return { name: featureName(feature), context };
};

export const parseGeocodeResponse = (
  results: GeocodeResult | GeocodeResult[],
  lngLat?: [number, number]
) => {
  if (!Array.isArray(results)) {
    results = [results];
  }

  const processedResults = [];
  for (const [index, result] of results.entries()) {
    if (
      'error' in result &&
      // @ts-expect-error we know error exists in this case
      result.error.toLowerCase() === 'unable to geocode'
    ) {
      processedResults.push({
        title: lngLat?.toString() || '',
        description: '',
        selected: true,
        addresslnglat: '',
        sourcelnglat: lngLat,
        displaylnglat: lngLat,
        key: index,
        addressindex: index,
      });
    } else {
      processedResults.push({
        title:
          result.display_name.length > 0
            ? result.display_name
            : lngLat?.toString() || '',
        description: `https://www.openstreetmap.org/${result.osm_type}/${result.osm_id}`,
        selected: false,
        addresslnglat: [parseFloat(result.lon), parseFloat(result.lat)],
        sourcelnglat:
          lngLat === undefined
            ? [parseFloat(result.lon), parseFloat(result.lat)]
            : lngLat,
        displaylnglat:
          lngLat !== undefined
            ? lngLat
            : [parseFloat(result.lon), parseFloat(result.lat)],
        key: index,
        addressindex: index,
      });
    }
  }
  return processedResults;
};
