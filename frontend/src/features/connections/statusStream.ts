import { type ServiceName, streamPath } from "./services";
import { parseStatusMessage } from "./status";

export const CONNECT_TIMEOUT_MS = 5_000;
export const STALE_AFTER_MS = 4_000;

export type StreamUpdate =
  | { state: "connecting" }
  | { state: "connected"; version: string; lastMessageAt: number }
  | { state: "stale" | "disconnected"; error: string; lastMessageAt: number | null };

const CONNECTING = { state: "connecting" } as const;
const SOCKET_CLOSING = 2;

export function streamUrl(service: ServiceName, pageUrl: string): string {
  const url = new URL(streamPath(service), pageUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

export function openStatusStream(
  service: ServiceName,
  onUpdate: (update: StreamUpdate) => void,
  pageUrl: string = window.location.href,
): () => void {
  const socket = new WebSocket(streamUrl(service, pageUrl));
  let finished = false;
  let lastMessageAt: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const release = () => {
    finished = true;
    clearTimeout(timer);
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    if (socket.readyState < SOCKET_CLOSING) socket.close();
  };

  const fail = (state: "stale" | "disconnected", error: string) => {
    if (finished) return;
    release();
    onUpdate({ state, error, lastMessageAt });
  };

  const arm = (ms: number, state: "stale" | "disconnected", error: string) => {
    clearTimeout(timer);
    timer = setTimeout(() => fail(state, error), ms);
  };

  arm(CONNECT_TIMEOUT_MS, "disconnected", "Timed out waiting for the first status message.");

  socket.onmessage = (event) => {
    const parsed = parseStatusMessage(event.data, service);
    if (!parsed.ok) {
      fail(
        "disconnected",
        parsed.reason === "mismatch"
          ? "Received a status message for another service."
          : "Received an invalid status message.",
      );
      return;
    }
    lastMessageAt = Date.now();
    arm(STALE_AFTER_MS, "stale", `No status message for ${STALE_AFTER_MS / 1000} seconds.`);
    onUpdate({ state: "connected", version: parsed.value.payload.version, lastMessageAt });
  };
  socket.onerror = () =>
    fail(
      "disconnected",
      lastMessageAt === null ? "Could not open the status stream." : "Status stream failed.",
    );
  socket.onclose = () =>
    fail(
      "disconnected",
      lastMessageAt === null ? "Could not open the status stream." : "Status stream closed.",
    );

  onUpdate(CONNECTING);
  return () => {
    if (!finished) release();
  };
}
