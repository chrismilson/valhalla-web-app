import { describe, it, expect } from 'vitest';
import {
  TRANSIT_ROUTE_VARIANTS,
  transitRouteLabel,
  mergeTransitVariantOutcomes,
  type TransitVariantOutcome,
} from './transit-route-variants';
import type { ParsedDirectionsGeometry, Summary } from '@/components/types';

const buildSummary = (time: number, length: number): Summary => ({
  has_time_restrictions: false,
  has_toll: false,
  has_highway: false,
  has_ferry: false,
  min_lat: 0,
  min_lon: 0,
  max_lat: 1,
  max_lon: 1,
  time,
  length,
  cost: time,
});

const buildVariantResponse = ({
  id = 'valhalla_directions',
  vehiclesRidden = ['bus'],
  time = 1800,
  length = 8,
}: {
  id?: string;
  vehiclesRidden?: string[];
  time?: number;
  length?: number;
}): ParsedDirectionsGeometry => ({
  id,
  trip: {
    locations: [],
    legs: [
      {
        maneuvers: vehiclesRidden.map((travelType) => ({
          type: 10,
          instruction: `Ride the ${travelType}`,
          verbal_pre_transition_instruction: `Ride the ${travelType}`,
          time: 600,
          length: 3,
          cost: 600,
          begin_shape_index: 0,
          end_shape_index: 1,
          travel_mode: 'transit',
          travel_type: travelType,
        })),
        summary: buildSummary(time, length),
        shape: 'encoded',
      },
    ],
    summary: buildSummary(time, length),
    status_message: 'OK',
    status: 0,
    units: 'kilometers',
    language: 'en-US',
  },
  decodedGeometry: [
    [0, 0],
    [1, 1],
  ],
});

const buildOutcome = (
  variantId: string,
  response?: ParsedDirectionsGeometry,
  error?: Error
): TransitVariantOutcome => ({
  variant: TRANSIT_ROUTE_VARIANTS.find((v) => v.id === variantId)!,
  response,
  error,
});

describe('transit-route-variants', () => {
  describe('TRANSIT_ROUTE_VARIANTS', () => {
    it('should have unique ids (they key the route cards)', () => {
      const ids = TRANSIT_ROUTE_VARIANTS.map((variant) => variant.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('should start with the unbiased variant (no costing overrides)', () => {
      const [best] = TRANSIT_ROUTE_VARIANTS;
      expect(best?.label).toBe('Best route');
      expect(best?.overrides).toEqual({});
    });
  });

  describe('transitRouteLabel', () => {
    it('should map variant ids to their labels', () => {
      expect(transitRouteLabel('valhalla_directions_transit_trains')).toBe(
        'Prefer trains'
      );
      expect(transitRouteLabel('valhalla_directions_transit_best')).toBe(
        'Best route'
      );
    });

    it('should return undefined for non-variant ids', () => {
      expect(transitRouteLabel('valhalla_directions')).toBeUndefined();
      expect(transitRouteLabel(undefined)).toBeUndefined();
    });
  });

  describe('mergeTransitVariantOutcomes', () => {
    it('should merge distinct itineraries into main trip + alternates, in variant order', () => {
      const outcomes: TransitVariantOutcome[] = [
        buildOutcome(
          'valhalla_directions_transit_best',
          buildVariantResponse({ vehiclesRidden: ['bus'], time: 1800 })
        ),
        buildOutcome(
          'valhalla_directions_transit_trains',
          buildVariantResponse({ vehiclesRidden: ['rail'], time: 2100 })
        ),
        buildOutcome(
          'valhalla_directions_transit_buses',
          buildVariantResponse({ vehiclesRidden: ['bus', 'ferry'], time: 2400 })
        ),
      ];

      const merged = mergeTransitVariantOutcomes(outcomes);

      expect(merged.id).toBe('valhalla_directions_transit_best');
      expect(merged.alternates?.map((alternate) => alternate.id)).toEqual([
        'valhalla_directions_transit_trains',
        'valhalla_directions_transit_buses',
      ]);
    });

    it('should pin the variant id onto each response', () => {
      const outcomes: TransitVariantOutcome[] = [
        buildOutcome(
          'valhalla_directions_transit_trains',
          buildVariantResponse({ id: 'whatever_valhalla_echoed' })
        ),
      ];

      const merged = mergeTransitVariantOutcomes(outcomes);

      expect(merged.id).toBe('valhalla_directions_transit_trains');
    });

    it('should dedupe identical itineraries, keeping the earlier variant', () => {
      const outcomes: TransitVariantOutcome[] = [
        buildOutcome(
          'valhalla_directions_transit_best',
          buildVariantResponse({ vehiclesRidden: ['bus'], time: 1800 })
        ),
        buildOutcome(
          'valhalla_directions_transit_buses',
          buildVariantResponse({ vehiclesRidden: ['bus'], time: 1800 })
        ),
      ];

      const merged = mergeTransitVariantOutcomes(outcomes);

      expect(merged.id).toBe('valhalla_directions_transit_best');
      expect(merged.alternates).toBeUndefined();
    });

    it('should keep itineraries that differ only in duration or vehicles', () => {
      const outcomes: TransitVariantOutcome[] = [
        buildOutcome(
          'valhalla_directions_transit_best',
          buildVariantResponse({ vehiclesRidden: ['bus'], time: 1800 })
        ),
        buildOutcome(
          'valhalla_directions_transit_trains',
          buildVariantResponse({ vehiclesRidden: ['bus'], time: 2100 })
        ),
        buildOutcome(
          'valhalla_directions_transit_buses',
          buildVariantResponse({ vehiclesRidden: ['bus', 'ferry'], time: 1800 })
        ),
      ];

      const merged = mergeTransitVariantOutcomes(outcomes);

      expect(merged.alternates).toHaveLength(2);
    });

    it('should drop failed variants', () => {
      const outcomes: TransitVariantOutcome[] = [
        buildOutcome(
          'valhalla_directions_transit_best',
          buildVariantResponse({ vehiclesRidden: ['bus'] })
        ),
        buildOutcome(
          'valhalla_directions_transit_trains',
          undefined,
          new Error('No path could be found for input')
        ),
      ];

      const merged = mergeTransitVariantOutcomes(outcomes);

      expect(merged.alternates).toBeUndefined();
    });

    it('should throw the unbiased variant error when every variant failed', () => {
      const outcomes: TransitVariantOutcome[] = [
        buildOutcome(
          'valhalla_directions_transit_best',
          undefined,
          new Error('No path could be found for input')
        ),
        buildOutcome(
          'valhalla_directions_transit_trains',
          undefined,
          new Error('Prefer trains exploded')
        ),
      ];

      expect(() => mergeTransitVariantOutcomes(outcomes)).toThrow(
        'No path could be found for input'
      );
    });
  });
});
