import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { SERVICES } from "@/features/connections/services";
import { getGetStatusUrl as getSupervisorStatusUrl } from "@/generated/supervisor/api";
import { getGetStatusUrl as getWarehouseStatusUrl } from "@/generated/warehouse/api";
import { statusBody } from "./fixtures";
import { streamHandlers } from "./streams";

const statusUrls = {
  supervisor: getSupervisorStatusUrl(),
  warehouse: getWarehouseStatusUrl(),
};

const defaultHandlers = [
  ...SERVICES.map(({ name }) =>
    http.get(statusUrls[name], () => HttpResponse.json(statusBody(name))),
  ),
  ...streamHandlers,
];

export const server = setupServer(...defaultHandlers);
