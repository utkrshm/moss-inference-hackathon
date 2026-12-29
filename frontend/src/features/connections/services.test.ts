import { describe, expect, it } from "vitest";
import { isServiceName, statusPath, streamPath } from "./services";

describe("services", () => {
  it("builds status and stream paths from the prefix", () => {
    expect(statusPath("supervisor")).toBe("/supervisor/api/status");
    expect(streamPath("warehouse")).toBe("/warehouse/ws");
  });

  it("recognises only listed service names", () => {
    expect(isServiceName("warehouse")).toBe(true);
    expect(isServiceName("gateway")).toBe(false);
    expect(isServiceName(undefined)).toBe(false);
  });
});
