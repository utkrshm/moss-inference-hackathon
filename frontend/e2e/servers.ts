import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ports = {
  supervisor: 18100,
  warehouse: 18101,
  flakyWarehouse: 18102,
  web: 18173,
  flakyWeb: 18174,
  rejectedWeb: 18175,
};

export const token = "e2e-access-token-not-a-secret";
export const wrongToken = `${token}-wrong`;

export const frontendDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const repoRoot = resolve(frontendDir, "..");

const DATABASE_DIR_VARIABLE = "FLEET_E2E_DATABASE_DIR";

// The config is loaded in the runner and again in each worker, which inherits this variable.
export const databaseDir =
  process.env[DATABASE_DIR_VARIABLE] ?? mkdtempSync(join(tmpdir(), "fleet-e2e-"));
process.env[DATABASE_DIR_VARIABLE] = databaseDir;

export const origin = (portNumber: number) => `http://127.0.0.1:${portNumber}`;

export function backendEnv(): Record<string, string> {
  return {
    FLEET_ACCESS_TOKEN: token,
    FLEET_DATABASE_PATH: join(databaseDir, "supervisor.db"),
  };
}

export function backendCommand(command: "sim" | "supervisor", portNumber: number): string {
  return `uv run --project backend fleet ${command} --host 127.0.0.1 --port ${portNumber}`;
}

export function webEnv(supervisor: number, warehouse: number, accessToken = token) {
  return {
    FLEET_ACCESS_TOKEN: accessToken,
    FLEET_SUPERVISOR_URL: origin(supervisor),
    FLEET_WAREHOUSE_URL: origin(warehouse),
  };
}

export function webCommand(portNumber: number): string {
  return `node ./node_modules/vite/bin/vite.js preview --bypass-lock --host 127.0.0.1 --port ${portNumber} --strictPort`;
}
