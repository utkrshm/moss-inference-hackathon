import type { ServiceStatus, ServiceStatusMessage } from "../../generated/contracts";
import { isServiceName, type ServiceName } from "./services";

type ParseResult<T> = { ok: true; value: T } | { ok: false; reason: "malformed" | "mismatch" };

const MALFORMED = { ok: false, reason: "malformed" } as const;
const MISMATCH = { ok: false, reason: "mismatch" } as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseServiceStatus(
  value: unknown,
  expected: ServiceName,
): ParseResult<ServiceStatus> {
  if (!isRecord(value)) return MALFORMED;
  const { service, status, mode, version } = value;
  if (!isServiceName(service)) return MALFORMED;
  if (status !== "ok" || mode !== "scaffold") return MALFORMED;
  if (typeof version !== "string" || version.trim() === "") return MALFORMED;
  if (service !== expected) return MISMATCH;
  return { ok: true, value: { service, status, mode, version } };
}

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
  if (!isRecord(data) || data.type !== "service.status") return MALFORMED;
  const { seq } = data;
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 0) return MALFORMED;
  const payload = parseServiceStatus(data.payload, expected);
  if (!payload.ok) return payload;
  return { ok: true, value: { type: "service.status", seq, payload: payload.value } };
}
