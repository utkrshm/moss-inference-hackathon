import type { ServiceStatus } from "../../generated/supervisor/model";

export type ServiceName = ServiceStatus["service"];

interface Service {
  name: ServiceName;
  label: string;
  prefix: string;
}

const service = (name: ServiceName, label: string): Service => ({
  name,
  label,
  prefix: `/${name}`,
});

export const SERVICES: readonly Service[] = [
  service("supervisor", "Supervisor"),
  service("warehouse", "Warehouse"),
];

export const SERVICE_BY_NAME = Object.fromEntries(
  SERVICES.map((entry) => [entry.name, entry]),
) as Record<ServiceName, Service>;

export const streamPath = (name: ServiceName) => `${SERVICE_BY_NAME[name].prefix}/ws`;
