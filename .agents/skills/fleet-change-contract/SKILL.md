---
name: fleet-change-contract
description: Use this skill when you change a FLEET HTTP or WebSocket contract.
---

# Change a FLEET contract

1. Edit the Pydantic model in `backend/src/fleet/contracts/`.
2. For a new WebSocket message model, add the model to `STREAM_MESSAGES` in `backend/src/fleet/api/openapi.py`.
3. From the repository root, run `just contracts`. Review the generated files. Do not edit them by hand.
4. Run `just check-contracts`.
5. From `backend/`, run `uv run pytest tests/test_openapi.py tests/test_api_contract.py`.
6. From `frontend/`, run `bun run test`.
