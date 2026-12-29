import { expect, test } from "@playwright/test";
import { BackendProcess } from "./backend-process";
import { expectStream, reconnect } from "./dashboard";
import { origin, ports } from "./servers";

test("shows service failures truthfully and recovers on manual reconnect", async ({ page }) => {
  test.setTimeout(150_000);
  const warehouse = new BackendProcess("sim", ports.flakyWarehouse);
  const panel = page.getByRole("region", { name: "Warehouse", exact: true });
  const responding = panel.getByText("Responding", { exact: true });
  const notResponding = panel.getByText("Not responding", { exact: true });
  try {
    await page.goto(origin(ports.flakyWeb));
    await page.getByRole("button", { name: "Inspect warehouse" }).click();
    await expectStream(page, "supervisor", "Connected");
    await expectStream(page, "warehouse", "Disconnected");

    await reconnect(page, "warehouse").click();
    await expectStream(page, "warehouse", "Disconnected");

    await warehouse.start();
    await reconnect(page, "warehouse").click();
    await expectStream(page, "warehouse", "Connected");
    await expect(responding).toBeVisible();
    await expectStream(page, "supervisor", "Connected");

    await warehouse.stop();
    await expectStream(page, "warehouse", "Disconnected");
    await expect(notResponding).toBeVisible();
    await expect(responding).toHaveCount(0);
    await expectStream(page, "supervisor", "Connected");

    await warehouse.start();
    await reconnect(page, "warehouse").click();
    await expectStream(page, "warehouse", "Connected");

    warehouse.pause();
    await expectStream(page, "warehouse", "Stale");
    await expect(notResponding).toBeVisible();
    await expectStream(page, "supervisor", "Connected");

    await warehouse.stop();
    await reconnect(page, "warehouse").click();
    await expectStream(page, "warehouse", "Disconnected");
    await expect(responding).toHaveCount(0);
  } finally {
    await warehouse.stop();
  }
});

test("shows both services disconnected when the proxy token is rejected", async ({ page }) => {
  await page.goto(origin(ports.rejectedWeb));

  await expectStream(page, "supervisor", "Disconnected");
  await expectStream(page, "warehouse", "Disconnected");
});
