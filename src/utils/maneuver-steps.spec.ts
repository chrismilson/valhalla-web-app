import { describe, it, expect, vi } from 'vitest';
import {
  formatClock,
  formatLength,
  groupManeuverSteps,
  maneuverClock,
  parseClock,
  platformFromInstruction,
} from './maneuver-steps';
import type { Maneuver } from '@/components/types';

const maneuver = (over: Partial<Maneuver>): Maneuver => ({
  type: 0,
  instruction: '',
  verbal_pre_transition_instruction: '',
  time: 0,
  length: 0,
  cost: 0,
  begin_shape_index: 0,
  end_shape_index: 0,
  travel_mode: 'pedestrian',
  ...over,
});

const walk = (instruction: string, length = 0.1): Maneuver =>
  maneuver({ instruction, length });

const transit = (stopNames: string[]): Maneuver =>
  maneuver({
    instruction: 'Take the T4.',
    travel_mode: 'transit',
    travel_type: 'rail',
    length: 3,
    transit_info: {
      transit_stops: stopNames.map((name) => ({
        type: 'station',
        onestop_id: name,
        name,
        lat: 0,
        lon: 0,
      })),
    },
  });

describe('groupManeuverSteps', () => {
  it('collapses the walk runs around a transit ride into labelled steps', () => {
    const steps = groupManeuverSteps([
      walk('Walk northeast on the walkway.'),
      walk('Turn right onto the walkway.'),
      walk('Enter the Central Station, Platform 24 Station.'),
      transit(['Central Station', 'Town Hall Station', 'Kings Cross Station']),
      walk('Exit the Kings Cross Station, Platform 2 Station.'),
      walk('Walk south on the walkway.'),
      maneuver({ instruction: 'You have arrived at your destination.' }),
    ]);

    expect(steps.map((step) => step.label)).toEqual([
      'Walk to Central Station',
      undefined,
      'Walk from Kings Cross Station',
    ]);
    expect(steps[0]!.maneuvers).toHaveLength(3);
    expect(steps[0]!.startIndex).toBe(0);
    expect(steps[1]!.startIndex).toBe(3);
    expect(steps[2]!.maneuvers).toHaveLength(3);
    expect(steps[2]!.startIndex).toBe(4);
  });

  it('keeps walk runs untouched when no transit maneuver borders them', () => {
    const maneuvers = [
      walk('Walk northeast.'),
      walk('Turn right.'),
      maneuver({ instruction: 'You have arrived at your destination.' }),
    ];

    expect(groupManeuverSteps(maneuvers)).toEqual(
      maneuvers.map((m, i) => ({
        maneuvers: [m],
        startIndex: i,
        label: undefined,
      }))
    );
  });

  it('keeps walk runs bounded by other travel modes flat', () => {
    const drive = maneuver({ instruction: 'Drive.', travel_mode: 'drive' });
    const steps = groupManeuverSteps([
      drive,
      walk('Walk a bit.'),
      walk('Walk more.'),
      drive,
    ]);

    expect(steps).toHaveLength(4);
    expect(steps[1]!.label).toBeUndefined();
    expect(steps[2]!.label).toBeUndefined();
  });

  it('labels a transfer walk after the ride it leaves', () => {
    const steps = groupManeuverSteps([
      transit(['Central Station', 'Town Hall Station']),
      walk('Transfer walk.'),
      transit(['Town Hall Station', 'Kings Cross Station']),
    ]);

    expect(steps[1]!.label).toBe('Walk to Town Hall Station');
  });

  it('falls back to the total distance without stop names', () => {
    const steps = groupManeuverSteps([
      walk('Walk northeast.', 0.5),
      walk('Turn right.', 0.15),
      transit([]),
    ]);

    expect(steps[0]!.label).toBe('Walk 650m');
  });

  it('collapses a single-maneuver walk run touching transit', () => {
    const steps = groupManeuverSteps([
      walk('Enter the Central Station, Platform 24 Station.'),
      transit(['Central Station']),
    ]);

    expect(steps).toHaveLength(2);
    expect(steps[0]!.label).toBe('Walk to Central Station');
    expect(steps[0]!.maneuvers).toHaveLength(1);
  });
});

describe('formatLength', () => {
  it('renders meters below a kilometer and kilometers above', () => {
    expect(formatLength(0.65)).toBe('650m');
    expect(formatLength(1.2)).toBe('1.20km');
  });
});

describe('platformFromInstruction', () => {
  it("extracts the platform from valhalla's transit instructions", () => {
    expect(
      platformFromInstruction(
        'Depart: 14:19 from Central Station, Platform 24.'
      )
    ).toBe('24');
    expect(
      platformFromInstruction(
        'Arrive: 14:26 at Kings Cross Station, Platform 2.'
      )
    ).toBe('2');
  });

  it('returns undefined for stops without a platform', () => {
    expect(
      platformFromInstruction('Depart: 14:30 from Newtown Station.')
    ).toBeUndefined();
    expect(platformFromInstruction(undefined)).toBeUndefined();
  });

  it('keeps compound platform identifiers intact', () => {
    expect(
      platformFromInstruction(
        'Depart: 14:19 from Central Station, Platform 24/25.'
      )
    ).toBe('24/25');
  });
});

describe('maneuverClock', () => {
  const transitWithDepart = (departInstruction: string): Maneuver =>
    maneuver({
      instruction: 'Take the T4.',
      travel_mode: 'transit',
      travel_type: 'rail',
      time: 600,
      depart_instruction: departInstruction,
    });

  it('anchors on the first scheduled departure and propagates both ways', () => {
    // 2 min walk + 10 min ride + 3 min walk; the train departs 10:00.
    const { starts, arriveBy } = maneuverClock([
      maneuver({ time: 120 }),
      transitWithDepart('Depart: 10:00 from Central Station, Platform 24.'),
      maneuver({ time: 180 }),
    ]);

    expect(starts).toEqual([9 * 3600 + 58 * 60, 10 * 3600, 10 * 3600 + 600]);
    expect(arriveBy).toBe(10 * 3600 + 600 + 180);
  });

  it('anchors non-transit trips on the picked departure time', () => {
    const { starts, arriveBy } = maneuverClock(
      [maneuver({ time: 600 }), maneuver({ time: 300 })],
      { type: 1, value: '2026-12-02T08:30' }
    );

    expect(starts).toEqual([8 * 3600 + 1800, 8 * 3600 + 1800 + 600]);
    expect(arriveBy).toBe(8 * 3600 + 1800 + 900);
  });

  it('back-computes starts for an arrive-by request', () => {
    const { starts, arriveBy } = maneuverClock(
      [maneuver({ time: 600 }), maneuver({ time: 300 })],
      { type: 2, value: '2026-12-02T17:00' }
    );

    expect(starts).toEqual([16 * 3600 + 3600 - 900, 17 * 3600 - 300]);
    expect(arriveBy).toBe(17 * 3600);
  });

  it('anchors leave-now trips on the client clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T12:34:00'));

    const { starts } = maneuverClock([maneuver({ time: 600 })], {
      type: 0,
      value: '2026-12-02T12:34',
    });
    expect(starts).toEqual([12 * 3600 + 34 * 60]);

    vi.useRealTimers();
  });

  it('returns no times without any anchor', () => {
    expect(maneuverClock([maneuver({ time: 600 })])).toEqual({});
    expect(
      maneuverClock([maneuver({ time: 600 })], {
        type: -1,
        value: '2026-12-02T08:00',
      })
    ).toEqual({});
  });

  it('wraps wall-clock times past midnight', () => {
    expect(formatClock(24 * 3600 + 30)).toBe('00:00');
  });
});

describe('formatClock', () => {
  it('renders seconds of day as HH:mm', () => {
    expect(formatClock(14 * 3600 + 19 * 60)).toBe('14:19');
    expect(formatClock(0)).toBe('00:00');
  });
});

describe('parseClock', () => {
  it('parses HH:mm into seconds of day', () => {
    expect(parseClock('14:19')).toBe(14 * 3600 + 19 * 60);
  });

  it('returns undefined for anything else', () => {
    expect(parseClock('Depart: tomorrow')).toBeUndefined();
  });
});
