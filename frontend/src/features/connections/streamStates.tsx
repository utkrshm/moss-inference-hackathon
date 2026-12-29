import type { ReactNode } from "react";
import type { HealthState, ServiceConnection, StreamState } from "./useServiceConnection";

interface StreamStyle {
  label: string;
  summary: string;
  lost: boolean;
  badge: string;
  frame: string;
  notice: string;
  glyph: ReactNode;
}

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 shrink-0">
      {children}
    </svg>
  );
}

export const STREAM_STATES: Record<StreamState, StreamStyle> = {
  connecting: {
    label: "Connecting",
    summary: "Opening the live stream",
    lost: false,
    badge: "border-line bg-surface text-ink-muted",
    frame: "border-line",
    notice: "",
    glyph: (
      <Glyph>
        <circle
          cx="10"
          cy="10"
          r="7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeDasharray="4 3"
          className="origin-center motion-safe:animate-[spin_4s_linear_infinite]"
        />
      </Glyph>
    ),
  },
  connected: {
    label: "Connected",
    summary: "Receiving status messages",
    lost: false,
    badge: "border-ok bg-surface text-ok",
    frame: "border-line",
    notice: "",
    glyph: (
      <Glyph>
        <circle cx="10" cy="10" r="8" fill="currentColor" />
        <path
          d="M6 10.5l2.5 2.5L14 7.5"
          fill="none"
          stroke="var(--color-surface)"
          strokeWidth="2"
        />
      </Glyph>
    ),
  },
  stale: {
    label: "Stale",
    summary: "Messages stopped arriving",
    lost: true,
    badge: "border-caution bg-caution-wash text-caution",
    frame: "border-caution",
    notice: "border-caution bg-caution-wash text-caution",
    glyph: (
      <Glyph>
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <path d="M10 6v4.5l3 2" fill="none" stroke="currentColor" strokeWidth="2.5" />
      </Glyph>
    ),
  },
  disconnected: {
    label: "Disconnected",
    summary: "The live stream is closed",
    lost: true,
    badge: "border-alert bg-alert text-on-alert",
    frame: "border-alert",
    notice: "border-alert bg-alert-wash text-alert",
    glyph: (
      <Glyph>
        <rect x="3" y="3" width="14" height="14" rx="2" fill="currentColor" />
        <path d="M7 7l6 6M13 7l-6 6" stroke="var(--color-alert)" strokeWidth="2.5" />
      </Glyph>
    ),
  },
};

export const HEALTH_LABELS: Record<HealthState, string> = {
  checking: "Checking",
  ok: "Responding",
  failed: "Not responding",
};

export function nextStep({ stream, health }: ServiceConnection, service: string) {
  switch (stream) {
    case "connected":
      return health === "failed"
        ? "The live stream works but the status check failed. Select Reconnect to check again."
        : `Nothing to do. The ${service} process is running.`;
    case "connecting":
      return `Wait a few seconds. If it does not connect, check that the ${service} process is running.`;
    case "stale":
      return `Select Reconnect. If it stays stale, restart the ${service} process.`;
    case "disconnected":
      return `Check that the ${service} process is running, then select Reconnect.`;
  }
}
