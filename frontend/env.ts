import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

const server = {
  FLEET_ACCESS_TOKEN: z
    .string()
    .trim()
    .transform((token) => token || undefined)
    .optional(),
  FLEET_SUPERVISOR_URL: z.string().trim().pipe(z.url()).default("http://127.0.0.1:8000"),
  FLEET_WAREHOUSE_URL: z.string().trim().pipe(z.url()).default("http://127.0.0.1:8001"),
};

export type ServerEnv = z.output<z.ZodObject<typeof server>>;

export function loadServerEnv(runtimeEnv: Record<string, string | undefined>): ServerEnv {
  return createEnv({
    server,
    runtimeEnv,
    emptyStringAsUndefined: true,
    onValidationError: (issues) => {
      throw new Error(
        `Invalid configuration: check ${issues.map((i) => i.path?.join(".")).join(", ")}.`,
      );
    },
  });
}
