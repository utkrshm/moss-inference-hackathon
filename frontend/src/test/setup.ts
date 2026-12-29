import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { FakeWebSocket } from "./fake-websocket";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  FakeWebSocket.reset();
});
