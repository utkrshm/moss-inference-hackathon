import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "@/test/render-app";
import { count } from "@/test/streams";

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
    expect(count()).toBe(0);
  });
});
