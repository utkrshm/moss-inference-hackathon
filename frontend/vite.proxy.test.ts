// @vitest-environment node
import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { loadServerEnv } from "./env.ts";
import { createServiceProxy } from "./vite.proxy.ts";

type Rewrite = (path: string) => string;
type Bypass = (req: IncomingMessage) => unknown;

function entry(env: Record<string, string>, service: "supervisor" | "warehouse") {
  const options = createServiceProxy(loadServerEnv(env))[`^/${service}(/|$)`];
  if (!options) throw new Error("missing proxy entry");
  return options;
}

describe("createServiceProxy", () => {
  it("routes each service prefix to its own default loopback target", () => {
    expect(entry({}, "supervisor").target).toBe("http://127.0.0.1:8000");
    expect(entry({}, "warehouse").target).toBe("http://127.0.0.1:8001");
  });

  it("takes targets from the environment", () => {
    const env = {
      FLEET_SUPERVISOR_URL: "http://127.0.0.1:19000",
      FLEET_WAREHOUSE_URL: " http://h:2 ",
    };
    expect(entry(env, "supervisor").target).toBe("http://127.0.0.1:19000");
    expect(entry(env, "warehouse").target).toBe("http://h:2");
  });

  it("rejects a target that is not a URL and names the variable", () => {
    expect(() => loadServerEnv({ FLEET_WAREHOUSE_URL: "not a url" })).toThrow(
      "Invalid configuration: check FLEET_WAREHOUSE_URL.",
    );
  });

  it("strips the service prefix and keeps the query", () => {
    const rewrite = entry({}, "warehouse").rewrite as Rewrite;
    expect(rewrite("/warehouse/api/status")).toBe("/api/status");
    expect(rewrite("/warehouse/ws?x=1")).toBe("/ws?x=1");
    expect(rewrite("/warehouse")).toBe("/");
  });

  it("does not match paths that merely start with a service name", () => {
    const keys = Object.keys(createServiceProxy(loadServerEnv({})));
    expect(keys.some((key) => new RegExp(key).test("/warehouse-admin"))).toBe(false);
    expect(keys.some((key) => new RegExp(key).test("/warehouse/ws"))).toBe(true);
  });

  it("injects the bearer token server-side, in the header name that overrides the client's", () => {
    const options = entry({ FLEET_ACCESS_TOKEN: " secret-token " }, "supervisor");
    expect(options.headers).toEqual({ authorization: "Bearer secret-token" });
    expect(options.ws).toBe(true);
  });

  it("injects nothing when the token is missing or blank", () => {
    expect(entry({}, "supervisor").headers).toBeUndefined();
    expect(entry({ FLEET_ACCESS_TOKEN: "  " }, "supervisor").headers).toBeUndefined();
    expect(loadServerEnv({ FLEET_ACCESS_TOKEN: "  " }).FLEET_ACCESS_TOKEN).toBeUndefined();
  });

  describe("request guard", () => {
    const bypass = entry({}, "supervisor").bypass as Bypass;
    const request = (headers: Record<string, string>) =>
      ({ headers }) as unknown as IncomingMessage;

    it.each(["localhost:5173", "127.0.0.1:18173", "[::1]:5173", "localhost"])(
      "allows a loopback host %s with a matching origin or none",
      (host) => {
        expect(bypass(request({ host }))).toBeUndefined();
        expect(bypass(request({ host, origin: `http://${host}` }))).toBeUndefined();
      },
    );

    it("refuses a DNS-rebinding page whose origin and host both name a foreign site", () => {
      expect(bypass(request({ host: "evil.test:5173", origin: "http://evil.test:5173" }))).toBe(
        false,
      );
    });

    it("refuses a foreign host even when no origin is sent", () => {
      expect(bypass(request({ host: "evil.test:5173" }))).toBe(false);
      expect(bypass(request({}))).toBe(false);
    });

    it("refuses a foreign or opaque origin on a loopback host", () => {
      expect(bypass(request({ host: "localhost:5173", origin: "http://evil.test" }))).toBe(false);
      expect(bypass(request({ host: "localhost:5173", origin: "null" }))).toBe(false);
    });
  });
});
