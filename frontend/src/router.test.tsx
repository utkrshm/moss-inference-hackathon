import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { healthyBackend } from "@/test/fake-backend";
import { FakeWebSocket } from "@/test/fake-websocket";
import { renderApp } from "@/test/render-app";

beforeEach(() => {
  vi.stubGlobal("WebSocket", FakeWebSocket);
  healthyBackend();
});

describe("routes", () => {
  it("serves the dashboard at the root", async () => {
    renderApp("/");

    expect(await screen.findByRole("heading", { level: 1, name: "FLEET" })).toBeInTheDocument();
  });

  it("renders a not-found page with a way back and opens no connections", async () => {
    renderApp("/nowhere");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to FLEET" })).toHaveAttribute("href", "/");
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
});
