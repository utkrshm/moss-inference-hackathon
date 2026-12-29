import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import type { ServiceName } from "./services";
import { fetchServiceStatus } from "./statusRequest";
import { openStatusStream, type StreamUpdate } from "./statusStream";

export type HealthState = "checking" | "ok" | "failed";
export type StreamState = StreamUpdate["state"];

export interface ServiceConnection {
  service: ServiceName;
  health: HealthState;
  stream: StreamState;
  version: string | null;
  lastMessageAt: number | null;
  error: string | null;
  retry: () => void;
}

const CONNECTING: StreamUpdate = { state: "connecting" };

function healthOf(query: { isFetching: boolean; isError: boolean; data?: unknown }): HealthState {
  if (query.isFetching) return "checking";
  if (query.isError) return "failed";
  return query.data ? "ok" : "checking";
}

export function useServiceConnection(service: ServiceName): ServiceConnection {
  const query = useQuery({
    queryKey: ["service-status", service],
    queryFn: ({ signal }) => fetchServiceStatus(service, signal),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [stream, setStream] = useState<StreamUpdate>(CONNECTING);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt restarts the stream on retry
  useEffect(() => openStatusStream(service, setStream), [service, attempt]);

  const refetch = query.refetch;
  const streamEnded = stream.state === "stale" || stream.state === "disconnected";

  useEffect(() => {
    if (streamEnded) void refetch({ cancelRefetch: false });
  }, [streamEnded, refetch]);

  const retry = useCallback(() => {
    setAttempt((count) => count + 1);
    void refetch();
  }, [refetch]);

  const health = healthOf(query);
  const streamError = "error" in stream ? stream.error : null;
  const healthError = health === "failed" && query.error ? query.error.message : null;

  return {
    service,
    health,
    stream: stream.state,
    version:
      stream.state === "connected"
        ? stream.version
        : health === "ok"
          ? (query.data?.version ?? null)
          : null,
    lastMessageAt: stream.state === "connecting" ? null : stream.lastMessageAt,
    error: streamError ?? healthError,
    retry,
  };
}
