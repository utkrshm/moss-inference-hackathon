import { defineConfig, devices } from "@playwright/test";
import {
  backendCommand,
  backendEnv,
  frontendDir,
  origin,
  ports,
  repoRoot,
  webCommand,
  webEnv,
  wrongToken,
} from "./e2e/servers";

const backend = (name: string, command: "sim" | "supervisor", port: number) => ({
  name,
  command: backendCommand(command, port),
  cwd: repoRoot,
  env: backendEnv(),
  url: `${origin(port)}/healthz`,
  reuseExistingServer: false,
  gracefulShutdown: { signal: "SIGTERM" as const, timeout: 2_000 },
  timeout: 120_000,
});

const web = (name: string, port: number, env: Record<string, string>) => ({
  name,
  command: webCommand(port),
  cwd: frontendDir,
  env,
  url: origin(port),
  reuseExistingServer: false,
  gracefulShutdown: { signal: "SIGTERM" as const, timeout: 2_000 },
  timeout: 60_000,
});

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  globalTeardown: "./e2e/teardown.ts",
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: origin(ports.web),
    trace: "retain-on-failure",
    actionTimeout: 10_000,
  },
  expect: { timeout: 15_000 },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    backend("supervisor", "supervisor", ports.supervisor),
    backend("warehouse", "sim", ports.warehouse),
    web("web", ports.web, webEnv(ports.supervisor, ports.warehouse)),
    web("web-flaky-warehouse", ports.flakyWeb, webEnv(ports.supervisor, ports.flakyWarehouse)),
    web(
      "web-wrong-token",
      ports.rejectedWeb,
      webEnv(ports.supervisor, ports.warehouse, wrongToken),
    ),
  ],
});
