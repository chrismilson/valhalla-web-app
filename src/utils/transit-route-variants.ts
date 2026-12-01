import type { ParsedDirectionsGeometry } from '@/components/types';

/**
 * Valhalla returns exactly one itinerary for a multimodal (public transport)
 * request: alternate-route generation only exists for the road costings' A*
 * searches and is skipped for time-dependent (schedule-driven) searches — the
 * request's `alternates` value is silently ignored. To still offer route
 * options, transit directions fan out into one request per variant below,
 * each biasing the costing differently, and the surviving itineraries are
 * merged into the response shape the UI already understands (first surviving
 * variant = main trip, the rest = alternates).
 *
 * Variant weights are merged over the user's transit/pedestrian settings (the
 * advanced panel values stay the base — "Best route" IS the user's settings);
 * each variant only pins the knobs that make it distinct. Individual failures
 * are expected — e.g. "Prefer trains" is unsatisfiable for trips only buses
 * serve — and simply drop out of the options.
 */
export interface TransitRouteVariant {
  /** Sent as the request id and pinned onto the response (route-card key). */
  id: string;
  /** Route-card title. */
  label: string;
  /** Costing values merged over the user's multimodal costing options. */
  overrides: {
    transit?: Record<string, number>;
    pedestrian?: Record<string, number>;
  };
}

export const TRANSIT_ROUTE_VARIANTS: TransitRouteVariant[] = [
  {
    id: 'valhalla_directions_transit_best',
    label: 'Best route',
    overrides: {},
  },
  {
    id: 'valhalla_directions_transit_trains',
    label: 'Prefer trains',
    // 0.25 (not 0) keeps buses usable when nothing rail-based connects: 0
    // makes valhalla treat them as a last resort and can yield no path.
    overrides: { transit: { use_rail: 1, use_bus: 0.25 } },
  },
  {
    id: 'valhalla_directions_transit_buses',
    label: 'Prefer buses',
    overrides: { transit: { use_bus: 1, use_rail: 0.25 } },
  },
  {
    id: 'valhalla_directions_transit_less_walking',
    label: 'Less walking',
    // The multimodal algorithm multiplies pedestrian edge costs by the
    // pedestrian costing's mode factor (values > 1 discourage walking).
    overrides: { pedestrian: { mode_factor: 4 } },
  },
  {
    id: 'valhalla_directions_transit_more_walking',
    label: 'More walking',
    overrides: { pedestrian: { mode_factor: 1 } },
  },
];

export const transitRouteLabel = (id: string | undefined): string | undefined =>
  TRANSIT_ROUTE_VARIANTS.find((variant) => variant.id === id)?.label;

/** One fan-out request's outcome: either the parsed response or its error. */
export interface TransitVariantOutcome {
  variant: TransitRouteVariant;
  response?: ParsedDirectionsGeometry;
  error?: Error;
}

const hasResponse = (
  outcome: TransitVariantOutcome
): outcome is TransitVariantOutcome & {
  response: ParsedDirectionsGeometry;
} => outcome.response !== undefined;

// Two variants that found the same itinerary collapse into one card: the
// sequence of transit vehicles ridden plus travel time and distance.
const itinerarySignature = (response: ParsedDirectionsGeometry): string => {
  const vehiclesRidden = response.trip.legs.flatMap((leg) =>
    leg.maneuvers
      .filter((maneuver) => maneuver.travel_mode === 'transit')
      .map((maneuver) => maneuver.travel_type ?? 'transit')
  );
  return [
    vehiclesRidden.join('>'),
    Math.round(response.trip.summary.time),
    Math.round(response.trip.summary.length * 100),
  ].join('|');
};

/**
 * Merges the fan-out outcomes into a directions payload shaped like a native
 * valhalla alternates response. Keeps variant order, drops failed variants
 * and duplicate itineraries (first variant wins), and throws only when every
 * variant failed — surfacing the unbiased "Best route" error, which is the
 * one that matches what a single non-fan-out request would have reported.
 */
export const mergeTransitVariantOutcomes = (
  outcomes: TransitVariantOutcome[]
): ParsedDirectionsGeometry => {
  const successes = outcomes.filter(hasResponse);

  if (successes.length === 0) {
    throw (
      outcomes.find((outcome) => outcome.error)?.error ??
      new Error('No public transport routes were returned')
    );
  }

  const itinerariesBySignature = new Map<string, ParsedDirectionsGeometry>();
  for (const { variant, response } of successes) {
    // Pin the variant id on the response: it keys the route cards and maps a
    // response back to its variant label regardless of what valhalla echoed.
    response.id = variant.id;
    const signature = itinerarySignature(response);
    if (!itinerariesBySignature.has(signature)) {
      itinerariesBySignature.set(signature, response);
    }
  }

  const uniqueItineraries = [...itinerariesBySignature.values()];
  const mainRoute = uniqueItineraries[0];
  if (!mainRoute) {
    throw new Error('No public transport routes were returned');
  }
  const alternates = uniqueItineraries.slice(1);

  return {
    ...mainRoute,
    alternates: alternates.length > 0 ? alternates : undefined,
  };
};
