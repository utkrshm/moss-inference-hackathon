import { useId } from "react";
import { ServicePanel } from "./ServicePanel";
import { SERVICES, type ServiceName } from "./services";
import { useUiStore } from "./uiStore";
import { type ServiceConnection, useServiceConnection } from "./useServiceConnection";
import { WarehouseSurface } from "./WarehouseSurface";

export function DashboardPage() {
  const connections: Record<ServiceName, ServiceConnection> = {
    supervisor: useServiceConnection("supervisor"),
    warehouse: useServiceConnection("warehouse"),
  };
  const selectedService = useUiStore((state) => state.selectedService);
  const selectService = useUiStore((state) => state.selectService);
  const connectionsHeadingId = useId();

  return (
    <div className="min-h-dvh">
      <header className="border-line border-b-2 bg-surface px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="font-extrabold text-2xl text-plan tracking-wide">FLEET</h1>
          <p className="text-ink-muted">Warehouse fleet recovery</p>
        </div>
      </header>
      <main className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
        <WarehouseSurface stream={connections.warehouse.stream} />
        <aside aria-labelledby={connectionsHeadingId} className="min-w-0">
          <h2 id={connectionsHeadingId} className="mb-4 font-bold text-2xl">
            Connections
          </h2>
          <div className="divide-y-2 divide-line overflow-hidden rounded-sheet border-2 border-line bg-surface">
            {SERVICES.map(({ name }) => (
              <ServicePanel
                key={name}
                connection={connections[name]}
                selected={selectedService === name}
                onSelect={() => selectService(name)}
              />
            ))}
          </div>
        </aside>
      </main>
    </div>
  );
}
