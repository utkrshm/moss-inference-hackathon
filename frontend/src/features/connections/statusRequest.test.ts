import { describe, expect, it, vi } from "vitest";
import { errorResponse, jsonResponse, statusBody, stubFetch } from "@/test/fake-backend";
import { fetchServiceStatus, REQUEST_TIMEOUT_MS } from "./statusRequest";

describe("fetchServiceStatus", () => {
  it("returns the validated status without sending credentials from the browser", async () => {
    const fetchMock = stubFetch(() => jsonResponse(statusBody("warehouse")));

    await expect(fetchServiceStatus("warehouse")).resolves.toEqual(statusBody("warehouse"));

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/warehouse/api/status");
    expect(JSON.stringify(init.headers).toLowerCase()).not.toContain("authorization");
  });

  it("reports a rejected token as an http failure", async () => {
    stubFetch(() => errorResponse(401, "unauthorized"));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({
      kind: "http",
      status: 401,
      message: "Status request was rejected (HTTP 401).",
    });
  });

  it("reports other statuses with their code", async () => {
    stubFetch(() => new Response("", { status: 502 }));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({
      kind: "http",
      message: "Status request failed (HTTP 502).",
    });
  });

  it("reports a transport failure as a network error", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({ kind: "network" });
  });

  it("rejects a body that is not JSON", async () => {
    stubFetch(() => new Response("<html>", { status: 200 }));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({ kind: "malformed" });
  });

  it("rejects a body that does not match the status contract", async () => {
    stubFetch(() => jsonResponse(statusBody("supervisor", { mode: "live" })));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({ kind: "malformed" });
  });

  it("rejects a status that names the other service", async () => {
    stubFetch(() => jsonResponse(statusBody("warehouse")));
    await expect(fetchServiceStatus("supervisor")).rejects.toMatchObject({ kind: "mismatch" });
  });

  it("aborts and reports a timeout when the service never answers", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("x", "AbortError")));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const assertion = expect(fetchServiceStatus("warehouse")).rejects.toMatchObject({
      kind: "timeout",
    });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await assertion;
  });

  it("propagates cancellation from the caller instead of calling it a failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("x", "AbortError")),
            );
          }),
      ),
    );
    const controller = new AbortController();
    const pending = fetchServiceStatus("warehouse", controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("does not start a request when the caller already cancelled", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        if (init.signal?.aborted) throw new DOMException("x", "AbortError");
        return jsonResponse(statusBody("warehouse"));
      }),
    );
    const controller = new AbortController();
    controller.abort();
    await expect(fetchServiceStatus("warehouse", controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});
