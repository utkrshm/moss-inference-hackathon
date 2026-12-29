import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { type ReactNode, StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { getGetStatusUrl } from "@/generated/supervisor/api";
import { errorResponse, statusBody, statusMessage } from "@/test/fixtures";
import { server } from "@/test/server";
import { close, count, live, send } from "@/test/streams";
import type { ServiceName } from "./services";
import { STALE_AFTER_MS } from "./statusStream";
import { useServiceConnection } from "./useServiceConnection";

const supervisorStatus = getGetStatusUrl();

function setup(service: ServiceName = "supervisor") {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useServiceConnection(service), { wrapper });
}

function Host() {
  return <p>{useServiceConnection("supervisor").stream}</p>;
}

async function heartbeat(service: ServiceName, message = statusMessage(service)) {
  await waitFor(() => live(service));
  await act(async () => send(service, message));
}

async function stopStream(service: ServiceName = "supervisor") {
  await waitFor(() => live(service));
  await act(async () => close(service));
}

describe("useServiceConnection", () => {
  it("does not look connected just because the HTTP snapshot is healthy", async () => {
    const { result } = setup();

    await waitFor(() => expect(result.current.health).toBe("ok"));

    expect(result.current.stream).toBe("connecting");
    expect(result.current.version).toBe("0.1.0");
    expect(result.current.lastMessageAt).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("is connected only after a valid message for this service", async () => {
    const { result } = setup("warehouse");
    await waitFor(() => expect(result.current.health).toBe("ok"));

    await heartbeat("warehouse");

    expect(result.current).toMatchObject({
      service: "warehouse",
      stream: "connected",
      version: "0.1.0",
      error: null,
    });
    expect(result.current.lastMessageAt).toBeGreaterThan(0);
  });

  it("disconnects with a reason on a message for another service", async () => {
    const { result } = setup("warehouse");
    await waitFor(() => expect(result.current.health).toBe("ok"));

    await heartbeat("warehouse", statusMessage("supervisor"));

    expect(result.current.stream).toBe("disconnected");
    expect(result.current.error).toBe("Received a status message for another service.");
  });

  it("keeps the stream disconnected when the HTTP snapshot is healthy", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("ok"));

    await stopStream();

    await waitFor(() => expect(result.current.health).toBe("ok"));
    expect(result.current.stream).toBe("disconnected");
    expect(result.current.error).toBe("Could not open the status stream.");
  });

  it("reports a failed HTTP check beside a connected stream", async () => {
    server.use(http.get(supervisorStatus, () => errorResponse(401, "unauthorized")));
    const { result } = setup();

    await heartbeat("supervisor");
    await waitFor(() => expect(result.current.health).toBe("failed"));

    expect(result.current.stream).toBe("connected");
    expect(result.current.error).toBe("Status request was rejected (HTTP 401).");
    expect(result.current.version).toBe("0.1.0");
  });

  it("prefers the stream failure over the HTTP failure in the error text", async () => {
    server.use(http.get(supervisorStatus, () => errorResponse(500, "internal_error")));
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("failed"));

    await stopStream();

    expect(result.current.error).toBe("Could not open the status stream.");
    expect(result.current.version).toBeNull();
  });

  it("goes stale when heartbeats stop", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const { result } = setup();
    await act(() => vi.advanceTimersByTimeAsync(0));

    await act(async () => {
      send("supervisor", statusMessage("supervisor"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(() => vi.advanceTimersByTimeAsync(STALE_AFTER_MS));

    expect(result.current.stream).toBe("stale");
    expect(result.current.error).toBe("No status message for 4 seconds.");
    expect(result.current.lastMessageAt).not.toBeNull();
  });

  it("retry opens a new socket and re-checks HTTP, and a failed re-check is not shown as ok", async () => {
    const request = vi.fn((): Response => HttpResponse.json(statusBody("supervisor")));
    server.use(http.get(supervisorStatus, request));
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("ok"));
    await stopStream();
    await waitFor(() => expect(result.current.health).toBe("ok"));
    const socketsBefore = count();
    const fetchesBefore = request.mock.calls.length;
    request.mockImplementation(() => errorResponse(500, "internal_error"));

    await act(async () => result.current.retry());

    expect(result.current.stream).toBe("connecting");
    await waitFor(() => expect(count()).toBe(socketsBefore + 1));
    await waitFor(() => expect(result.current.health).toBe("failed"));
    expect(request).toHaveBeenCalledTimes(fetchesBefore + 1);

    await heartbeat("supervisor");
    expect(result.current.stream).toBe("connected");
    expect(result.current.health).toBe("failed");
    expect(result.current.error).toBe("Status request failed (HTTP 500).");
  });

  it("re-checks HTTP once when the stream ends, so a stopped process stops looking healthy", async () => {
    const request = vi
      .fn((): Response => HttpResponse.error())
      .mockImplementationOnce(() =>
        HttpResponse.json(statusBody("supervisor", { version: "9.9.9" })),
      );
    server.use(http.get(supervisorStatus, request));
    const { result } = setup();
    await heartbeat("supervisor");
    await waitFor(() => expect(result.current.health).toBe("ok"));
    expect(request).toHaveBeenCalledTimes(1);

    await stopStream();

    await waitFor(() => expect(result.current.health).toBe("failed"));
    expect(request).toHaveBeenCalledTimes(2);
    expect(result.current.stream).toBe("disconnected");
    expect(result.current.version).toBeNull();
  });

  it("does not re-check HTTP while the stream stays connected", async () => {
    const request = vi.fn(() => HttpResponse.json(statusBody("supervisor")));
    server.use(http.get(supervisorStatus, request));
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("ok"));

    await heartbeat("supervisor");
    await heartbeat("supervisor", statusMessage("supervisor", 1));

    expect(request).toHaveBeenCalledTimes(1);
  });

  it("does not double the first request when the stream fails while it is in flight", async () => {
    let release: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const request = vi.fn(() => pending);
    server.use(http.get(supervisorStatus, request));
    const { result } = setup();
    await waitFor(() => expect(request).toHaveBeenCalledOnce());

    await stopStream();
    release(HttpResponse.json(statusBody("supervisor")));

    await waitFor(() => expect(result.current.health).toBe("ok"));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("shows the version from the HTTP check when the stream is down but the service answers", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("ok"));

    await stopStream();
    await waitFor(() => expect(result.current.health).toBe("ok"));

    expect(result.current.stream).toBe("disconnected");
    expect(result.current.version).toBe("0.1.0");
  });

  it("leaves exactly one live socket under StrictMode and closes it on unmount", async () => {
    const { unmount } = render(
      <StrictMode>
        <QueryClientProvider client={new QueryClient()}>
          <Host />
        </QueryClientProvider>
      </StrictMode>,
    );
    await screen.findByText("connecting");

    await waitFor(() => expect(count()).toBeGreaterThan(1));
    expect(count("live")).toBe(1);

    unmount();
    await waitFor(() => expect(count("live")).toBe(0));
  });
});
