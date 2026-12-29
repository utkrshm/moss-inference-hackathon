import asyncio

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import SecretStr

from fleet.api.auth import is_authorized
from fleet.contracts.status import ServiceStatus, ServiceStatusMessage


async def stream_status(websocket: WebSocket, token: SecretStr, status: ServiceStatus) -> None:
    if not is_authorized(websocket.headers.get("authorization"), token):
        await websocket.close(code=1008)
        return
    await websocket.accept()
    sequence = 0
    loop = asyncio.get_running_loop()
    try:
        while True:
            message = ServiceStatusMessage(type="service.status", seq=sequence, payload=status)
            await websocket.send_text(message.model_dump_json())
            sequence += 1
            deadline = loop.time() + 1
            try:
                async with asyncio.timeout_at(deadline):
                    while True:
                        incoming = await websocket.receive()
                        if incoming["type"] == "websocket.disconnect":
                            return
            except TimeoutError:
                continue
    except WebSocketDisconnect:
        return
