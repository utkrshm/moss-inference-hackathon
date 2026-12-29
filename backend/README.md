# FLEET backend

Run from the repository root with `FLEET_ACCESS_TOKEN` set:
`uv run --project backend fleet sim` and
`uv run --project backend fleet supervisor`.
Both accept `--host` and `--port`. Only the supervisor opens SQLite.
These services expose scaffold health only; simulation and recovery are not implemented.
