import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { loadServerEnv } from "./env.ts";
import { createServiceProxy } from "./vite.proxy.ts";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ command, mode }) => {
  const env = loadServerEnv({ ...loadEnv(mode, repoRoot, "FLEET_"), ...process.env });
  const proxy = command === "serve" && mode !== "test" ? createServiceProxy(env) : undefined;
  if (proxy && !env.FLEET_ACCESS_TOKEN) {
    console.warn("FLEET_ACCESS_TOKEN is not set: the services will reject proxied requests");
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { host: "127.0.0.1", port: 5173, proxy },
    preview: { host: "127.0.0.1", proxy },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}", "vite.proxy.test.ts"],
      unstubGlobals: true,
      restoreMocks: true,
      coverage: {
        provider: "v8",
        reporter: ["text", "lcov"],
        include: ["src/**/*.{ts,tsx}", "vite.proxy.ts"],
        exclude: [
          "src/main.tsx",
          "src/generated/**",
          "src/test/**",
          "src/**/*.test.{ts,tsx}",
          "src/vite-env.d.ts",
        ],
        thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
      },
    },
  };
});
