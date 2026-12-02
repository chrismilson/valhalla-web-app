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
      steps.push({ maneuvers: [maneuvers[i]!] });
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
        label: walkGroupLabel(run, maneuvers, runStart),
      });
    } else {
      run.forEach((maneuver) => steps.push({ maneuvers: [maneuver] }));
    }

    i = end;
  }

  return steps;
};
