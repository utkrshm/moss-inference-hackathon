import { ServiceStatusMessage } from "@/generated/supervisor/model";
import type { ServiceName } from "./services";

type ParseResult<T> = { ok: true; value: T } | { ok: false; reason: "malformed" | "mismatch" };

const MALFORMED = { ok: false, reason: "malformed" } as const;
const MISMATCH = { ok: false, reason: "mismatch" } as const;

export function parseStatusMessage(
  raw: unknown,
  expected: ServiceName,
): ParseResult<ServiceStatusMessage> {
  if (typeof raw !== "string") return MALFORMED;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return MALFORMED;
  }
  const parsed = ServiceStatusMessage.safeParse(data);
  if (!parsed.success) return MALFORMED;
  if (parsed.data.payload.service !== expected) return MISMATCH;
  return { ok: true, value: parsed.data };
}
