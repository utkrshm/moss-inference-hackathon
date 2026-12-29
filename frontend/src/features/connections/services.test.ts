import { describe, expect, it } from "vitest";
import { streamPath } from "./services";

describe("services", () => {
  it("builds the stream path from the service prefix", () => {
    expect(streamPath("supervisor")).toBe("/supervisor/ws");
    expect(streamPath("warehouse")).toBe("/warehouse/ws");
  });
});
