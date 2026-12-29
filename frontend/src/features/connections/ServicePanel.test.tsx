import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ServicePanel } from "./ServicePanel";
import { HEALTH_LABELS, STREAM_STATES } from "./streamStates";
import type { ServiceConnection } from "./useServiceConnection";

const NOW = Date.UTC(2026, 11, 29, 9, 30, 5);

function connection(overrides: Partial<ServiceConnection> = {}): ServiceConnection {
  return {
    service: "supervisor",
    health: "ok",
    stream: "connected",
    version: "0.1.0",
    lastMessageAt: NOW,
    error: null,
    retry: vi.fn(),
    ...overrides,
  };
}

function renderPanel(conn: ServiceConnection, { selected = true, onSelect = vi.fn() } = {}) {
  const view = render(<ServicePanel connection={conn} selected={selected} onSelect={onSelect} />);
  const name = conn.service === "supervisor" ? "Supervisor" : "Warehouse";
  return { ...view, region: screen.getByRole("region", { name }), onSelect };
}

describe("ServicePanel", () => {
  it.each([
    ["connecting", STREAM_STATES.connecting.label],
    ["connected", STREAM_STATES.connected.label],
    ["stale", STREAM_STATES.stale.label],
    ["disconnected", STREAM_STATES.disconnected.label],
  ] as const)("announces the %s stream as %s", (stream, text) => {
    const { region } = renderPanel(connection({ stream }));

    const status = within(region).getByRole("status");
    expect(status.textContent).toBe(text);
    expect(status).toHaveAttribute("aria-live", "polite");
  });

  it("shows health, version and the last message time for the selected service", () => {
    const { region } = renderPanel(connection());

    expect(within(region).getByText(HEALTH_LABELS.ok)).toBeInTheDocument();
    expect(within(region).getByText("Receiving status messages")).toBeInTheDocument();
    expect(within(region).getByText("0.1.0")).toBeInTheDocument();
    expect(within(region).getByText(/\d{1,2}:\d{2}:\d{2}/)).toHaveAttribute(
      "datetime",
      new Date(NOW).toISOString(),
    );
    expect(
      within(region).getByText("Nothing to do. The supervisor process is running."),
    ).toBeInTheDocument();
  });

  it("shows placeholders before the first message arrives", () => {
    const { region } = renderPanel(
      connection({ stream: "connecting", health: "checking", version: null, lastMessageAt: null }),
    );

    expect(within(region).getByText("Checking")).toBeInTheDocument();
    expect(within(region).getByText("Unknown")).toBeInTheDocument();
    expect(within(region).getByText("No message yet")).toBeInTheDocument();
    expect(
      within(region).getByText(
        "Wait a few seconds. If it does not connect, check that the supervisor process is running.",
      ),
    ).toBeInTheDocument();
  });

  it("explains a lost connection with its reason and what to do next", () => {
    const { region } = renderPanel(
      connection({
        service: "warehouse",
        stream: "disconnected",
        health: "failed",
        error: "The warehouse closed the connection",
      }),
    );

    expect(within(region).getByText("Not responding")).toBeInTheDocument();
    expect(within(region).getByText("The warehouse closed the connection")).toBeInTheDocument();
    expect(
      within(region).getByText(
        "Check that the warehouse process is running, then select Reconnect.",
      ),
    ).toBeInTheDocument();
  });

  it("tells the operator what to do when messages stop", () => {
    const { region } = renderPanel(connection({ stream: "stale", error: "No message for 5 s" }));

    expect(within(region).getByText("Messages stopped arriving")).toBeInTheDocument();
    expect(within(region).getByText("No message for 5 s")).toBeInTheDocument();
    expect(
      within(region).getByText(
        "Select Reconnect. If it stays stale, restart the supervisor process.",
      ),
    ).toBeInTheDocument();
  });

  it("flags a failed status check even while the stream is live", () => {
    const { region } = renderPanel(connection({ health: "failed", error: "Status check failed" }));

    expect(within(region).getByRole("status").textContent).toBe(STREAM_STATES.connected.label);
    expect(
      within(region).getByText(
        "The live stream works but the status check failed. Select Reconnect to check again.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps details hidden until the service is inspected", () => {
    const { region } = renderPanel(connection(), { selected: false });

    expect(within(region).queryByText(HEALTH_LABELS.ok)).not.toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Inspect supervisor" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("marks the inspected service as pressed", () => {
    const { region } = renderPanel(connection(), { selected: true });

    expect(within(region).getByRole("button", { name: "Inspect supervisor" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("reconnects the service it belongs to", async () => {
    const user = userEvent.setup();
    const conn = connection({ service: "warehouse", stream: "disconnected" });
    renderPanel(conn);

    await user.click(screen.getByRole("button", { name: "Reconnect warehouse" }));

    expect(conn.retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Reconnect supervisor" })).not.toBeInTheDocument();
  });

  it("can be inspected from the keyboard", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderPanel(connection(), { selected: false });

    await user.tab();
    expect(screen.getByRole("button", { name: "Inspect supervisor" })).toHaveFocus();

    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("does not re-announce the status on every heartbeat", () => {
    const onSelect = vi.fn();
    const first = connection();
    const { rerender, region } = renderPanel(first, { onSelect });
    const status = within(region).getByRole("status");

    rerender(
      <ServicePanel
        connection={{ ...first, lastMessageAt: NOW + 1000 }}
        selected
        onSelect={onSelect}
      />,
    );
    expect(within(region).getByRole("status")).toBe(status);
    expect(status.textContent).toBe(STREAM_STATES.connected.label);

    rerender(
      <ServicePanel connection={{ ...first, stream: "stale" }} selected onSelect={onSelect} />,
    );
    expect(status.textContent).toBe(STREAM_STATES.stale.label);
  });
});
