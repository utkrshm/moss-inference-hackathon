import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { server } from "./server";
import { resetStreams } from "./streams";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));

afterEach(() => {
  cleanup();
  resetStreams();
  server.resetHandlers();
  vi.useRealTimers();
});

afterAll(() => server.close());
