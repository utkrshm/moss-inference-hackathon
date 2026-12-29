import { describe, expect, it } from "vitest";
import { parseServiceStatus, parseStatusMessage } from "./status";

const status = { service: "warehouse", status: "ok", mode: "scaffold", version: "0.1.0" };
const message = { type: "service.status", seq: 3, payload: status };

describe("parseServiceStatus", () => {
  it("accepts the documented status for the expected service", () => {
    expect(parseServiceStatus(status, "warehouse")).toEqual({ ok: true, value: status });
  });

  it("flags a valid status that belongs to another service", () => {
    expect(parseServiceStatus(status, "supervisor")).toEqual({ ok: false, reason: "mismatch" });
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
  ])("rejects %s", (_label, value) => {
    expect(parseServiceStatus(value, "warehouse")).toEqual({ ok: false, reason: "malformed" });
  });
});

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
});
