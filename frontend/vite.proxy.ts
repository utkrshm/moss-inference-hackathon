import type { ProxyOptions } from "vite";
import type { ServiceName } from "./src/features/connections/services.ts";
import { SERVICES } from "./src/features/connections/services.ts";

type Env = Record<string, string | undefined>;

const DEFAULT_URLS: Record<ServiceName, string> = {
  supervisor: "http://127.0.0.1:8000",
  warehouse: "http://127.0.0.1:8001",
};

function targetFor(env: Env, name: ServiceName): string {
  const variable = `FLEET_${name.toUpperCase()}_URL`;
  const value = env[variable]?.trim() || DEFAULT_URLS[name];
  try {
    new URL(value);
  } catch {
    throw new Error(`${variable} must be an absolute URL`);
  }
  return value;
}

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parseHost(host: string | undefined): URL | undefined {
  if (!host) return undefined;
  try {
    return new URL(`http://${host}`);
  } catch {
    return undefined;
  }
}

function isLocalRequest(req: { headers: { origin?: string; host?: string } }): boolean {
  const { origin, host } = req.headers;
  const hostUrl = parseHost(host);
  if (!hostUrl || !LOOPBACK_HOSTNAMES.has(hostUrl.hostname)) return false;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === hostUrl.host;
  } catch {
    return false;
  }
}

export function hasAccessToken(env: Env): boolean {
  return Boolean(env.FLEET_ACCESS_TOKEN?.trim());
}

export function createServiceProxy(env: Env): Record<string, ProxyOptions> {
  const token = env.FLEET_ACCESS_TOKEN?.trim();
  const proxy: Record<string, ProxyOptions> = {};
  for (const { name, prefix } of SERVICES) {
    proxy[`^${prefix}(/|$)`] = {
      target: targetFor(env, name),
      ws: true,
      rewrite: (path) => path.slice(prefix.length) || "/",
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      bypass: (req) => (isLocalRequest(req) ? undefined : false),
    };
  }
  return proxy;
}
