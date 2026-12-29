import { cn } from "@/lib/cn";
import { STREAM_STATES } from "./streamStates";
import type { StreamState } from "./useServiceConnection";

interface StreamIndicatorProps {
  stream: StreamState;
  announce?: boolean;
}

export function StreamIndicator({ stream, announce = false }: StreamIndicatorProps) {
  const state = STREAM_STATES[stream];
  return (
    <span
      role={announce ? "status" : undefined}
      aria-live={announce ? "polite" : undefined}
      className={cn(
        "inline-flex min-h-9 items-center gap-2 rounded-full border-2 py-1 pr-3.5 pl-2 font-semibold",
        state.badge,
      )}
    >
      {state.glyph}
      {state.label}
    </span>
  );
}
