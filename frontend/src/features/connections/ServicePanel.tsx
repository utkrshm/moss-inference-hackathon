import { useId } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { StreamIndicator } from "./StreamIndicator";
import { SERVICE_BY_NAME } from "./services";
import { HEALTH_LABELS, nextStep, STREAM_STATES } from "./streamStates";
import type { ServiceConnection } from "./useServiceConnection";

interface ServicePanelProps {
  connection: ServiceConnection;
  selected: boolean;
  onSelect: () => void;
}

const term = "mt-2 text-ink-muted min-[28rem]:mt-0";

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function ServicePanel({ connection, selected, onSelect }: ServicePanelProps) {
  const headingId = useId();
  const { label } = SERVICE_BY_NAME[connection.service];
  const service = label.toLowerCase();
  const state = STREAM_STATES[connection.stream];

  return (
    <section
      aria-labelledby={headingId}
      className={cn("border-l-4 py-5 pr-5 pl-4", state.lost ? state.frame : "border-surface")}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 id={headingId} className="font-bold text-xl">
          {label}
        </h3>
        <StreamIndicator stream={connection.stream} announce />
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          variant="outline"
          aria-label={`Inspect ${service}`}
          aria-pressed={selected}
          onClick={onSelect}
        >
          Inspect
        </Button>
        <Button
          variant={state.lost ? "default" : "outline"}
          aria-label={`Reconnect ${service}`}
          onClick={connection.retry}
        >
          Reconnect
        </Button>
      </div>

      {selected && (
        <dl className="mt-3 grid gap-x-5 min-[28rem]:mt-5 min-[28rem]:grid-cols-[auto_minmax(0,1fr)] min-[28rem]:gap-y-2">
          <dt className={term}>Status check</dt>
          <dd>{HEALTH_LABELS[connection.health]}</dd>
          <dt className={term}>Live stream</dt>
          <dd>{state.summary}</dd>
          <dt className={term}>Version</dt>
          <dd>{connection.version ?? "Unknown"}</dd>
          <dt className={term}>Last message</dt>
          <dd>
            {connection.lastMessageAt === null ? (
              "No message yet"
            ) : (
              <time dateTime={new Date(connection.lastMessageAt).toISOString()}>
                {timeFormat.format(connection.lastMessageAt)}
              </time>
            )}
          </dd>
          {connection.error && (
            <>
              <dt className={term}>Problem</dt>
              <dd className="font-semibold text-alert">{connection.error}</dd>
            </>
          )}
          <dt className="mt-4 text-ink-muted min-[28rem]:col-span-2 min-[28rem]:mt-3">Next step</dt>
          <dd className="max-w-prose border-plan border-l-4 pl-3 font-semibold min-[28rem]:col-span-2">
            {nextStep(connection, service)}
          </dd>
        </dl>
      )}
    </section>
  );
}
