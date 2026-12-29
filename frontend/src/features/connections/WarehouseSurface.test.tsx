import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { STREAM_STATES } from "./streamStates";
import { WarehouseSurface } from "./WarehouseSurface";

function renderSurface(stream: Parameters<typeof WarehouseSurface>[0]["stream"]) {
  render(<WarehouseSurface stream={stream} />);
  return screen.getByRole("region", { name: "Floor plan" });
}

describe("WarehouseSurface", () => {
  it("shows an empty floor plan and says the simulator is not built", () => {
    const surface = renderSurface("connected");

    expect(
      within(surface).getByRole("img", { name: "Empty floor plan, 40 by 24 cells" }),
    ).toBeInTheDocument();
    expect(
      within(surface).getByText("The warehouse simulator is not built yet."),
    ).toBeInTheDocument();
    expect(
      within(surface).getByText(/no robots, stations or incidents to show/),
    ).toBeInTheDocument();
  });

  it.each([
    ["connecting", STREAM_STATES.connecting.label],
    ["connected", STREAM_STATES.connected.label],
    ["stale", STREAM_STATES.stale.label],
    ["disconnected", STREAM_STATES.disconnected.label],
  ] as const)("shows the warehouse stream as %s without announcing it twice", (stream, text) => {
    const surface = renderSurface(stream);

    expect(within(surface).getByText(text)).toBeInTheDocument();
    expect(within(surface).queryByRole("status")).not.toBeInTheDocument();
  });

  it.each(["stale", "disconnected"] as const)(
    "warns when the %s warehouse link is not live",
    (stream) => {
      const surface = renderSurface(stream);

      expect(
        within(surface).getByText("This plan is not receiving live data from the warehouse."),
      ).toBeInTheDocument();
    },
  );

  it("does not warn while the warehouse link is live", () => {
    const surface = renderSurface("connected");

    expect(
      within(surface).queryByText("This plan is not receiving live data from the warehouse."),
    ).not.toBeInTheDocument();
  });
});
