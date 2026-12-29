import { HttpResponse, http } from "msw/http";
import { describe, expect, it, vi } from "vitest";
import { errorResponse, statusBody } from "@/test/fixtures";
import { server } from "@/test/server";
import { fetchServiceStatus, REQUEST_TIMEOUT_MS } from "./statusRequest";

const supervisorStatus = "/supervisor/api/status";
const warehouseStatus = "/warehouse/api/status";

describe("fetchServiceStatus", () => {
  it("returns the validated status without sending credentials from the browser", async () => {
    const body = statusBody("warehouse");
    server.use(
      http.get(warehouseStatus, ({ request }) => {
        expect(request.headers.get("authorization")).toBeNull();
        return HttpResponse.json(body);
      }),
    );

    await expect(fetchServiceStatus("warehouse")).resolves.toEqual(body);
  });

  it("reports a rejected token as an http failure", async () => {
    server.use(http.get(supervisorStatus, () => errorResponse(401, "unauthorized")));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({
      kind: "http",
      status: 401,
      message: "Status request was rejected (HTTP 401).",
    });
  });

  it("reports other statuses with their code", async () => {
    server.use(http.get(supervisorStatus, () => new HttpResponse(null, { status: 502 })));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({
      kind: "http",
      status: 502,
      message: "Status request failed (HTTP 502).",
    });
  });

  it("reports a transport failure as a network error", async () => {
    server.use(http.get(supervisorStatus, () => HttpResponse.error()));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({ kind: "network" });
  });

  it("rejects a body that is not JSON", async () => {
    server.use(http.get(supervisorStatus, () => HttpResponse.html("<html>")));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({ kind: "malformed" });
  });

  it.each([
    ["a live mode", { mode: "live" }],
    ["a blank version", { version: "  " }],
  ])("rejects a status with %s", async (_label, overrides) => {
    const body = { ...statusBody("supervisor"), ...overrides };
    server.use(http.get(supervisorStatus, () => HttpResponse.json(body)));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({ kind: "malformed" });
  });

  it("rejects a status that names the other service", async () => {
    server.use(http.get(supervisorStatus, () => HttpResponse.json(statusBody("warehouse"))));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({ kind: "mismatch" });
  });

  it("aborts and reports a timeout when the service never answers", async () => {
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(AbortSignal.abort(new DOMException("timed out", "TimeoutError")));

    await expect(fetchServiceStatus("warehouse")).rejects.toMatchObject({ kind: "timeout" });
    expect(timeout).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
  });

  it("propagates cancellation from the caller instead of calling it a failure", async () => {
    const controller = new AbortController();
    const reached = vi.fn();
    server.use(
      http.get(warehouseStatus, ({ request }) => {
        reached();
        return new Promise<Response>((resolve) => {
          request.signal.addEventListener("abort", () => resolve(HttpResponse.error()), {
            once: true,
          });
        });
      }),
    );

    const pending = fetchServiceStatus("warehouse", controller.signal);
    await vi.waitFor(() => expect(reached).toHaveBeenCalledOnce());
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("does not start a request when the caller already cancelled", async () => {
    const handler = vi.fn(() => HttpResponse.json(statusBody("warehouse")));
    server.use(http.get(warehouseStatus, handler));
    const controller = new AbortController();
    controller.abort();

    await expect(fetchServiceStatus("warehouse", controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(handler).not.toHaveBeenCalled();
  });
});
