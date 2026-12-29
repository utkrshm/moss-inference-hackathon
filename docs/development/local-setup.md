# Local setup

## Requirements

- [uv](https://docs.astral.sh/uv/). It installs Python 3.12.
- [Bun](https://bun.sh) and Node 22.
- [just](https://just.systems), or `uv run --project backend just`.
- Docker, only for the container stack.

## First run

```bash
just setup
```

`just setup` creates `.env` with a random `FLEET_ACCESS_TOKEN` if the file does not exist. Then use three terminals:

```bash
just sim
just supervisor
just web
```

Open `http://localhost:5173`. Both services show "Connected". Stop one process, and only that service changes to "Disconnected".

## Container stack

```bash
just up
just smoke
just down
```

`just up` serves the dashboard on `http://localhost:8090`. Set `FLEET_WEB_PORT` in `.env` to change the port. The supervisor keeps its database in the `fleet-data` volume.

## Security limit

The dev proxy and the Caddy proxy add the access token to each request. Anyone who can reach the proxy therefore has access. Both listen only on loopback and refuse foreign origins. Add real user authentication and HTTPS before you host this stack.

## Git hooks

`just setup` installs the hooks from `lefthook.yml`.

- **Commit:** formats and lints the staged files, then stages the result. Unstaged changes stay unstaged. A lint error that has no automatic fix stops the commit.
- **Push:** runs `just lint` on every tracked file. If a file changes, the push stops. Commit the formatted files, then push again.

Your editor can use the same rules. Set Prettier as the default formatter and Black as the Python formatter. Both read the configuration files in this repository.

## Tests

| Command                | Runs                                                   |
| ---------------------- | ------------------------------------------------------ |
| `just lint`            | Black, Prettier, Ruff, and Biome on every tracked file |
| `just check-backend`   | Pyright, pytest with coverage                          |
| `just check-frontend`  | TypeScript, Vitest with coverage, build                |
| `just check-contracts` | Regenerates the types and fails on a difference        |
| `just e2e`             | Playwright with real processes on ports 18100 to 18175 |
