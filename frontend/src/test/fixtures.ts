import { HttpResponse } from "msw/http";
import type { ServiceName } from "@/features/connections/services";
import { ErrorResponse, ServiceStatus, ServiceStatusMessage } from "@/generated/supervisor/model";

export function statusBody(service: ServiceName, overrides: Partial<ServiceStatus> = {}) {
  return ServiceStatus.parse({
    service,
    status: "ok",
    mode: "scaffold",
    version: "0.1.0",
    ...overrides,
  });
}

export function statusMessage(service: ServiceName, seq = 0) {
  return ServiceStatusMessage.parse({ type: "service.status", seq, payload: statusBody(service) });
}

export function errorResponse(status: number, code: string) {
  const body = ErrorResponse.parse({ error: { code, message: "safe text", details: [] } });
  return HttpResponse.json(body, { status });
}
