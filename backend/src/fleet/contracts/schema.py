import json

from pydantic import TypeAdapter

from fleet.contracts.errors import ErrorResponse
from fleet.contracts.status import ServiceStatus, ServiceStatusMessage


def main() -> None:
    schema = TypeAdapter(ServiceStatus | ServiceStatusMessage | ErrorResponse).json_schema(
        mode="serialization"
    )
    schema["title"] = "FleetContracts"
    print(json.dumps(schema, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
