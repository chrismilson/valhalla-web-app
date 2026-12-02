export interface ActiveWaypoint {
  title: string;
  description?: string;
  selected?: boolean;
  addresslnglat?: [number, number];
  sourcelnglat?: [number, number];
  displaylnglat: [number, number];
  key: number;
  addressindex: number;
}

export type ActiveWaypoints = ActiveWaypoint[];

export type Settings = Record<
  'costing' | 'directions',
  {
    [key in keyof PossibleSettings]: PossibleSettings[key];
  }
>;

export type BicycleType = 'Hybrid' | 'Road' | 'City' | 'Cross' | 'Mountain';
export type PedestrianType = 'Foot' | 'Wheelchair' | 'Blind';

export interface PossibleSettings {
  maneuver_penalty: number;
  use_ferry: number;
  use_living_streets: number;
  use_tracks: number;
  private_access_penalty: number;
  destination_only_penalty: number;
  elevator_penalty: number;
  service_penalty: number;
  service_factor: number;
  shortest: boolean;
  bicycle_type: BicycleType;
  type: PedestrianType;
  cycling_speed: number;
  use_roads: number;
  use_hills: number;
  avoid_bad_surfaces: number;
  walking_speed: number;
  walkway_factor: number;
  sidewalk_factor: number;
  alley_factor: number;
  driveway_factor: number;
  step_penalty: number;
  max_hiking_difficulty: number;
  exclude_polygons: GeoJSON.GeoJSON[];
  use_geocoding: boolean;
  use_lit: number;
  gate_penalty: number;
  gate_cost: number;
  transit_start_end_max_distance: number;
  transit_transfer_max_distance: number;
  mode_factor: number;
  use_bus: number;
  use_rail: number;
  use_transfers: number;
  denoise: number;
  generalize: number;
  alternates: number;
  use_hierarchy_limits?: boolean;
  hierarchy_limits_1_max_up_transitions?: number;
  hierarchy_limits_1_expand_within_distance?: number;
  hierarchy_limits_2_max_up_transitions?: number;
  hierarchy_limits_2_expand_within_distance?: number;
  [key: string]:
    | string
    | string[]
    | number
    | boolean
    | GeoJSON.GeoJSON[]
    | undefined;
}

export interface HierarchyLimits {
  max_up_transitions?: number;
  expand_within_distance?: number;
}

export interface ParsedDirectionsGeometry {
  trip: Trip;
  id: string;
  decodedGeometry: number[][];
  alternates?: ValhallaRouteResponse[];
}

export interface Trip {
  locations: Location[];
  legs: Leg[];
  summary: Summary;
  status_message: string;
  status: number;
  units: string;
  language: string;
  warnings?: ValhallaWarning[];
}

export interface Location {
  type: string;
  lat: number;
  lon: number;
  side_of_street: string;
  original_index: number;
}

export interface Leg {
  maneuvers: Maneuver[];
  summary: Summary;
  shape: string;
  elevation?: number[];
}

// A scheduled stop of a transit ride (valhalla's transit_info.transit_stops,
// fed from the baked GTFS). Times are ISO strings with the operator's local
// offset — e.g. "2026-12-01T14:21+11:00" — so a stop's wall-clock time is
// the substring at 11..16, never the absolute instant.
export interface TransitStop {
  type: string;
  onestop_id: string;
  name: string;
  arrival_date_time?: string;
  departure_date_time?: string;
  assumed_schedule?: boolean;
  lat: number;
  lon: number;
}

export interface TransitInfo {
  onestop_id?: string;
  short_name?: string;
  long_name?: string;
  headsign?: string;
  color?: number;
  text_color?: number;
  description?: string;
  operator_name?: string;
  operator_url?: string;
  /** The ride's stops in order: origin (with departure), intermediates,
   * destination (with arrival). */
  transit_stops: TransitStop[];
}

export interface Maneuver {
  type: number;
  instruction: string;
  verbal_succinct_transition_instruction?: string;
  verbal_pre_transition_instruction: string;
  verbal_post_transition_instruction?: string;
  street_names?: string[];
  bearing_after?: number;
  time: number;
  length: number;
  cost: number;
  begin_shape_index: number;
  end_shape_index: number;
  verbal_multi_cue?: boolean;
  travel_mode: string;
  travel_type?: string;
  verbal_transition_alert_instruction?: string;
  bearing_before?: number;
  roundabout_exit_count?: number;
  begin_street_names?: string[];
  rough?: boolean;
  toll?: boolean;
  ferry?: boolean;
  depart_instruction?: string;
  arrive_instruction?: string;
  transit_info?: TransitInfo;
}

export interface Summary {
  has_time_restrictions: boolean;
  has_toll: boolean;
  has_highway: boolean;
  has_ferry: boolean;
  min_lat: number;
  min_lon: number;
  max_lat: number;
  max_lon: number;
  time: number;
  length: number;
  cost: number;
}

export interface IsochronesRequestParams {
  profile: string;
  center: Center;
  settings: Settings;
  dateTime?: { type: number; value: string };
  denoise: number;
  generalize: number;
  maxRange: number;
  interval: number;
}

export interface Center {
  title: string;
  description: string;
  selected: boolean;
  addresslnglat: number[];
  sourcelnglat: number[];
  displaylnglat: number[];
  key: number;
  addressindex: number;
}

// Nominatim-shaped result produced by the photon adapter
// (src/utils/photon.ts); parseGeocodeResponse consumes these fields. The
// 'error' field is only present on the "no result" sentinel, mirroring
// Nominatim's miss response.
export interface GeocodeResult {
  display_name: string;
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  error?: string;
}

export interface ValhallaWarning {
  code: number;
  text: string;
}

export interface ValhallaRouteResponse {
  // Valhalla echoes the request's id back; transit route variants send
  // per-variant ids, so this is not the single literal it once was.
  id: string;
  trip: Trip;
  alternates?: ValhallaRouteResponse[];
}

export interface ValhallaIsochroneResponse extends GeoJSON.FeatureCollection {
  id: string;
  warnings?: ValhallaWarning[];
}

export interface FetchGeocodeObject {
  inputValue: string;
  lngLat?: [number, number];
  index?: number;
}

export type PossibleTabValues = 'directions' | 'isochrones';

export interface OptimizedLocation {
  type: string;
  lat: number;
  lon: number;
  original_index: number;
}

export interface ValhallaOptimizedRouteResponse {
  trip: Trip;
  id?: string;
}
