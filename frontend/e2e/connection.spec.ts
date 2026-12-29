import { expect, test } from "@playwright/test";
import { expectStream, reconnect } from "./dashboard";
import { ports, token } from "./servers";

test("connects to both real processes independently", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: "FLEET" })).toBeVisible();
  await expectStream(page, "supervisor", "Connected");
  await expectStream(page, "warehouse", "Connected");
});

test("browser traffic carries no credentials while the proxy authenticates for it", async ({
  page,
  request,
}) => {
  const requests: { url: string; authorization: string | undefined }[] = [];
  const scripts: Promise<string>[] = [];
  page.on("request", (req) => {
    requests.push({ url: req.url(), authorization: req.headers().authorization });
  });
  page.on("response", (response) => {
    if (response.request().resourceType() === "script") scripts.push(response.text());
  });

  await page.goto("/");
  await expectStream(page, "supervisor", "Connected");
  await expectStream(page, "warehouse", "Connected");

  expect(requests.length).toBeGreaterThan(0);
  for (const entry of requests) {
    expect(entry.authorization).toBeUndefined();
    expect(entry.url).not.toContain(token);
  }
  for (const body of await Promise.all(scripts)) expect(body).not.toContain(token);

  const proxied = await page.evaluate(async () => {
    const response = await fetch("/supervisor/api/status");
    return { status: response.status, body: await response.json() };
  });
  expect(proxied.status).toBe(200);
  expect(proxied.body).toMatchObject({ service: "supervisor", status: "ok", mode: "scaffold" });

  const direct = await request.get(`http://127.0.0.1:${ports.supervisor}/api/status`);
  expect(direct.status()).toBe(401);
});

test("a keyboard user can reconnect a service", async ({ page }) => {
  await page.goto("/");
  await expectStream(page, "supervisor", "Connected");

  const button = reconnect(page, "supervisor");
  for (
    let presses = 0;
    presses < 30 && !(await button.evaluate((el) => el === document.activeElement));
    presses++
  ) {
    await page.keyboard.press("Tab");
  }
  await expect(button).toBeFocused();

  const socket = page.waitForEvent("websocket", (ws) => ws.url().endsWith("/supervisor/ws"));
  await page.keyboard.press("Enter");
  await socket;

  await expectStream(page, "supervisor", "Connected");
});

test("fits a 320px wide screen without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expectStream(page, "supervisor", "Connected");
  await expectStream(page, "warehouse", "Connected");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
