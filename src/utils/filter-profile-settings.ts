import {
  profileSettings,
  generalSettings,
  MULTIMODAL_TRANSIT_PARAMS,
} from '../components/settings-panel/settings-options';
import type { Profile } from '@/stores/common-store';
import type { HierarchyLimits, PossibleSettings } from '@/components/types';

// Valhalla requires both levels, each with both values. A level with a missing
// value is treated as exceeding the server maximums.
const buildHierarchyLimits = (
  settings: PossibleSettings
): Record<1 | 2, HierarchyLimits> => ({
  1: {
    max_up_transitions: settings.hierarchy_limits_1_max_up_transitions,
    expand_within_distance: settings.hierarchy_limits_1_expand_within_distance,
  },
  2: {
    max_up_transitions: settings.hierarchy_limits_2_max_up_transitions,
    expand_within_distance: settings.hierarchy_limits_2_expand_within_distance,
  },
});

export const filterProfileSettings = (
  profile: Profile,
  settings: PossibleSettings
) => {
  const filteredSettings: {
    // For the transit profile this is pre-nested for valhalla's multimodal
    // costing: { pedestrian: {...}, transit: {...} } — every other profile
    // sends its options flat, keyed under costing_options[profile].
    costing: Record<
      string,
      | string
      | number
      | boolean
      | string[]
      | GeoJSON.GeoJSON[]
      | Record<1 | 2, HierarchyLimits>
      | Record<string, unknown>
      | undefined
    >;
    directions: {
      alternates: PossibleSettings['alternates'];
      exclude_polygons: PossibleSettings['exclude_polygons'];
    };
  } = {
    costing: {},
    directions: {
      alternates: settings.alternates,
      exclude_polygons: settings.exclude_polygons,
    },
  };

  for (const setting in settings) {
    // Check if the profile exists in settings_general
    if (profile in generalSettings) {
      for (const item of generalSettings[profile].numeric) {
        if (setting === item.param) {
          filteredSettings.costing[setting] =
            settings[setting as keyof PossibleSettings];
        }
      }
      for (const item of generalSettings[profile].boolean) {
        if (setting === item.param) {
          filteredSettings.costing[setting] =
            settings[setting as keyof PossibleSettings];
        }
      }
      for (const item of generalSettings[profile].enum) {
        if (setting === (item as { param: string }).param) {
          filteredSettings.costing[setting] =
            settings[setting as keyof PossibleSettings];
        }
      }
    }

    // Check if the profile exists in profile_settings
    if (profile in profileSettings) {
      for (const item of profileSettings[profile].numeric) {
        if (setting === item.param) {
          filteredSettings.costing[setting] =
            settings[setting as keyof PossibleSettings];
        }
      }

      for (const item of profileSettings[profile].boolean) {
        if (setting === item.param) {
          filteredSettings.costing[setting] =
            settings[setting as keyof PossibleSettings];
        }
      }
      for (const item of profileSettings[profile].enum) {
        if (setting === item.param) {
          filteredSettings.costing[setting] =
            settings[setting as keyof PossibleSettings];
        }
      }
      for (const item of profileSettings[profile].list) {
        if (setting === item.param) {
          filteredSettings.costing[setting] =
            settings[setting as keyof PossibleSettings];
        }
      }
    }
  }

  // Omitted by default: any hierarchy_limits in a request triggers a warning on
  // servers that don't allow modifying them.
  if (settings.use_hierarchy_limits) {
    filteredSettings.costing.hierarchy_limits = buildHierarchyLimits(settings);
  }

  // Multimodal options must be split across valhalla's sub-costings: transit
  // mode preferences under costing_options.transit, the walking legs under
  // costing_options.pedestrian. (Verified against valhalla 3.9.3: pedestrian
  // keys under costing_options.multimodal are silently ignored.)
  // hierarchy_limits are meaningless for multimodal and dropped entirely.
  if (profile === 'transit') {
    const pedestrian: Record<string, unknown> = {};
    const transit: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(filteredSettings.costing)) {
      if (key === 'hierarchy_limits') continue;
      if (MULTIMODAL_TRANSIT_PARAMS.has(key)) {
        transit[key] = value;
      } else {
        pedestrian[key] = value;
      }
    }
    filteredSettings.costing = { pedestrian, transit };
  }

  return filteredSettings;
};
