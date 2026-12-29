import { beforeEach, describe, expect, it, vi } from "vitest";
import { statusMessage } from "@/test/fixtures";
import { appClosed, close, live, send } from "@/test/streams";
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
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(1_000_000);
    updates = [];
  });

  it("is connecting, not connected, until a valid status message arrives", async () => {
    openStatusStream("warehouse", record);
    expect(last()).toEqual({ state: "connecting" });

    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toEqual({ state: "connecting" });

    send("warehouse", statusMessage("warehouse"));
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toEqual({ state: "connected", version: "0.1.0", lastMessageAt: 1_000_000 });
  });

  it("disconnects and closes the socket when no message arrives in time", async () => {
    openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    const socket = live("warehouse");

    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS);

    expect(last()).toEqual({
      state: "disconnected",
      error: "Timed out waiting for the first status message.",
      lastMessageAt: null,
    });
    expect(appClosed(socket)).toBe(true);
  });

  it("goes stale when heartbeats stop and keeps the last message time", async () => {
    openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    const socket = live("warehouse");
    send("warehouse", statusMessage("warehouse"));
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(STALE_AFTER_MS - 1);
    expect(last()?.state).toBe("connected");
    await vi.advanceTimersByTimeAsync(1);

    expect(last()).toEqual({
      state: "stale",
      error: "No status message for 4 seconds.",
      lastMessageAt: 1_000_000,
    });
    expect(appClosed(socket)).toBe(true);
  });

  it("stays connected while heartbeats keep arriving", async () => {
    openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    for (let seq = 0; seq < 5; seq++) {
      send("warehouse", statusMessage("warehouse", seq));
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(STALE_AFTER_MS - 500);
    }
    expect(last()?.state).toBe("connected");
  });

  it("rejects a message for the other service", async () => {
    openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    const socket = live("warehouse");
    send("warehouse", statusMessage("supervisor"));
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({
      state: "disconnected",
      error: "Received a status message for another service.",
    });
    expect(appClosed(socket)).toBe(true);
  });

  it.each([
    ["invalid JSON", "{"],
    ["a wrong shape", JSON.stringify({ type: "service.status", seq: -1, payload: {} })],
  ])("rejects %s and drops the connection", async (_label, raw) => {
    openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    const socket = live("warehouse");
    send("warehouse", statusMessage("warehouse"));
    await vi.advanceTimersByTimeAsync(0);
    socket.send(raw);
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({
      state: "disconnected",
      error: "Received an invalid status message.",
      lastMessageAt: 1_000_000,
    });
    expect(appClosed(socket)).toBe(true);
  });

  it("rejects binary frames", async () => {
    openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    send("warehouse", new ArrayBuffer(2));
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({ state: "disconnected" });
  });

  it("distinguishes failing to open from closing after a connection", async () => {
    openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    close("warehouse");
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({
      state: "disconnected",
      error: "Could not open the status stream.",
    });

    updates = [];
    openStatusStream("supervisor", record);
    await vi.advanceTimersByTimeAsync(0);
    send("supervisor", statusMessage("supervisor"));
    await vi.advanceTimersByTimeAsync(0);
    close("supervisor");
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toMatchObject({ state: "disconnected", error: "Status stream closed." });
  });

  it("reports one terminal update when a socket closes before the timeout", async () => {
    openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    close("warehouse", 1006);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS);
    expect(updates.filter((update) => update.state === "disconnected")).toHaveLength(1);
  });

  it("stops everything and stays silent after the caller disposes it", async () => {
    const dispose = openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    const socket = live("warehouse");
    send("warehouse", statusMessage("warehouse"));
    await vi.advanceTimersByTimeAsync(0);
    const seen = updates.length;

    dispose();
    dispose();
    socket.send(JSON.stringify(statusMessage("warehouse")));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS + STALE_AFTER_MS);

    expect(updates).toHaveLength(seen);
    expect(appClosed(socket)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not close a socket that already closed itself", async () => {
    const dispose = openStatusStream("warehouse", record);
    await vi.advanceTimersByTimeAsync(0);
    const socket = live("warehouse");
    close("warehouse");
    await vi.advanceTimersByTimeAsync(0);
    dispose();
    expect(appClosed(socket)).toBe(false);
  });
});
