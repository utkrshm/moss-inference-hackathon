import type { ProxyOptions } from "vite";
import type { ServerEnv } from "./env.ts";
import { SERVICES, type ServiceName } from "./src/features/connections/services.ts";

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

export function createServiceProxy(env: ServerEnv): Record<string, ProxyOptions> {
  const token = env.FLEET_ACCESS_TOKEN;
  const proxy: Record<string, ProxyOptions> = {};
  for (const { name, prefix } of SERVICES) {
    proxy[`^${prefix}(/|$)`] = {
      target: env[`FLEET_${name.toUpperCase() as Uppercase<ServiceName>}_URL`],
      ws: true,
      rewrite: (path) => path.slice(prefix.length) || "/",
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      bypass: (req) => (isLocalRequest(req) ? undefined : false),
    };
  }
  return proxy;
}
