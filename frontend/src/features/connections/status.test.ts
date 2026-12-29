import { describe, expect, it } from "vitest";
import { statusMessage } from "@/test/fixtures";
import { parseStatusMessage } from "./status";

const message = statusMessage("warehouse", 3);
const status = message.payload;

describe("parseStatusMessage", () => {
  it("parses a valid heartbeat", () => {
    expect(parseStatusMessage(JSON.stringify(message), "warehouse")).toEqual({
      ok: true,
      value: message,
    });
  });

  it("accepts a zero sequence number", () => {
    const result = parseStatusMessage(JSON.stringify({ ...message, seq: 0 }), "warehouse");
    expect(result.ok).toBe(true);
  });

  it("reports a payload for another service as a mismatch", () => {
    expect(parseStatusMessage(JSON.stringify(message), "supervisor")).toEqual({
      ok: false,
      reason: "mismatch",
    });
  });

  it.each([
    ["binary data", new ArrayBuffer(2)],
    ["invalid JSON", "{nope"],
    ["a JSON array", "[]"],
    ["another message type", JSON.stringify({ ...message, type: "robot.moved" })],
    ["a negative seq", JSON.stringify({ ...message, seq: -1 })],
    ["a fractional seq", JSON.stringify({ ...message, seq: 1.5 })],
    ["a string seq", JSON.stringify({ ...message, seq: "1" })],
    ["a missing payload", JSON.stringify({ type: "service.status", seq: 1 })],
    ["a malformed payload", JSON.stringify({ ...message, payload: { service: "warehouse" } })],
  ])("rejects %s", (_label, raw) => {
    expect(parseStatusMessage(raw, "warehouse")).toEqual({ ok: false, reason: "malformed" });
  });

  it.each([
    ["null", null],
    ["an array", [status]],
    ["a string", "ok"],
    ["an unknown service", { ...status, service: "gateway" }],
    ["a degraded status", { ...status, status: "degraded" }],
    ["a live mode", { ...status, mode: "live" }],
    ["a missing version", { ...status, version: undefined }],
    ["a blank version", { ...status, version: "  " }],
    ["a numeric version", { ...status, version: 1 }],
  ])("rejects a payload with %s", (_label, payload) => {
    expect(parseStatusMessage(JSON.stringify({ ...message, payload }), "warehouse")).toEqual({
      ok: false,
      reason: "malformed",
    });
  });
});
