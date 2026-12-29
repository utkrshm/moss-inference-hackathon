import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { healthyBackend, statusMessage } from "@/test/fake-backend";
import { FakeWebSocket } from "@/test/fake-websocket";
import { renderApp } from "@/test/render-app";
import type { ServiceName } from "./services";
import { STREAM_STATES } from "./streamStates";
import { useUiStore } from "./uiStore";

const region = (name: string) => screen.getByRole("region", { name });

function connect(service: ServiceName) {
  act(() => {
    const socket = FakeWebSocket.live(`/${service}/ws`);
    socket.open();
    socket.receive(statusMessage(service));
  });
}

async function expectStatus(name: string, text: string) {
  expect(await within(region(name)).findByText(text, { selector: "[role=status]" })).toBeVisible();
}

beforeEach(() => {
  vi.stubGlobal("WebSocket", FakeWebSocket);
  healthyBackend();
  useUiStore.setState(useUiStore.getInitialState());
});

describe("DashboardPage", () => {
  it("shows each service on its own", async () => {
    renderApp();

    expect(await screen.findByRole("heading", { level: 1, name: "FLEET" })).toBeInTheDocument();
    await expectStatus("Supervisor", STREAM_STATES.connecting.label);
    await expectStatus("Warehouse", STREAM_STATES.connecting.label);

    connect("supervisor");

    await expectStatus("Supervisor", STREAM_STATES.connected.label);
    await expectStatus("Warehouse", STREAM_STATES.connecting.label);
  });

  it("reconnects only the service the operator chose", async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("heading", { level: 1, name: "FLEET" });
    connect("supervisor");
    connect("warehouse");
    const supervisorSocket = FakeWebSocket.live("/supervisor/ws");
    const closedSocket = FakeWebSocket.live("/warehouse/ws");

    act(() => closedSocket.serverClose());
    await expectStatus("Warehouse", STREAM_STATES.disconnected.label);
    await expectStatus("Supervisor", STREAM_STATES.connected.label);

    await user.click(screen.getByRole("button", { name: "Reconnect warehouse" }));

    await expectStatus("Warehouse", STREAM_STATES.connecting.label);
    expect(FakeWebSocket.live("/warehouse/ws")).not.toBe(closedSocket);
    expect(FakeWebSocket.live("/supervisor/ws")).toBe(supervisorSocket);
    expect(supervisorSocket.closeCalls).toBe(0);
  });

  it("inspects a service chosen from the keyboard", async () => {
    const user = userEvent.setup();
    renderApp();
    const inspectWarehouse = await screen.findByRole("button", { name: "Inspect warehouse" });
    expect(within(region("Supervisor")).getByText("Next step")).toBeInTheDocument();
    expect(within(region("Warehouse")).queryByText("Next step")).not.toBeInTheDocument();

    for (let presses = 0; presses < 10 && document.activeElement !== inspectWarehouse; presses++) {
      await user.tab();
    }
    expect(inspectWarehouse).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(inspectWarehouse).toHaveAttribute("aria-pressed", "true");
    expect(within(region("Warehouse")).getByText("Next step")).toBeInTheDocument();
    expect(within(region("Supervisor")).queryByText("Next step")).not.toBeInTheDocument();
  });

  it("warns on the floor plan when the warehouse link is lost", async () => {
    renderApp();
    await screen.findByRole("heading", { level: 1, name: "FLEET" });
    connect("warehouse");
    const plan = region("Floor plan");
    const warning = "This plan is not receiving live data from the warehouse.";
    expect(within(plan).queryByText(warning)).not.toBeInTheDocument();

    act(() => FakeWebSocket.live("/warehouse/ws").serverClose());

    expect(await within(plan).findByText(warning)).toBeInTheDocument();
  });
});
