import { defineConfig } from "orval";

export default defineConfig(
  Object.fromEntries(
    ["supervisor", "warehouse"].map((name) => [
      name,
      {
        input: { target: `../openapi/${name}.json` },
        output: {
          mode: "single",
          target: `src/generated/${name}/api.ts`,
          schemas: { path: `src/generated/${name}/model`, type: "zod" },
          client: "fetch",
          baseUrl: `/${name}`,
          clean: true,
        },
      },
    ]),
  ),
);
