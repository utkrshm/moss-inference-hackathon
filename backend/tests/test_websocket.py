import asyncio

import pytest
from credentials import BAD_HEADERS, TOKEN
from fastapi.testclient import TestClient
from starlette.types import Message, Scope
from starlette.websockets import WebSocketDisconnect

from fleet.api.apps import create_warehouse_app
from fleet.config import Settings
from fleet.contracts.status import ServiceStatusMessage


def test_status_is_sent_immediately_then_every_second(
    service: str, clients: dict[str, TestClient], auth_headers: dict[str, str]
):
    client = clients[service]
    with client.websocket_connect("/ws", headers=auth_headers) as socket:
        first = ServiceStatusMessage.model_validate(socket.receive_json())
        second = ServiceStatusMessage.model_validate(socket.receive_json())
    assert first.type == "service.status"
    assert (first.seq, second.seq) == (0, 1)
    assert first.payload.service == service
    assert first.payload.model_dump() == client.get("/api/status", headers=auth_headers).json()
    assert second.payload == first.payload


def test_each_connection_has_its_own_sequence(warehouse: TestClient, auth_headers: dict[str, str]):
    with warehouse.websocket_connect("/ws", headers=auth_headers) as socket:
        assert socket.receive_json()["seq"] == 0
    with warehouse.websocket_connect("/ws", headers=auth_headers) as socket:
        assert socket.receive_json()["seq"] == 0


@pytest.mark.parametrize("headers", BAD_HEADERS.values(), ids=BAD_HEADERS)
def test_unauthenticated_sockets_are_refused(headers: dict[str, str], warehouse: TestClient):
    with (
        pytest.raises(WebSocketDisconnect) as refused,
        warehouse.websocket_connect("/ws", headers=headers),
    ):
        pass
    assert refused.value.code == 1008


def test_token_in_query_string_is_refused(warehouse: TestClient):
    with (
        pytest.raises(WebSocketDisconnect) as refused,
        warehouse.websocket_connect(f"/ws?access_token={TOKEN}"),
    ):
        pass
    assert refused.value.code == 1008


def test_client_messages_do_not_change_the_stream(
    supervisor: TestClient, auth_headers: dict[str, str]
):
    with supervisor.websocket_connect("/ws", headers=auth_headers) as socket:
        assert socket.receive_json()["seq"] == 0
        socket.send_text("ignored")
        socket.send_text("ignored")
        assert socket.receive_json()["seq"] == 1


async def test_disconnect_ends_the_websocket_task_without_waiting_for_a_heartbeat(
    settings: Settings,
    auth_headers: dict[str, str],
):
    incoming: asyncio.Queue[Message] = asyncio.Queue()
    await incoming.put({"type": "websocket.connect"})
    sent: list[Message] = []

    async def send(message: Message) -> None:
        sent.append(message)
        if message["type"] == "websocket.send":
            await incoming.put({"type": "websocket.disconnect", "code": 1000})

    scope: Scope = {
        "type": "websocket",
        "path": "/ws",
        "root_path": "",
        "query_string": b"",
        "headers": [(key.lower().encode(), value.encode()) for key, value in auth_headers.items()],
        "scheme": "ws",
        "server": ("testserver", 80),
        "client": ("testclient", 1234),
        "subprotocols": [],
    }
    async with asyncio.timeout(0.5):
        await create_warehouse_app(settings)(scope, incoming.get, send)
    assert [message["type"] for message in sent] == ["websocket.accept", "websocket.send"]


def test_server_keeps_serving_after_a_client_disconnects(
    warehouse: TestClient, auth_headers: dict[str, str]
):
    with warehouse.websocket_connect("/ws", headers=auth_headers) as socket:
        socket.receive_json()
    assert warehouse.get("/healthz").status_code == 200
