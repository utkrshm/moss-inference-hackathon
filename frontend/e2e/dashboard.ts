import { expect, type Page } from "@playwright/test";
import type { ServiceName } from "../src/features/connections/services";
import { SERVICE_BY_NAME } from "../src/features/connections/services";

type StreamState = "Connecting" | "Connected" | "Stale" | "Disconnected";

function region(page: Page, service: ServiceName) {
  return page.getByRole("region", { name: SERVICE_BY_NAME[service].label, exact: true });
}

export async function expectStream(page: Page, service: ServiceName, state: StreamState) {
  const exact = new RegExp(`^\\s*${state}\\s*$`);
  await expect(region(page, service).getByRole("status").filter({ hasText: exact })).toBeVisible();
}

export function reconnect(page: Page, service: ServiceName) {
  return page.getByRole("button", { name: `Reconnect ${service}`, exact: true });
}
