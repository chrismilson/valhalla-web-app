import { describe, it, expect } from 'vitest';
import { settingsInit } from '@/components/settings-panel/settings-options';
import type { PossibleSettings } from '@/components/types';
import { filterProfileSettings } from './filter-profile-settings';

const defaultSettings: PossibleSettings = { ...settingsInit };

describe('filterProfileSettings', () => {
  it('does not send hierarchy limits by default', () => {
    const { costing } = filterProfileSettings('bicycle', defaultSettings);

    expect(costing).not.toHaveProperty('hierarchy_limits');
  });

  it('sends both hierarchy levels when enabled', () => {
    const { costing } = filterProfileSettings('bicycle', {
      ...defaultSettings,
      use_hierarchy_limits: true,
      hierarchy_limits_1_max_up_transitions: 200,
    });

    expect(costing.hierarchy_limits).toEqual({
      1: { max_up_transitions: 200, expand_within_distance: 20000 },
      2: { max_up_transitions: 100, expand_within_distance: 5000 },
    });
  });

  it('does not leak the flattened UI params into the costing options', () => {
    const { costing } = filterProfileSettings('bicycle', {
      ...defaultSettings,
      use_hierarchy_limits: true,
    });

    expect(Object.keys(costing).join()).not.toMatch(
      /use_hierarchy_limits|hierarchy_limits_/
    );
  });

  it('drops hierarchy limits on the transit profile (multimodal ignores them)', () => {
    const { costing } = filterProfileSettings('transit', {
      ...defaultSettings,
      use_hierarchy_limits: true,
      hierarchy_limits_1_max_up_transitions: 200,
    });

    expect(costing).not.toHaveProperty('hierarchy_limits');
  });

  it('splits the transit profile options across the multimodal sub-costings', () => {
    const { costing } = filterProfileSettings('transit', defaultSettings);

    expect(costing).toEqual({
      pedestrian: expect.objectContaining({
        walking_speed: settingsInit.walking_speed,
        use_ferry: settingsInit.use_ferry,
        transit_start_end_max_distance:
          settingsInit.transit_start_end_max_distance,
      }),
      transit: {
        use_bus: settingsInit.use_bus,
        use_rail: settingsInit.use_rail,
        use_transfers: settingsInit.use_transfers,
      },
    });
  });

  it('sends pedestrian/bicycle options flat under their own costing key', () => {
    const { costing } = filterProfileSettings('pedestrian', defaultSettings);

    expect(costing.walking_speed).toBe(settingsInit.walking_speed);
    expect(costing).not.toHaveProperty('transit');
  });
});
