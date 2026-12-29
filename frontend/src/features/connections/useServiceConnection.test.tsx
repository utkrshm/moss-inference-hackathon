import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { type ReactNode, StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  errorResponse,
  healthyBackend,
  jsonResponse,
  statusBody,
  statusMessage,
  stubFetch,
} from "@/test/fake-backend";
import { FakeWebSocket } from "@/test/fake-websocket";
import type { ServiceName } from "./services";
import { STALE_AFTER_MS } from "./statusStream";
import { useServiceConnection } from "./useServiceConnection";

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

const socketPath = (service: ServiceName) => `/${service}/ws`;

beforeEach(() => {
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

describe("useServiceConnection", () => {
  it("does not look connected just because the HTTP snapshot is healthy", async () => {
    healthyBackend();
    const { result } = setup();

    await waitFor(() => expect(result.current.health).toBe("ok"));

    expect(result.current.stream).toBe("connecting");
    expect(result.current.version).toBe("0.1.0");
    expect(result.current.lastMessageAt).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("is connected only after a valid message for this service", async () => {
    healthyBackend();
    const { result } = setup("warehouse");
    await waitFor(() => expect(result.current.health).toBe("ok"));

    act(() => FakeWebSocket.live(socketPath("warehouse")).receive(statusMessage("warehouse")));

    expect(result.current).toMatchObject({
      service: "warehouse",
      stream: "connected",
      version: "0.1.0",
      error: null,
    });
    expect(result.current.lastMessageAt).toBeGreaterThan(0);
  });

  it("disconnects with a reason on a message for another service", async () => {
    healthyBackend();
    const { result } = setup("warehouse");
    await waitFor(() => expect(result.current.health).toBe("ok"));

    act(() => FakeWebSocket.live(socketPath("warehouse")).receive(statusMessage("supervisor")));

    expect(result.current.stream).toBe("disconnected");
    expect(result.current.error).toBe("Received a status message for another service.");
  });

  it("keeps the stream disconnected when the HTTP snapshot is healthy", async () => {
    healthyBackend();
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("ok"));

    act(() => FakeWebSocket.live(socketPath("supervisor")).serverClose());

    expect(result.current.health).toBe("ok");
    expect(result.current.stream).toBe("disconnected");
    expect(result.current.error).toBe("Could not open the status stream.");
  });

  it("reports a failed HTTP check beside a connected stream", async () => {
    stubFetch(() => errorResponse(401, "unauthorized"));
    const { result } = setup();

    act(() => FakeWebSocket.live(socketPath("supervisor")).receive(statusMessage("supervisor")));
    await waitFor(() => expect(result.current.health).toBe("failed"));

    expect(result.current.stream).toBe("connected");
    expect(result.current.error).toBe("Status request was rejected (HTTP 401).");
    expect(result.current.version).toBe("0.1.0");
  });

  it("prefers the stream failure over the HTTP failure in the error text", async () => {
    stubFetch(() => errorResponse(500, "internal_error"));
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("failed"));

    act(() => FakeWebSocket.live(socketPath("supervisor")).fail());

    expect(result.current.error).toBe("Could not open the status stream.");
    expect(result.current.version).toBeNull();
  });

  it("goes stale when heartbeats stop", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    healthyBackend();
    const { result } = setup();
    await act(() => vi.advanceTimersByTimeAsync(0));

    act(() => FakeWebSocket.live(socketPath("supervisor")).receive(statusMessage("supervisor")));
    await act(() => vi.advanceTimersByTimeAsync(STALE_AFTER_MS));

    expect(result.current.stream).toBe("stale");
    expect(result.current.error).toBe("No status message for 4 seconds.");
    expect(result.current.lastMessageAt).not.toBeNull();
  });

  it("retry opens a new socket and re-checks HTTP, and a failed re-check is not shown as ok", async () => {
    let calls = 0;
    const fetchMock = stubFetch(() =>
      ++calls === 1 ? jsonResponse(statusBody("supervisor")) : errorResponse(500, "internal_error"),
    );
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("ok"));
    act(() => FakeWebSocket.live(socketPath("supervisor")).serverClose());
    const socketsBefore = FakeWebSocket.instances.length;
    const fetchesBefore = fetchMock.mock.calls.length;

    act(() => result.current.retry());

    expect(result.current.stream).toBe("connecting");
    expect(FakeWebSocket.instances.length).toBe(socketsBefore + 1);
    await waitFor(() => expect(result.current.health).toBe("failed"));
    expect(fetchMock.mock.calls.length).toBe(fetchesBefore + 1);

    act(() => FakeWebSocket.live(socketPath("supervisor")).receive(statusMessage("supervisor")));
    expect(result.current.stream).toBe("connected");
    expect(result.current.health).toBe("failed");
    expect(result.current.error).toBe("Status request failed (HTTP 500).");
  });

  it("re-checks HTTP once when the stream ends, so a stopped process stops looking healthy", async () => {
    let calls = 0;
    const fetchMock = stubFetch(() =>
      ++calls === 1
        ? jsonResponse(statusBody("supervisor", { version: "9.9.9" }))
        : Promise.reject(new TypeError("Failed to fetch")),
    );
    const { result } = setup();
    act(() => FakeWebSocket.live(socketPath("supervisor")).receive(statusMessage("supervisor")));
    await waitFor(() => expect(result.current.health).toBe("ok"));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => FakeWebSocket.live(socketPath("supervisor")).serverClose());

    await waitFor(() => expect(result.current.health).toBe("failed"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.stream).toBe("disconnected");
    expect(result.current.version).toBeNull();
  });

  it("does not re-check HTTP while the stream stays connected", async () => {
    const fetchMock = healthyBackend();
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("ok"));

    act(() => FakeWebSocket.live(socketPath("supervisor")).receive(statusMessage("supervisor")));
    act(() => FakeWebSocket.live(socketPath("supervisor")).receive(statusMessage("supervisor", 1)));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not double the first request when the stream fails while it is in flight", async () => {
    let release: (response: Response) => void = () => undefined;
    const fetchMock = stubFetch(() => new Promise<Response>((resolve) => (release = resolve)));
    const { result } = setup();

    act(() => FakeWebSocket.live(socketPath("supervisor")).serverClose());
    release(jsonResponse(statusBody("supervisor")));

    await waitFor(() => expect(result.current.health).toBe("ok"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows the version from the HTTP check when the stream is down but the service answers", async () => {
    healthyBackend();
    const { result } = setup();
    await waitFor(() => expect(result.current.health).toBe("ok"));

    act(() => FakeWebSocket.live(socketPath("supervisor")).serverClose());
    await waitFor(() => expect(result.current.health).toBe("ok"));

    expect(result.current.stream).toBe("disconnected");
    expect(result.current.version).toBe("0.1.0");
  });

  it("leaves exactly one live socket under StrictMode and closes it on unmount", async () => {
    healthyBackend();
    const { unmount } = render(
      <StrictMode>
        <QueryClientProvider client={new QueryClient()}>
          <Host />
        </QueryClientProvider>
      </StrictMode>,
    );
    await screen.findByText("connecting");

    expect(FakeWebSocket.instances.length).toBeGreaterThan(1);
    expect(FakeWebSocket.liveSockets()).toHaveLength(1);

    unmount();
    expect(FakeWebSocket.liveSockets()).toHaveLength(0);
  });
});
