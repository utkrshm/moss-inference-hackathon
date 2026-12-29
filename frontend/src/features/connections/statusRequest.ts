import type { ServiceStatus } from "../../generated/contracts";
import { type ServiceName, statusPath } from "./services";
import { parseServiceStatus } from "./status";

export const REQUEST_TIMEOUT_MS = 5_000;

type RequestFailure = "network" | "timeout" | "http" | "malformed" | "mismatch";

class ServiceRequestError extends Error {
  constructor(
    readonly kind: RequestFailure,
    readonly status?: number,
  ) {
    super(describeRequestFailure(kind, status));
    this.name = "ServiceRequestError";
  }
}

function describeRequestFailure(kind: RequestFailure, status?: number): string {
  switch (kind) {
    case "network":
      return "Status request could not be completed.";
    case "timeout":
      return "Status request timed out.";
    case "malformed":
      return "Status response was invalid.";
    case "mismatch":
      return "Status response was for another service.";
    case "http":
      return status === 401 || status === 403
        ? `Status request was rejected (HTTP ${status}).`
        : `Status request failed (HTTP ${status}).`;
  }
}

export async function fetchServiceStatus(
  service: ServiceName,
  signal?: AbortSignal,
): Promise<ServiceStatus> {
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(() => {
    timedOut = true;
    abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(statusPath(service), {
      signal: controller.signal,
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!response.ok) throw new ServiceRequestError("http", response.status);
    const parsed = parseServiceStatus(await response.json(), service);
    if (!parsed.ok) throw new ServiceRequestError(parsed.reason);
    return parsed.value;
  } catch (error) {
    if (error instanceof ServiceRequestError) throw error;
    if (timedOut) throw new ServiceRequestError("timeout");
    if (signal?.aborted) throw error;
    if (error instanceof SyntaxError) throw new ServiceRequestError("malformed");
    throw new ServiceRequestError("network");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
