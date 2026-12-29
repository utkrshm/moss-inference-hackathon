import { type WebSocketHandlerConnection, ws } from "msw/ws";
import { type ServiceName, streamPath } from "@/features/connections/services";

type Client = WebSocketHandlerConnection["client"];
type Connection = { closedBy?: "server" | "app" };

const links = {
  supervisor: ws.link(`ws://*${streamPath("supervisor")}`),
  warehouse: ws.link(`ws://*${streamPath("warehouse")}`),
};
const connections = new Map<string, Connection>();

export const streamHandlers = Object.values(links).map((link) =>
  link.addEventListener("connection", ({ client }) => {
    const connection: Connection = {};
    connections.set(client.id, connection);
    client.addEventListener("close", () => {
      connection.closedBy ??= "app";
    });
  }),
);

export function live(service: ServiceName): Client {
  // MSW excludes clients that close before the connection handler runs.
  const { clients } = links[service];
  if (clients.size === 1) {
    for (const client of clients) return client;
  }
  throw new Error(`Expected one live ${service} connection, found ${clients.size}.`);
}

export function send(service: ServiceName, data: unknown) {
  live(service).send(data instanceof ArrayBuffer ? data : JSON.stringify(data));
}

export function close(service: ServiceName, code = 1000) {
  const client = live(service);
  const connection = connections.get(client.id);
  if (connection) connection.closedBy = "server";
  client.close(code);
}

export function appClosed(client: Client) {
  return connections.get(client.id)?.closedBy === "app";
}

export function count(state?: "live") {
  if (state === undefined) return connections.size;
  return links.supervisor.clients.size + links.warehouse.clients.size;
}

export function resetStreams() {
  for (const link of Object.values(links)) {
    for (const client of link.clients) client.close();
  }
  connections.clear();
}
