import React, { useState } from 'react';

import type { Leg, Maneuver, TransitStop } from '@/components/types';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  MoveHorizontal,
  DollarSign,
  Ship,
} from 'lucide-react';
import { MetricItem } from '@/components/ui/metric-item';
import { RouteAttributes } from '@/components/ui/route-attributes';
import { formatDuration } from '@/utils/date-time';
import { useDirectionsStore } from '@/stores/directions-store';
import { useCommonStore } from '@/stores/common-store';
import { getManeuverIcon } from '@/utils/get-maneuver-icon';
import {
  formatClock,
  formatLength,
  groupManeuverSteps,
  maneuverClock,
  platformFromInstruction,
} from '@/utils/maneuver-steps';
import type { ManeuverStep } from '@/utils/maneuver-steps';

interface ManeuversProps {
  legs: Leg[];
  index: number;
}

// Wall-clock time of a stop in the operator's local time. The ISO strings
// carry the offset (e.g. 2026-12-01T14:21+11:00); formatting the absolute
// instant would show the viewer's own timezone, not the timetable's.
const stopTime = (stop: TransitStop): string =>
  (stop.arrival_date_time ?? stop.departure_date_time ?? '').slice(11, 16);

const ManeuverMetrics = ({
  maneuver,
  startsAt,
}: {
  maneuver: Maneuver;
  startsAt?: number;
}) => (
  <div className="flex items-center gap-2">
    {startsAt !== undefined && (
      <span className="text-sm text-muted-foreground tabular-nums">
        {formatClock(startsAt)}
      </span>
    )}
    <MetricItem
      icon={MoveHorizontal}
      label="Length"
      value={formatLength(maneuver.length)}
      variant="outline"
    />
    <MetricItem
      icon={Clock}
      label="Time"
      value={formatDuration(maneuver.time)}
      variant="outline"
    />
  </div>
);

const stopWithPlatform = (
  stop: TransitStop,
  platform: string | undefined
): string => (platform ? `${stop.name} · Platform ${platform}` : stop.name);

/**
 * The ride's own summary, always visible: boarding and alighting station
 * with their platforms, and a vertical ellipsis for the stops in between
 * (expanded into the intermediate list on click). The stop count follows
 * valhalla's "(N stops)" instruction convention — stops ridden after
 * boarding, alighting included.
 */
const TransitStops = ({
  maneuver,
  expanded,
  onToggle,
}: {
  maneuver: Maneuver;
  expanded: boolean;
  onToggle: () => void;
}) => {
  const stops = maneuver.transit_info?.transit_stops ?? [];
  const first = stops[0];
  const last = stops.at(-1);
  if (!first || !last || stops.length < 2) return null;

  const intermediates = stops.slice(1, -1);
  const stopCount = stops.length - 1;

  return (
    <div className="mt-1 text-xs text-muted-foreground">
      <p>
        {stopWithPlatform(
          first,
          platformFromInstruction(maneuver.depart_instruction)
        )}
      </p>
      {intermediates.length > 0 && (
        <>
          <button
            onClick={onToggle}
            className="flex items-center gap-1 hover:underline"
          >
            {expanded ? (
              <ChevronDown className="size-3" />
            ) : (
              <ChevronRight className="size-3" />
            )}
            ⋮ ({stopCount} {stopCount === 1 ? 'stop' : 'stops'})
          </button>
          {expanded && (
            <ul className="mt-1 ml-4">
              {intermediates.map((stop, k) => {
                const time = stopTime(stop);
                return (
                  <li key={k}>
                    {time && `${time} · `}
                    {stop.name}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <p>
        {stopWithPlatform(
          last,
          platformFromInstruction(maneuver.arrive_instruction)
        )}
      </p>
    </div>
  );
};

export const Maneuvers = ({ legs, index }: ManeuversProps) => {
  const highlightManeuver = useDirectionsStore(
    (state) => state.highlightManeuver
  );
  const zoomToManeuver = useDirectionsStore((state) => state.zoomToManeuver);
  const dateTime = useCommonStore((state) => state.dateTime);

  // Wall-clock starts anchored on the first scheduled departure (transit)
  // or the picked departure/arrival time.
  const flattened = legs?.flatMap((leg) => leg.maneuvers) ?? [];
  const { starts, arriveBy } = maneuverClock(flattened, dateTime);
  const legOffsets: number[] = [];
  let maneuverOffset = 0;
  for (const leg of legs ?? []) {
    legOffsets.push(maneuverOffset);
    maneuverOffset += leg.maneuvers.length;
  }
  const stepStartsAt = (
    legIndex: number,
    step: ManeuverStep
  ): number | undefined => starts?.[legOffsets[legIndex]! + step.startIndex];

  // Collapsed by default: walk groups ("Walk to Central Station") and the
  // per-ride stop lists both expand on their chevron. Keys are stable per
  // leg/step pair.
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(
    new Set()
  );
  const toggleExpanded = (key: string) =>
    setExpandedKeys((previous) => {
      const next = new Set(previous);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });

  const highlightMnv = (startIndex: number, endIndex: number) => {
    highlightManeuver({ startIndex, endIndex, alternate: index });
  };

  const zoomToMnv = (startIndex: number) => {
    zoomToManeuver({ index: startIndex, timeNow: Date.now() });
  };

  const maneuverRow = (
    mnv: Maneuver,
    key: string,
    legIndex: number,
    indent = false,
    startsAt?: number
  ) => (
    <div
      key={key}
      className={`flex border justify-between rounded-md p-2 bg-background items-center ${indent ? 'ml-4' : ''}`}
      onMouseEnter={() =>
        highlightMnv(
          startIndices[legIndex]! + mnv.begin_shape_index,
          startIndices[legIndex]! + mnv.end_shape_index
        )
      }
      onMouseLeave={() =>
        highlightMnv(
          startIndices[legIndex]! + mnv.begin_shape_index,
          startIndices[legIndex]! + mnv.end_shape_index
        )
      }
      onClick={() => zoomToMnv(startIndices[legIndex]! + mnv.begin_shape_index)}
    >
      <div className="flex items-start gap-3">
        {React.createElement(getManeuverIcon(mnv.type), {
          size: 20,
          className: 'mt-1 shrink-0 text-muted-foreground',
        })}
        <div>
          <p>{mnv.instruction}</p>
          {mnv.type !== 4 && mnv.type !== 5 && mnv.type !== 6 && (
            <ManeuverMetrics maneuver={mnv} startsAt={startsAt} />
          )}
          {mnv.travel_mode === 'transit' && (
            <TransitStops
              maneuver={mnv}
              expanded={expandedKeys.has(`${key}-stops`)}
              onToggle={() => toggleExpanded(`${key}-stops`)}
            />
          )}
        </div>
      </div>
      <div>
        <RouteAttributes
          attributes={[
            { icon: DollarSign, label: 'Toll', flag: mnv.toll },
            { icon: Ship, label: 'Ferry', flag: mnv.ferry },
          ]}
          variant="outline-destructive"
        />
      </div>
    </div>
  );

  const startIndices: number[] = [
    0,
    ...(legs
      ?.slice(0, -1)
      .map((leg) => leg.maneuvers[leg.maneuvers.length - 1]!.end_shape_index) ??
      []),
  ];

  return (
    <div className="flex flex-col gap-2">
      {legs?.map((leg, i) =>
        groupManeuverSteps(leg.maneuvers).map((step, j) => {
          const key = `${i}-${j}`;
          if (!step.label) {
            // A plain maneuver renders exactly as valhalla emitted it.
            return maneuverRow(
              step.maneuvers[0]!,
              key,
              i,
              false,
              stepStartsAt(i, step)
            );
          }

          const first = step.maneuvers[0]!;
          const last = step.maneuvers[step.maneuvers.length - 1]!;
          const expanded = expandedKeys.has(`${key}-walk`);
          const groupMetrics = {
            ...first,
            length: step.maneuvers.reduce(
              (total, maneuver) => total + maneuver.length,
              0
            ),
            time: step.maneuvers.reduce(
              (total, maneuver) => total + maneuver.time,
              0
            ),
          };

          return (
            <React.Fragment key={key}>
              <div
                className="flex border justify-between rounded-md p-2 bg-background items-center"
                onMouseEnter={() =>
                  highlightMnv(
                    startIndices[i]! + first.begin_shape_index,
                    startIndices[i]! + last.end_shape_index
                  )
                }
                onMouseLeave={() =>
                  highlightMnv(
                    startIndices[i]! + first.begin_shape_index,
                    startIndices[i]! + last.end_shape_index
                  )
                }
                onClick={() =>
                  zoomToMnv(startIndices[i]! + first.begin_shape_index)
                }
              >
                <div className="flex items-start gap-3">
                  {React.createElement(getManeuverIcon(first.type), {
                    size: 20,
                    className: 'mt-1 shrink-0 text-muted-foreground',
                  })}
                  <div>
                    <p>{step.label}</p>
                    <ManeuverMetrics
                      maneuver={groupMetrics}
                      startsAt={stepStartsAt(i, step)}
                    />
                  </div>
                </div>
                <button
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleExpanded(`${key}-walk`);
                  }}
                  className="text-muted-foreground"
                  aria-label={
                    expanded ? 'Collapse walk steps' : 'Expand walk steps'
                  }
                >
                  {expanded ? (
                    <ChevronDown className="size-4" />
                  ) : (
                    <ChevronRight className="size-4" />
                  )}
                </button>
              </div>
              {expanded &&
                step.maneuvers.map((maneuver, k) =>
                  maneuverRow(
                    maneuver,
                    `${key}-${k}`,
                    i,
                    true,
                    starts?.[legOffsets[i]! + step.startIndex + k]
                  )
                )}
            </React.Fragment>
          );
        })
      )}
      {arriveBy !== undefined && (
        <p className="text-sm text-muted-foreground">
          Arrive by {formatClock(arriveBy)}
        </p>
      )}
    </div>
  );
};
