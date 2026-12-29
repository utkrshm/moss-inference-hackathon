---
name: fleet-add-endpoint
description: Use this skill when you add a FLEET HTTP endpoint.
---

# Add a FLEET endpoint

1. Use the path in section 13 of `docs/ARCHITECTURE.md`.
2. Name the route function `get_<thing>` for reads or `create_<thing>` for creates. FastAPI uses the function name as the operation ID.
3. Register the route on the protected router. Return a model from `backend/src/fleet/contracts/` directly. Use the standard error envelope, `{"error": {"code", "message", "details"}}`, for errors.
4. Use cursor pagination for lists that grow.
5. From the repository root, run `just contracts`.
6. From `backend/`, run `uv run pytest tests/test_api_contract.py` to check the endpoint with Schemathesis.
7. Call the endpoint from the frontend through the generated client in `frontend/src/generated/`.
