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

`just setup` creates `.env` with a random `FLEET_ACCESS_TOKEN` if the file does not exist. It installs the dependencies, Chromium, and Git hooks. It also runs `just agents`.

Use three terminals:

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

- **Commit:** formats and lints staged files. It stages automatic fixes and leaves other changes unstaged. zizmor checks staged GitHub YAML files. Betterleaks scans the staged diff and redacts the output. A lint error or a secret finding stops the commit.
- **Push:** runs `just lint` on every tracked file. If a file changes, the push stops. Commit the formatted files, then push again.

Your editor can use the same rules. Set Prettier as the default formatter. Set Ruff as the Python formatter. Both read the configuration files in this repository.

## Generated files and migrations

| Command                 | Action                                                                      |
| ----------------------- | --------------------------------------------------------------------------- |
| `just contracts`        | Regenerate the OpenAPI specs and the TypeScript client.                     |
| `just check-contracts`  | Regenerate the contracts. Fail on Git changes. Lint the specs with Redocly. |
| `just migration <name>` | Create an Alembic revision. Use a `snake_case` name.                        |
| `just agents`           | Generate agent rules and MCP settings. Copy skills for Claude Code.         |
| `just check-agents`     | Regenerate the agent files. Fail if they differ from Git.                   |

Edit rules and MCP settings in `.ruler/`. Edit shared skills in `.agents/skills/`. `just agents` refreshes skills from locked dependencies and copies `.agents/skills/` to `.claude/skills/`.

## Checks

| Command               | Action                                                                 |
| --------------------- | ---------------------------------------------------------------------- |
| `just lint`           | Lint and format tracked files. Fail if a file changes.                 |
| `just secrets`        | Scan Git history for secrets. Redact the output.                       |
| `just check-backend`  | Run Pyright, import-linter, and pytest with coverage.                  |
| `just check-frontend` | Check TypeScript types. Run Vitest with coverage. Build the dashboard. |
| `just e2e`            | Run Playwright against real processes on ports 18100 to 18175.         |
