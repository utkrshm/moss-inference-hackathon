import { useId } from "react";
import { cn } from "@/lib/cn";
import { StreamIndicator } from "./StreamIndicator";
import { STREAM_STATES } from "./streamStates";
import type { StreamState } from "./useServiceConnection";

const COLUMNS = 40;
const ROWS = 24;
const BAY = 8;

const INNER_COLUMNS = Array.from({ length: COLUMNS - 1 }, (_, index) => index + 1);
const INNER_ROWS = Array.from({ length: ROWS - 1 }, (_, index) => index + 1);

function GridLines({ bays }: { bays: boolean }) {
  return (
    <g
      stroke="currentColor"
      strokeWidth={bays ? 1.5 : 1}
      className={bays ? "text-plan-bay" : "text-plan-grid"}
    >
      {INNER_COLUMNS.filter((x) => (x % BAY === 0) === bays).map((x) => (
        <line key={`x${x}`} x1={x} y1={0} x2={x} y2={ROWS} vectorEffect="non-scaling-stroke" />
      ))}
      {INNER_ROWS.filter((y) => (y % BAY === 0) === bays).map((y) => (
        <line key={`y${y}`} x1={0} y1={y} x2={COLUMNS} y2={y} vectorEffect="non-scaling-stroke" />
      ))}
    </g>
  );
}

export function WarehouseSurface({ stream }: { stream: StreamState }) {
  const headingId = useId();
  const state = STREAM_STATES[stream];

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 id={headingId} className="font-bold text-2xl">
          Floor plan
        </h2>
        <p className="flex items-center gap-3">
          <span className="text-ink-muted">Warehouse link</span>
          <StreamIndicator stream={stream} />
        </p>
      </div>

      {state.lost && (
        <p className={cn("rounded-control border-l-4 px-4 py-3 font-semibold", state.notice)}>
          This plan is not receiving live data from the warehouse.
        </p>
      )}

      <figure
        className={cn(
          "relative m-0 rounded-sheet border-2 bg-plan-wash p-3 sm:p-5",
          state.lost ? state.frame : "border-line",
        )}
      >
        <svg
          role="img"
          aria-label={`Empty floor plan, ${COLUMNS} by ${ROWS} cells`}
          viewBox={`-0.5 -0.5 ${COLUMNS + 1} ${ROWS + 1}`}
          className="block h-auto w-full xl:max-h-[calc(100dvh-20rem)]"
        >
          <GridLines bays={false} />
          <GridLines bays />
          <rect
            width={COLUMNS}
            height={ROWS}
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            vectorEffect="non-scaling-stroke"
            className="text-plan"
          />
        </svg>
        <figcaption className="mt-4 md:absolute md:inset-0 md:mt-0 md:grid md:place-items-center md:p-10">
          <div className="max-w-md rounded-sheet border-2 border-plan bg-surface p-5">
            <p className="font-bold text-lg">The warehouse simulator is not built yet.</p>
            <p className="mt-2 text-ink-muted">
              There are no robots, stations or incidents to show. They will appear on this grid once
              the simulator runs.
            </p>
          </div>
        </figcaption>
      </figure>
    </section>
  );
}
