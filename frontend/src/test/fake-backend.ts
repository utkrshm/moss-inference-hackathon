import { vi } from "vitest";
import type { ServiceName } from "@/features/connections/services";

export function statusBody(service: ServiceName, overrides: Record<string, unknown> = {}) {
  return { service, status: "ok", mode: "scaffold", version: "0.1.0", ...overrides };
}

export function statusMessage(service: ServiceName, seq = 0) {
  return { type: "service.status", seq, payload: statusBody(service) };
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function errorResponse(status: number, code: string) {
  return jsonResponse({ error: { code, message: "safe text", details: [] } }, status);
}

type Handler = (path: string) => Response | Promise<Response>;

export function stubFetch(handler: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => handler(String(input)));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function healthyBackend() {
  return stubFetch((path) => {
    const service = path.startsWith("/supervisor") ? "supervisor" : "warehouse";
    return jsonResponse(statusBody(service));
  });
}
