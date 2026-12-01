import type { BicycleType, PedestrianType } from '@/components/types';

interface NumericSetting {
  name: string;
  param: string;
  description: string;
  unit: string;
  settings: { min: number; max: number; step: number };
}

interface BooleanSetting {
  name: string;
  param: string;
  description: string;
}

interface EnumSetting {
  name: string;
  param: string;
  description: string;
  enums: Array<{ key: string; text: string; value: string }>;
}

interface ListSetting {
  name: string;
  param: string;
  description: string;
  options: Array<string>;
}

interface SettingsGroup {
  numeric: NumericSetting[];
  boolean: BooleanSetting[];
  enum: EnumSetting[];
  list: ListSetting[];
}

export type SettingsProfile = 'pedestrian' | 'bicycle' | 'transit';

const createSettings = (
  numeric: NumericSetting[],
  boolean: BooleanSetting[] = [],
  enumSettings: EnumSetting[] = [],
  listSettings: ListSetting[] = []
): SettingsGroup => ({
  numeric: [...numeric],
  boolean: [...boolean],
  enum: enumSettings,
  list: listSettings,
});

const maneuverPenalty = {
  name: 'Maneuver Penalty',
  param: 'maneuver_penalty',
  description:
    'A penalty applied when transitioning between roads that do not have consistent naming, in order to create simpler routes with fewer maneuvers or guidance instructions. The default maneuver penalty is five seconds.',
  unit: 'sec',
  settings: {
    min: 0,
    max: 43200,
    step: 1,
  },
};

const gateCost = {
  name: 'Gate Cost',
  param: 'gate_cost',
  description:
    'A cost applied when a gate with undefined or private access is encountered. This cost is added to the estimated time / elapsed time. The default gate cost is 30 seconds.',
  unit: 'sec',
  settings: {
    min: 0,
    max: 43200,
    step: 10,
  },
};

const gatePenalty = {
  name: 'Gate Penalty',
  param: 'gate_penalty',
  description:
    'A penalty applied when a gate with no access information is on the road. The default gate penalty is 300 seconds.',
  unit: 'sec',
  settings: {
    min: 0,
    max: 43200,
    step: 30,
  },
};

const destinationOnlyPenalty = {
  name: 'Destination-only Penalty',
  param: 'destination_only_penalty',
  description:
    'A penalty applied for entering a road which is only allowed to be entered if necessary to reach the destination.',
  unit: 'sec',
  settings: {
    min: 0,
    max: 43200,
    step: 30,
  },
};

const elevatorPenalty = {
  name: 'Elevator Penalty',
  param: 'elevator_penalty',
  description:
    'A penalty in seconds added to each transition via an elevator node or onto an elevator edge. Higher values apply larger cost penalties to avoid elevators.',
  unit: 'sec',
  settings: {
    min: 0,
    max: 43200,
    step: 30,
  },
};

const useFerry = {
  name: 'Use Ferries',
  param: 'use_ferry',
  description:
    'This value indicates the willingness to take ferries. This is a range of values between 0 and 1. Values near 0 attempt to avoid ferries and values near 1 will favor ferries. The default value is 0.5. Note that sometimes ferries are required to complete a route so values of 0 are not guaranteed to avoid ferries entirely.',
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const useLit = {
  name: 'Use Lit Streets',
  param: 'use_lit',
  description:
    'A range of values from 0 to 1, where 0 indicates indifference towards lit streets, and 1 indicates that unlit streets should be avoided. Note that even with values near 1, there is no guarantee the returned route will include lit segments. The default value is 0.',
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const useLivingStreets = {
  name: 'Use Living Streets',
  param: 'use_living_streets',
  description:
    'This value indicates the willingness to take living streets. This is a range of values between 0 and 1. Values near 0 attempt to avoid living streets and values near 1 will favor living streets. Note that sometimes living streets are required to complete a route so values of 0 are not guaranteed to avoid living streets entirely.',
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const useTracks = {
  name: 'Use Tracks',
  param: 'use_tracks',
  description:
    'This value indicates the willingness to take track roads. This is a range of values between 0 and 1. Values near 0 attempt to avoid tracks and values near 1 will favor tracks a little bit. Note that sometimes tracks are required to complete a route so values of 0 are not guaranteed to avoid tracks entirely.',
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const privateAccessPenalty = {
  name: 'Private Access Penalty',
  param: 'private_access_penalty',
  description:
    'A penalty applied when a gate or bollard with access=private is encountered. The default private access penalty is 450 seconds.',
  unit: 'sec',
  settings: {
    min: 0,
    max: 43200,
    step: 100,
  },
};

const shortest = {
  name: 'Shortest',
  description:
    'Changes the metric to quasi-shortest, i.e. purely distance-based costing. Note, this will disable all other costings & penalties. Also note, shortest will not disable hierarchy pruning, leading to potentially sub-optimal routes for some costing models. The default is false.',
  param: 'shortest',
};

const useGeocoding = {
  name: 'Geocoding',
  description:
    'Decides whether you want to use geocoding or work with plain coordinates.',
  param: 'use_geocoding',
};

const alternates = {
  name: 'Alternative Routes',
  description:
    'How many alternative routes to request alongside the main route.',
  param: 'alternates',
  unit: 'routes',
  settings: {
    min: 0,
    max: 5,
    step: 1,
  },
};

export const sendHierarchyLimits = {
  name: 'Send Hierarchy Limits',
  description:
    'Sends the limits below with each request. Unless configured otherwise, a Valhalla server will ignore them and issue a warning. Values above the configured maximums are clamped. Pedestrian and bicycle routes ignore them.',
  param: 'use_hierarchy_limits',
};

export const hierarchyLevelSettings: {
  title: string;
  options: NumericSetting[];
}[] = [
  {
    title: 'Arterial (level 1)',
    options: [
      {
        name: 'Max Up Transitions',
        description:
          'The maximum number of transitions from the arterial level (1) up to the highway level before the search stops expanding the arterial level.',
        param: 'hierarchy_limits_1_max_up_transitions',
        unit: '',
        settings: { min: 0, max: 2000, step: 10 },
      },
      {
        name: 'Expand Within Distance',
        description:
          'The distance from the origin or destination within which the arterial level (1) is always expanded, regardless of its up transitions.',
        param: 'hierarchy_limits_1_expand_within_distance',
        unit: 'm',
        settings: { min: 0, max: 200000, step: 1000 },
      },
    ],
  },
  {
    title: 'Local (level 2)',
    options: [
      {
        name: 'Max Up Transitions',
        description:
          'The maximum number of transitions from the local level (2) up to the arterial level before the search stops expanding the local level.',
        param: 'hierarchy_limits_2_max_up_transitions',
        unit: '',
        settings: { min: 0, max: 1000, step: 10 },
      },
      {
        name: 'Expand Within Distance',
        description:
          'The distance from the origin or destination within which the local level (2) is always expanded, regardless of its up transitions.',
        param: 'hierarchy_limits_2_expand_within_distance',
        unit: 'm',
        settings: { min: 0, max: 50000, step: 500 },
      },
    ],
  },
];

const bicycleType = {
  name: 'Bicycle Type',
  description: `The type of bicycle. The default type is Hybrid.
  Road: a road-style bicycle with narrow tires that is generally lightweight and designed for speed on paved surfaces.
  Hybrid or City: a bicycle made mostly for city riding or casual riding on roads and paths with good surfaces.
  Cross: a cyclo-cross bicycle, which is similar to a road bicycle but with wider tires suitable to rougher surfaces.
  Mountain: a mountain bicycle suitable for most surfaces but generally heavier and slower on paved surfaces.`,
  param: 'bicycle_type',
  enums: [
    {
      key: 'Hybrid',
      text: 'Hybrid',
      value: 'Hybrid',
    },
    {
      key: 'Road',
      text: 'Road',
      value: 'Road',
    },
    {
      key: 'City',
      text: 'City',
      value: 'City',
    },
    {
      key: 'Cross',
      text: 'Cross',
      value: 'Cross',
    },
    {
      key: 'Mountain',
      text: 'Mountain',
      value: 'Mountain',
    },
  ],
};

const pedestrianType = {
  name: 'Pedestrian Type',
  description: `One of "foot", "wheelchair", "blind". If set to blind, enables additional route instructions, especially useful for blind users: Announcing crossed streets, the stairs, bridges, tunnels, gates and bollards, which need to be passed on route; information about traffic signals on crosswalks; route numbers not announced for named routes. If set to wheelchair, changes the defaults for max_distance, walking_speed, and step_penalty to be better aligned to the needs of wheelchair users.`,
  param: 'type',
  enums: [
    {
      key: 'Foot',
      text: 'Foot',
      value: 'Foot',
    },
    {
      key: 'Wheelchair',
      text: 'Wheelchair',
      value: 'Wheelchair',
    },
    {
      key: 'Blind',
      text: 'Blind',
      value: 'Blind',
    },
  ],
};

const cyclingSpeed = {
  name: 'Cycling Speed',
  param: 'cycling_speed',
  description:
    'Cycling speed is the average travel speed along smooth, flat roads. This is meant to be the speed a rider can comfortably maintain over the desired distance of the route. It can be modified (in the costing method) by surface type in conjunction with bicycle type and (coming soon) by hilliness of the road section. When no speed is specifically provided, the default speed is determined by the bicycle type and are as follows: Road = 25 KPH (15.5 MPH), Cross = 20 KPH (13 MPH), Hybrid/City = 18 KPH (11.5 MPH), and Mountain = 16 KPH (10 MPH).',
  unit: 'kph',
  settings: {
    min: 5,
    max: 60,
    step: 1,
  },
};

const useRoads = {
  name: 'Use Roads',
  param: 'use_roads',
  description:
    "A cyclist's propensity to use roads alongside other vehicles. This is a range of values from 0 to 1, where 0 attempts to avoid roads and stay on cycleways and paths, and 1 indicates the rider is more comfortable riding on roads. Based on the use_roads factor, roads with certain classifications and higher speeds are penalized in an attempt to avoid them when finding the best path. The default value is 0.5.",
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const useHills = {
  name: 'Use Hills',
  param: 'use_hills',
  description:
    "A cyclist's desire to tackle hills in their routes. This is a range of values from 0 to 1, where 0 attempts to avoid hills and steep grades even if it means a longer (time and distance) path, while 1 indicates the rider does not fear hills and steeper grades. Based on the use_hills factor, penalties are applied to roads based on elevation change and grade. These penalties help the path avoid hilly roads in favor of flatter roads or less steep grades where available. Note that it is not always possible to find alternate paths to avoid hills (for example when route locations are in mountainous areas). The default value is 0.5.",
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const avoidBadSurfaces = {
  name: 'Avoid Bad Surface',
  param: 'avoid_bad_surfaces',
  description:
    'This value is meant to represent how much a cyclist wants to avoid roads with poor surfaces relative to the bicycle type being used. This is a range of values between 0 and 1. When the value is 0, there is no penalization of roads with different surface types; only bicycle speed on each surface is taken into account. As the value approaches 1, roads with poor surfaces for the bike are penalized heavier so that they are only taken if they significantly improve travel time. When the value is equal to 1, all bad surfaces are completely disallowed from routing, including start and end points. The default value is 0.25.',
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const walkingSpeed = {
  name: 'Walking Speed',
  param: 'walking_speed',
  description:
    'Walking speed in kilometers per hour. Must be between 0.5 and 25 km/hr. Defaults to 5.1 km/hr (3.1 miles/hour).',
  unit: 'kmh',
  settings: {
    min: 0.5,
    max: 25,
    step: 0.1,
  },
};

const walkwayFactor = {
  name: 'Walkway Factor',
  param: 'walkway_factor',
  description:
    'A factor that modifies the cost when encountering roads classified as footway (no motorized vehicles allowed), which may be designated footpaths or designated sidewalks along residential roads. Pedestrian routes generally attempt to favor using these walkways and sidewalks. The default walkway_factor is 1.0.',
  unit: 'factor',
  settings: {
    min: 0.1,
    max: 100000,
    step: 0.1,
  },
};

const sidewalkFactor = {
  name: 'Sidewalk Factor',
  param: 'sidewalk_factor',
  description:
    'A factor that modifies the cost when encountering roads with dedicated sidewalks. Pedestrian routes generally attempt to favor using sidewalks. The default sidewalk_factor is 1.0.',
  unit: 'factor',
  settings: {
    min: 0.1,
    max: 100000,
    step: 0.1,
  },
};

const alleyFactor = {
  name: 'Alley Factor',
  param: 'alley_factor',
  description:
    ' A factor that modifies (multiplies) the cost when alleys are encountered. Pedestrian routes generally want to avoid alleys or narrow service roads between buildings. The default alley_factor is 2.0.',
  unit: 'factor',
  settings: {
    min: 0.1,
    max: 100000,
    step: 0.1,
  },
};

const drivewayFactor = {
  name: 'Driveway Factor',
  param: 'driveway_factor',
  description:
    'A factor that modifies (multiplies) the cost when encountering a driveway, which is often a private, service road. Pedestrian routes generally want to avoid driveways (private). The default driveway factor is 5.0.',
  unit: 'factor',
  settings: {
    min: 0.1,
    max: 100000,
    step: 0.1,
  },
};

const stepPenalty = {
  name: 'Step Penalty',
  param: 'step_penalty',
  description:
    'A penalty in seconds added to each transition onto a path with steps or stairs. Higher values apply larger cost penalties to avoid paths that contain flights of steps.',
  unit: 'penalty',
  settings: {
    min: 0,
    max: 43200,
    step: 5,
  },
};

const maxHikingDifficulty = {
  name: 'Maximum Hiking Difficulty',
  param: 'max_hiking_difficulty',
  description:
    'This value indicates the maximum difficulty of hiking trails that is allowed. Values between 0 and 6 are allowed. The values correspond to sac_scale values within OpenStreetMap, see reference here. The default value is 1 which means that well cleared trails that are mostly flat or slightly sloped are allowed. Higher difficulty trails can be allowed by specifying a higher value for max_hiking_difficulty.',
  unit: 'difficulty',
  settings: {
    min: 0,
    max: 6,
    step: 1,
  },
};

const servicePenalty = {
  name: 'Service Penalty',
  param: 'service_penalty',
  description:
    'A penalty applied for transition to generic service road. The default penalty is 0 trucks and 15 for cars, buses, motor scooters and motorcycles.',
  unit: 'penalty',
  settings: {
    min: 0,
    max: 43200,
    step: 5,
  },
};

const serviceFactor = {
  name: 'Service Factor',
  param: 'service_factor',
  description:
    'A factor that modifies (multiplies) the cost when generic service roads are encountered. The default service_factor is 1.',
  unit: 'factor',
  settings: {
    min: 0.1,
    max: 100000,
    step: 0.1,
  },
};

// ---- multimodal (public transport) options ----
// Sent under costing_options.transit in multimodal requests. Valhalla has
// no hard exclusion: 0 penalizes the mode heavily but may still use it
// when nothing else connects. Trains, metro and light rail all fold into
// use_rail (they are the same costing class); ferries have no knob and
// are always on the table.
const useBus = {
  name: 'Use Bus',
  param: 'use_bus',
  description:
    'A range of values from 0 (heavily penalize buses) to 1 (strongly prefer buses). 0.5 is neutral. Valhalla cannot exclude a mode outright — a value of 0 only makes buses a last resort.',
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const useRail = {
  name: 'Use Rail',
  param: 'use_rail',
  description:
    'A range of values from 0 (heavily penalize rail) to 1 (strongly prefer rail). 0.5 is neutral. Covers trains, metro and light rail — valhalla costs them as one class, so this is an all-or-nothing preference for the rail family.',
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const useTransfers = {
  name: 'Use Transfers',
  param: 'use_transfers',
  description:
    'A range of values from 0 (heavily penalize transfers) to 1 (comfortable with transfers). 0.5 is neutral. Higher values make itineraries with more interchange legs attractive, lower values favor single-vehicle trips.',
  unit: 'willingness',
  settings: {
    min: 0,
    max: 1,
    step: 0.1,
  },
};

const modeFactor = {
  name: 'Walk Reluctance',
  param: 'mode_factor',
  description:
    'A factor the cost of pedestrian edges is multiplied with on public transport requests. The default of 1.5 discourages walking; higher values make transit even more dominant, lower values allow longer walk legs (e.g. walking instead of a short light-rail hop).',
  unit: 'factor',
  settings: {
    min: 0.5,
    max: 10,
    step: 0.5,
  },
};

const transitStartEndMaxDistance = {
  name: 'Transit Start/End Max Distance',
  param: 'transit_start_end_max_distance',
  description:
    'Maximum walking distance at the beginning or end of a transit route',
  unit: 'meters',
  settings: {
    min: 0,
    max: 10000,
    step: 100,
  },
};

const transitTransferMaxDistance = {
  name: 'Transit Transfer Max Distance',
  param: 'transit_transfer_max_distance',
  description:
    'A pedestrian option that can be added to the request to extend the defaults (800 meters or 0.5 miles). This is the maximum walking distance between transfers.',
  unit: 'meters',
  settings: {
    min: 0,
    max: 8000,
    step: 1,
  },
};

// Valhalla supported language options for turn-by-turn navigation instructions
// Reference: https://valhalla.github.io/valhalla/api/turn-by-turn/api-reference/#supported-language-tags
export const languageOptions = [
  { key: 'bg-BG', text: 'Bulgarian (Bulgaria)', value: 'bg-BG' },
  { key: 'ca-ES', text: 'Catalan (Spain)', value: 'ca-ES' },
  { key: 'cs-CZ', text: 'Czech (Czech Republic)', value: 'cs-CZ' },
  { key: 'da-DK', text: 'Danish (Denmark)', value: 'da-DK' },
  { key: 'de-DE', text: 'German (Germany)', value: 'de-DE' },
  { key: 'el-GR', text: 'Greek (Greece)', value: 'el-GR' },
  { key: 'en-GB', text: 'English (United Kingdom)', value: 'en-GB' },
  { key: 'en-US', text: 'English (United States)', value: 'en-US' },
  { key: 'en-US-x-pirate', text: 'English (Pirate)', value: 'en-US-x-pirate' },
  { key: 'es-ES', text: 'Spanish (Spain)', value: 'es-ES' },
  { key: 'et-EE', text: 'Estonian (Estonia)', value: 'et-EE' },
  { key: 'fi-FI', text: 'Finnish (Finland)', value: 'fi-FI' },
  { key: 'fr-FR', text: 'French (France)', value: 'fr-FR' },
  { key: 'hi-IN', text: 'Hindi (India)', value: 'hi-IN' },
  { key: 'hu-HU', text: 'Hungarian (Hungary)', value: 'hu-HU' },
  { key: 'it-IT', text: 'Italian (Italy)', value: 'it-IT' },
  { key: 'ja-JP', text: 'Japanese (Japan)', value: 'ja-JP' },
  { key: 'nb-NO', text: 'Bokmal (Norway)', value: 'nb-NO' },
  { key: 'nl-NL', text: 'Dutch (Netherlands)', value: 'nl-NL' },
  { key: 'pl-PL', text: 'Polish (Poland)', value: 'pl-PL' },
  { key: 'pt-BR', text: 'Portuguese (Brazil)', value: 'pt-BR' },
  { key: 'pt-PT', text: 'Portuguese (Portugal)', value: 'pt-PT' },
  { key: 'ro-RO', text: 'Romanian (Romania)', value: 'ro-RO' },
  { key: 'ru-RU', text: 'Russian (Russia)', value: 'ru-RU' },
  { key: 'sk-SK', text: 'Slovak (Slovakia)', value: 'sk-SK' },
  { key: 'sl-SI', text: 'Slovenian (Slovenia)', value: 'sl-SI' },
  { key: 'sv-SE', text: 'Swedish (Sweden)', value: 'sv-SE' },
  { key: 'tr-TR', text: 'Turkish (Türkiye)', value: 'tr-TR' },
  { key: 'uk-UA', text: 'Ukrainian (Ukraine)', value: 'uk-UA' },
] as const;

export type DirectionsLanguage = (typeof languageOptions)[number]['value'];

export const DEFAULT_DIRECTIONS_LANGUAGE: DirectionsLanguage = 'en-US';
export const DIRECTIONS_LANGUAGE_STORAGE_KEY = 'directions_language';

// Cross-profile user preferences that are URL-permalinked (by QuickSettings),
// so resetSettings preserves them. All are sliders in the advanced panel;
// use_ferry / use_bus / use_rail additionally have left-sidebar icons that
// are just presets (0 / 0.5 / 1) writing the slider value — requests always
// send the slider value.
export const QUICK_SETTING_PARAMS = [
  'use_ferry',
  'use_bus',
  'use_rail',
  'alternates',
] as const;

// Params of the transit profile that belong to valhalla's transit costing
// (costing_options.transit); everything else in that profile goes to the
// pedestrian sub-costing (costing_options.pedestrian). See
// filter-profile-settings.ts.
export const MULTIMODAL_TRANSIT_PARAMS = new Set<string>([
  'use_bus',
  'use_rail',
  'use_transfers',
]);

export const settingsInit = {
  maneuver_penalty: 5,
  gate_cost: 30,
  gate_penalty: 300,
  use_ferry: 0.5,
  use_living_streets: 0.5,
  use_tracks: 0,
  private_access_penalty: 450,
  destination_only_penalty: 300,
  elevator_penalty: 120,
  service_penalty: 15,
  service_factor: 1,
  shortest: false,
  bicycle_type: 'Hybrid' as BicycleType,
  type: 'Foot' as PedestrianType,
  cycling_speed: 20,
  use_roads: 0.5,
  use_hills: 0.5,
  avoid_bad_surfaces: 0.25,
  walking_speed: 5.1,
  walkway_factor: 1,
  sidewalk_factor: 1,
  alley_factor: 2,
  driveway_factor: 5,
  step_penalty: 0,
  max_hiking_difficulty: 1,
  exclude_polygons: [],
  use_geocoding: true,
  use_lit: 0,
  transit_start_end_max_distance: 2145,
  transit_transfer_max_distance: 800,
  mode_factor: 1.5,
  use_bus: 0.5,
  use_rail: 0.5,
  use_transfers: 0.5,
  denoise: 0.1,
  generalize: 0,
  alternates: 2,
  use_hierarchy_limits: false,
  hierarchy_limits_1_max_up_transitions: 400,
  hierarchy_limits_1_expand_within_distance: 20000,
  hierarchy_limits_2_max_up_transitions: 100,
  hierarchy_limits_2_expand_within_distance: 5000,
};

const gateSettings = [maneuverPenalty, gateCost, gatePenalty] as const;
const serviceSettings = [servicePenalty, serviceFactor] as const;

export const profileSettings: Record<SettingsProfile, SettingsGroup> = {
  pedestrian: createSettings(
    [
      useHills,
      useLit,
      walkingSpeed,
      walkwayFactor,
      sidewalkFactor,
      alleyFactor,
      drivewayFactor,
      privateAccessPenalty,
      destinationOnlyPenalty,
      elevatorPenalty,
      stepPenalty,
      maxHikingDifficulty,
    ],
    [shortest],
    [pedestrianType]
  ),

  bicycle: createSettings(
    [cyclingSpeed, useRoads, useHills, avoidBadSurfaces, ...gateSettings],
    [shortest],
    [bicycleType]
  ),

  transit: createSettings([
    useBus,
    useRail,
    useTransfers,
    modeFactor,
    useFerry,
    walkingSpeed,
    walkwayFactor,
    stepPenalty,
    transitStartEndMaxDistance,
    transitTransferMaxDistance,
  ]),
};

export const generalSettings: Record<SettingsProfile, SettingsGroup> & {
  all: { boolean: BooleanSetting[]; numeric: NumericSetting[] };
} = {
  pedestrian: createSettings(
    [
      useFerry,
      ...serviceSettings,
      useLivingStreets,
      useTracks,
      transitStartEndMaxDistance,
      transitTransferMaxDistance,
    ],
    []
  ),

  bicycle: createSettings([useFerry, useLivingStreets, ...serviceSettings], []),

  transit: createSettings([], []),

  all: {
    boolean: [useGeocoding],
    numeric: [alternates],
  },
};
