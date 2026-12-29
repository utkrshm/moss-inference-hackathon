import {
  type getStatusResponse,
  getStatus as getSupervisorStatus,
} from "@/generated/supervisor/api";
import { ServiceStatus } from "@/generated/supervisor/model";
import { getStatus as getWarehouseStatus } from "@/generated/warehouse/api";
import type { ServiceName } from "./services";

const STATUS_REQUESTS: Record<ServiceName, typeof getSupervisorStatus> = {
  supervisor: getSupervisorStatus,
  warehouse: getWarehouseStatus,
};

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
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: getStatusResponse;
  try {
    response = await STATUS_REQUESTS[service]({
      signal: requestSignal,
      cache: "no-store",
      headers: { accept: "application/json" },
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.aborted) throw new ServiceRequestError("timeout");
    if (error instanceof SyntaxError) throw new ServiceRequestError("malformed");
    throw new ServiceRequestError("network");
  }

  if (response.status !== 200) throw new ServiceRequestError("http", response.status);
  const parsed = ServiceStatus.safeParse(response.data);
  if (!parsed.success) throw new ServiceRequestError("malformed");
  if (parsed.data.service !== service) throw new ServiceRequestError("mismatch");
  return parsed.data;
}
