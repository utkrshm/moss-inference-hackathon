import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { statusMessage } from "@/test/fake-backend";
import { FakeWebSocket } from "@/test/fake-websocket";
import {
  CONNECT_TIMEOUT_MS,
  openStatusStream,
  STALE_AFTER_MS,
  type StreamUpdate,
  streamUrl,
} from "./statusStream";

describe("streamUrl", () => {
  it("follows the page scheme and never carries a query string", () => {
    expect(streamUrl("supervisor", "http://localhost:5173/some/page?x=1")).toBe(
      "ws://localhost:5173/supervisor/ws",
    );
    expect(streamUrl("warehouse", "https://fleet.test/")).toBe("wss://fleet.test/warehouse/ws");
  });
});

describe("openStatusStream", () => {
  let updates: StreamUpdate[];
  const record = (update: StreamUpdate) => updates.push(update);
  const last = () => updates.at(-1);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    vi.stubGlobal("WebSocket", FakeWebSocket);
    updates = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is connecting, not connected, until a valid status message arrives", () => {
    openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    expect(last()).toEqual({ state: "connecting" });

    socket.open();
    expect(last()).toEqual({ state: "connecting" });

    socket.receive(statusMessage("warehouse"));
    expect(last()).toEqual({ state: "connected", version: "0.1.0", lastMessageAt: 1_000_000 });
  });

  it("disconnects and closes the socket when no message arrives in time", () => {
    openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    socket.open();

    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS);

    expect(last()).toEqual({
      state: "disconnected",
      error: "Timed out waiting for the first status message.",
      lastMessageAt: null,
    });
    expect(socket.closeCalls).toBe(1);
  });

  it("goes stale when heartbeats stop and keeps the last message time", () => {
    openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    socket.receive(statusMessage("warehouse"));

    vi.advanceTimersByTime(STALE_AFTER_MS - 1);
    expect(last()?.state).toBe("connected");
    vi.advanceTimersByTime(1);

    expect(last()).toEqual({
      state: "stale",
      error: "No status message for 4 seconds.",
      lastMessageAt: 1_000_000,
    });
    expect(socket.closeCalls).toBe(1);
  });

  it("stays connected while heartbeats keep arriving", () => {
    openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    for (let seq = 0; seq < 5; seq++) {
      socket.receive(statusMessage("warehouse", seq));
      vi.advanceTimersByTime(STALE_AFTER_MS - 500);
    }
    expect(last()?.state).toBe("connected");
  });

  it("rejects a message for the other service", () => {
    openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    socket.receive(statusMessage("supervisor"));
    expect(last()).toMatchObject({
      state: "disconnected",
      error: "Received a status message for another service.",
    });
    expect(socket.closeCalls).toBe(1);
  });

  it.each([
    ["invalid JSON", "{"],
    ["a wrong shape", { type: "service.status", seq: -1, payload: {} }],
  ])("rejects %s and drops the connection", (_label, data) => {
    openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    socket.receive(statusMessage("warehouse"));
    socket.receive(data);
    expect(last()).toMatchObject({
      state: "disconnected",
      error: "Received an invalid status message.",
      lastMessageAt: 1_000_000,
    });
    expect(socket.closeCalls).toBe(1);
  });

  it("rejects binary frames", () => {
    openStatusStream("warehouse", record);
    FakeWebSocket.live("/warehouse/ws").receiveBinary();
    expect(last()).toMatchObject({ state: "disconnected" });
  });

  it("distinguishes failing to open from closing after a connection", () => {
    openStatusStream("warehouse", record);
    FakeWebSocket.live("/warehouse/ws").serverClose();
    expect(last()).toMatchObject({
      state: "disconnected",
      error: "Could not open the status stream.",
    });

    updates = [];
    openStatusStream("supervisor", record);
    const socket = FakeWebSocket.live("/supervisor/ws");
    socket.receive(statusMessage("supervisor"));
    socket.serverClose();
    expect(last()).toMatchObject({ state: "disconnected", error: "Status stream closed." });
  });

  it("reports socket errors before and after a connection", () => {
    openStatusStream("warehouse", record);
    FakeWebSocket.live("/warehouse/ws").fail();
    expect(last()).toMatchObject({ error: "Could not open the status stream." });

    updates = [];
    openStatusStream("supervisor", record);
    const socket = FakeWebSocket.live("/supervisor/ws");
    socket.receive(statusMessage("supervisor"));
    socket.fail();
    expect(last()).toMatchObject({ error: "Status stream failed." });
  });

  it("reports one terminal update even if error and close both fire", () => {
    openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    socket.fail();
    socket.serverClose();
    expect(updates.filter((update) => update.state === "disconnected")).toHaveLength(1);
  });

  it("stops everything and stays silent after the caller disposes it", () => {
    const dispose = openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    socket.receive(statusMessage("warehouse"));
    const seen = updates.length;

    dispose();
    dispose();
    socket.receive(statusMessage("warehouse"));
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS + STALE_AFTER_MS);

    expect(updates).toHaveLength(seen);
    expect(socket.closeCalls).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not close a socket that already closed itself", () => {
    const dispose = openStatusStream("warehouse", record);
    const socket = FakeWebSocket.live("/warehouse/ws");
    socket.serverClose();
    dispose();
    expect(socket.closeCalls).toBe(0);
  });
});
