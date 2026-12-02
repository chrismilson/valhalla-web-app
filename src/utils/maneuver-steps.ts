import type { Maneuver } from '@/components/types';

/**
 * Display steps for the directions list: consecutive pedestrian maneuvers
 * that touch a transit maneuver collapse into one high-level step ("Walk to
 * Central Station") whose member maneuvers are hidden by default; everything
 * else renders maneuver-by-maneuver as valhalla emitted it. Profiles without
 * transit keep the flat list.
 */

export interface ManeuverStep {
  /** The maneuvers the step spans; 2+ only for collapsed walk groups. */
  maneuvers: Maneuver[];
  /** Index of the step's first maneuver within the leg's maneuver list. */
  startIndex: number;
  /** Collapsed walk-group label; undefined renders the maneuver's own. */
  label?: string;
}

const isPedestrian = (maneuver: Maneuver): boolean =>
  maneuver.travel_mode === 'pedestrian';
const isTransit = (maneuver: Maneuver): boolean =>
  maneuver.travel_mode === 'transit';

export const formatLength = (lengthKm: number): string => {
  const lengthMeters = lengthKm * 1000;
  if (lengthMeters < 1000) {
    return `${Math.round(lengthMeters)}m`;
  }
  return `${(lengthMeters / 1000).toFixed(2)}km`;
};

/**
 * The platform number of a boarding/alighting stop, taken from valhalla's
 * "Depart: 14:19 from Central Station, Platform 24." / "Arrive: ..." transit
 * instructions. Stops without one (bus stops say "Stop 200011", some
 * stations carry no platform data) return undefined.
 */
export const platformFromInstruction = (
  instruction?: string
): string | undefined => instruction?.match(/Platform ([^.,]+)/i)?.[1];

/** Seconds of day for an "HH:mm" clock string (valhalla's instruction and
 * date-time-picker format; the picker also sends full datetimes, whose
 * date part carries no colon, so the first HH:mm is the time). */
export const parseClock = (clock: string): number | undefined => {
  const match = clock.match(/(\d{1,2}):(\d{2})/);
  if (!match) return undefined;
  return Number(match[1]) * 3600 + Number(match[2]) * 60;
};

/** "HH:mm" from seconds of day, wrapping past midnight. */
export const formatClock = (secondsOfDay: number): string => {
  const minutes = Math.floor(secondsOfDay / 60) % (24 * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(
    minutes % 60
  ).padStart(2, '0')}`;
};

export interface ManeuverClock {
  /** Start wall-clock (seconds of day) per maneuver, flattened across legs.
   * undefined when no anchor applies. */
  starts?: number[];
  /** The trip's end wall-clock, when the starts are known. */
  arriveBy?: number;
}

const clockFromAnchor = (
  durations: number[],
  anchorIndex: number,
  anchorSeconds: number
): ManeuverClock => {
  const starts: number[] = [];

  // The anchor step starts at the anchor; later steps accumulate forward.
  let running = anchorSeconds;
  for (let i = anchorIndex; i < durations.length; i++) {
    starts[i] = running;
    running += durations[i]!;
  }
  // ...and earlier steps count backward (a step ends when the next begins).
  running = anchorSeconds;
  for (let i = anchorIndex - 1; i >= 0; i--) {
    running -= durations[i]!;
    starts[i] = running;
  }

  return {
    starts,
    arriveBy: starts[durations.length - 1]! + durations[durations.length - 1]!,
  };
};

/**
 * Wall-clock starts for every maneuver. The anchor is the first scheduled
 * departure (valhalla's "Depart: HH:MM from ..." transit instruction) —
 * the timetable is authoritative even when the picked time was "now" —
 * falling back to the picked departure ("depart at") or arrival ("arrive
 * by") time for non-transit trips. "Leave now" non-transit trips anchor on
 * the client clock; trips with no anchor at all get no times.
 */
export const maneuverClock = (
  maneuvers: Maneuver[],
  dateTime?: { type: number; value: string }
): ManeuverClock => {
  const durations = maneuvers.map((maneuver) => maneuver.time);

  const departManeuver = maneuvers.find(
    (maneuver) => maneuver.depart_instruction
  );
  const departClock =
    departManeuver?.depart_instruction?.match(/(\d{1,2}:\d{2})/)?.[1];
  const departSeconds =
    departClock !== undefined ? parseClock(departClock) : undefined;
  const departIndex = departManeuver ? maneuvers.indexOf(departManeuver) : -1;
  if (departSeconds !== undefined && departIndex >= 0) {
    return clockFromAnchor(durations, departIndex, departSeconds);
  }

  if (dateTime?.type === 1) {
    const startSeconds = parseClock(dateTime.value);
    if (startSeconds !== undefined) {
      return clockFromAnchor(durations, 0, startSeconds);
    }
  }
  if (dateTime?.type === 2) {
    const arriveSeconds = parseClock(dateTime.value);
    if (arriveSeconds !== undefined) {
      const total = durations.reduce((sum, duration) => sum + duration, 0);
      return clockFromAnchor(durations, 0, arriveSeconds - total);
    }
  }
  if (dateTime?.type === 0) {
    const now = new Date();
    return clockFromAnchor(
      durations,
      0,
      now.getHours() * 3600 + now.getMinutes() * 60
    );
  }

  return {};
};

/** "Walk to Central Station" / "Walk from Kings Cross Station", falling back
 * to the group's total distance when valhalla carries no stop names. */
const walkGroupLabel = (
  group: Maneuver[],
  maneuvers: Maneuver[],
  startIndex: number
): string => {
  const endIndex = startIndex + group.length - 1;
  const boardedAt =
    maneuvers[startIndex - 1]?.transit_info?.transit_stops?.at(-1)?.name;
  const boarding =
    maneuvers[endIndex + 1]?.transit_info?.transit_stops?.[0]?.name;

  if (boarding) return `Walk to ${boarding}`;
  if (boardedAt) return `Walk from ${boardedAt}`;
  return `Walk ${formatLength(
    group.reduce((total, maneuver) => total + maneuver.length, 0)
  )}`;
};

export const groupManeuverSteps = (maneuvers: Maneuver[]): ManeuverStep[] => {
  const steps: ManeuverStep[] = [];

  for (let i = 0; i < maneuvers.length; i++) {
    if (!isPedestrian(maneuvers[i]!)) {
      steps.push({ maneuvers: [maneuvers[i]!], startIndex: i });
      continue;
    }

    // Maximal run of consecutive pedestrian maneuvers.
    const runStart = i;
    let end = i;
    while (end + 1 < maneuvers.length && isPedestrian(maneuvers[end + 1]!)) {
      end++;
    }
    const run = maneuvers.slice(runStart, end + 1);

    const touchesTransit =
      (runStart > 0 && isTransit(maneuvers[runStart - 1]!)) ||
      (end + 1 < maneuvers.length && isTransit(maneuvers[end + 1]!));

    if (touchesTransit) {
      steps.push({
        maneuvers: run,
        startIndex: runStart,
        label: walkGroupLabel(run, maneuvers, runStart),
      });
    } else {
      run.forEach((maneuver, runIndex) =>
        steps.push({
          maneuvers: [maneuver],
          startIndex: runStart + runIndex,
        })
      );
    }

    i = end;
  }

  return steps;
};
