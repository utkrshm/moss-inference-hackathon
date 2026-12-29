

<!-- Source: .ruler/AGENTS.md -->

# Repository Guidelines

## Project Overview

FLEET is a recovery supervisor for warehouse robot fleets, built for the Moss Inference Hackathon (Long-Horizon Agents track). It detects incidents, plans a recovery, validates each action in code, and verifies the result.

**Status: scaffold.** Two processes start, authenticate, and report their status. The dashboard shows the live connection state. The simulator, incident logic, agent, and Moss calls do not exist yet. Do not describe them as working.

Read these before you design a feature:

- [docs/PRD.md](docs/PRD.md): requirements and acceptance criteria (`FR-xx`, `NFR-xx`).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the target design.
- [docs/development/](docs/development/README.md): how the code works today.

`docs/PRD.md` and `docs/ARCHITECTURE.md` are hackathon submissions. Do not edit them unless the user asks. `README.md` and `ABOUT.md` contain older setup steps. Where they disagree with this file, follow this file.

## Architecture & Data Flow

```mermaid
flowchart LR
    UI["Dashboard"] --> P["Local proxy: Vite or Caddy, adds the token"]
    P -->|"/supervisor/*"| S["fleet supervisor :8000"]
    P -->|"/warehouse/*"| W["fleet sim :8001"]
    S --- D[("SQLite")]
```

Rules for all new code:

1. The model proposes. Code decides. The model never changes state directly.
2. The two processes stay separate. The supervisor reaches the warehouse only through the `FleetAdapter` interface (planned).
3. Only `simulator` and `evaluation` may read ground truth.
4. An accepted command is not a completed action. Only a fresh observation proves completion.
5. Record unknown state as unknown. Never guess.
6. Only the supervisor opens SQLite. It is the only writer.
7. Save the intent and commit before an external call. Never call an external service inside a transaction.
8. `contracts` imports no other FLEET module. `validation` never imports `agent`. import-linter enforces the first part. Add a contract for the second when both packages exist.

## Key Directories

| Path                           | Purpose                                                  |
| ------------------------------ | -------------------------------------------------------- |
| `backend/src/fleet/`           | Python package for both processes                        |
| `backend/src/fleet/contracts/` | Pydantic models. The only source for API types           |
| `backend/tests/`               | pytest suite                                             |
| `openapi/`                     | Generated OpenAPI specs. The API contract                |
| `frontend/src/features/`       | UI code, grouped by feature                              |
| `frontend/src/generated/`      | Generated client and Zod models. Never edit              |
| `frontend/e2e/`                | Playwright tests                                         |
| `docker/`, `compose.yaml`      | Local container stack                                    |
| `docs/development/`            | Guides for agents and contributors                       |
| `.ruler/`                      | Source for agent rules and MCP servers                   |
| `.agents/skills/`              | Source for shared agent skills                           |

Create a planned package (`simulator`, `orchestration`, `agent`, `memory`, `validation`, `evaluation`) only when it gets real code.

## Development Commands

Run all commands from the repository root. The `justfile` is the only list of commands, and CI calls the same recipes. Install `just`, or run `uv run --project backend just <recipe>`.

```bash
just setup       # .env, dependencies, the test browser, and the Git hooks
just sim         # warehouse process, port 8001
just supervisor  # supervisor process, port 8000
just web         # dashboard, port 5173
just format      # format and fix every tracked file
just lint        # the same, but fail if a file changed
just check       # lint, secret scan, agent files, types, tests with coverage, build, contract drift
just e2e         # browser tests with both real processes
just up          # container stack on http://localhost:8090
just smoke       # check the running stack
just contracts   # regenerate the OpenAPI specs and the TypeScript client
just migration <name>  # create a database migration
just agents      # generate agent rules and MCP settings, then copy skills for Claude Code
just secrets     # scan the Git history for secrets
```

## Code Conventions & Common Patterns

- **One source for each fact.** See the table in [docs/development/conventions.md](docs/development/conventions.md) before you add a constant, type, or config file.
- **Modules:** one responsibility each. No barrels, no `utils` collections, no empty layers. Share code only when two real callers exist.
- **Comments:** only for a reason that the code cannot show.
- **Format:** Ruff formats and lints Python. Prettier formats everything else that it supports. Biome only lints. Never format by hand, and never add a second formatter. The Git hooks format staged files on commit and check every tracked file on push. Do not skip them with `--no-verify`.
- **Python:** 100 columns, Pyright strict, built-in generics, `X | None`. Use app factories and FastAPI dependencies. Wire dependencies at the entry point, not through globals.
- **Async:** one event loop for each process. No blocking I/O in async code. Cancel and await every background task on shutdown.
- **SQL:** raw SQL through aiosqlite at runtime. Migrations are Alembic revisions that run raw SQL through `op.execute`. Create one with `just migration <name>`. Never edit a merged one.
- **HTTP:** paths follow ARCHITECTURE section 13. Return the resource directly. Errors use `{"error": {"code", "message", "details"}}`. Use cursor pagination for lists that grow. The Pydantic models in `contracts/` produce the OpenAPI specs in `openapi/`. Orval turns the specs into the TypeScript client and Zod models. Run `just contracts` after you change a model or route.
- **CLI:** Typer, in `backend/src/fleet/cli.py`.
- **TypeScript:** strict mode, the `@/` alias, named exports.
- **Frontend state:** TanStack Query for HTTP data, a feature hook for WebSocket data, Zustand only for UI state. Never copy server state into Zustand.
- **Frontend config:** `frontend/env.ts` validates the dev server environment with t3-env.
- **UI:** design tokens live in `frontend/src/styles.css`. Never show state by colour alone. Never show invented data.
- **Secrets:** `FLEET_ACCESS_TOKEN` stays on the server. Never use a `VITE_` prefix for a secret, and never put a token in a URL.

## Important Files

| File                                      | Purpose                                                 |
| ----------------------------------------- | ------------------------------------------------------- |
| `backend/pyproject.toml`                  | Python dependencies and all Python tool config          |
| `frontend/package.json`                   | JavaScript dependencies, Bun and Node versions, scripts |
| `frontend/vite.config.ts`                 | Build, dev proxy, and Vitest config                     |
| `frontend/orval.config.ts`                | Client and Zod model generation from `openapi/`         |
| `frontend/env.ts`                         | Dev server environment schema                           |
| `.ruler/ruler.toml`                       | Agent list and MCP servers                              |
| `.prettierrc.json`, `frontend/biome.json` | Prettier format rules, Biome lint rules                 |
| `lefthook.yml`                            | Git hooks, and every formatter and linter command       |
| `.env.example`                            | Every environment variable                              |
| `justfile`                                | Every command                                           |
| `.github/workflows/ci.yml`                | CI jobs                                                 |

## Runtime/Tooling Preferences

- Python 3.12 with **uv**. Do not use pip, Poetry, or `requirements.txt`.
- **Bun** installs packages and runs scripts. Node 22 runs Vite, Vitest, and Playwright. Do not use npm, pnpm, or Yarn for local work.
- Commit `backend/uv.lock` and `frontend/bun.lock`.
- Do not add LangChain, LangGraph, CrewAI, Redis, Kafka, a vector database, or an ORM. SQLAlchemy is allowed only as Alembic's migration engine.
- Pin GitHub Actions by commit and container images by digest.

## Testing & QA

- Backend: pytest with `asyncio_mode = "auto"`. Schemathesis tests the OpenAPI contract. Frontend: Vitest, Testing Library, and MSW for HTTP and WebSocket test doubles. Browser: Playwright.
- Both packages require at least 80% coverage.
- Test behaviour that a user or client can see. Do not test wiring or library code. No snapshots.
- Tests are deterministic. No live network and no shared state. Wait for a condition with a deadline, never for a fixed time.
- Never call Moss in the default test suite. Use recorded replies.
- Every new validator rule needs a test that proves it rejects a bad proposal.
- Browser tests start both real processes. Do not mock the backend there.
- Before a pull request: `just check`, then `just e2e` if the UI, proxy, or API changed.

## Agent configuration

Edit agent rules and MCP servers in `.ruler/`. Edit skills in `.agents/skills/`. Run `just agents` to generate the agent files and copy skills to `.claude/skills/` for Claude Code. Commit the generated files. `just check-agents` fails if regeneration changes the agent files. Set `CONTEXT7_API_KEY` in your shell for higher Context7 limits.
