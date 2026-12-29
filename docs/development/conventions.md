# Conventions

## One source for each fact

| Fact                                       | Source                                                    |
| ------------------------------------------ | --------------------------------------------------------- |
| Environment variables                      | Root `.env`, with names in `.env.example`                 |
| Backend settings and default ports         | `backend/src/fleet/config.py`                             |
| Python tool config                         | `backend/pyproject.toml`                                  |
| Bun and Node versions                      | `packageManager` and `engines` in `frontend/package.json` |
| Vite, dev proxy, and Vitest config         | `frontend/vite.config.ts` and `frontend/vite.proxy.ts`    |
| Dev server environment parsing with t3-env | `frontend/env.ts`                                         |
| Python format and lint rules (Ruff)        | `[tool.ruff]` in `backend/pyproject.toml`                 |
| Format rules for all other files           | Root `.prettierrc.json` and `.prettierignore`             |
| Indentation and line endings               | Root `.editorconfig`, which Prettier also reads           |
| Frontend lint rules                        | `frontend/biome.json`                                     |
| Formatter and linter commands, Git hooks   | Root `lefthook.yml`                                       |
| API and WebSocket models                   | `backend/src/fleet/contracts/`                            |
| API contract                               | Generated OpenAPI specs in `openapi/`                     |
| TypeScript client and Zod model generation | `frontend/orval.config.ts` uses `openapi/`                |
| Alembic migrations                         | `backend/src/fleet/storage/migrations/versions/`          |
| Agent rules and MCP servers                | `.ruler/`                                                 |
| Shared agent skills                        | `.agents/skills/`                                         |
| Service labels and path prefixes in the UI | `frontend/src/features/connections/services.ts`           |
| Design tokens                              | `frontend/src/styles.css`                                 |
| Commands                                   | Root `justfile`                                           |
| Ignored files                              | Root `.gitignore`                                         |

The container images pin their own runtime versions. The frontend environment defaults, Compose, and Caddy repeat the backend ports 8000 and 8001.

## Change a contract

1. Edit the Pydantic model in `backend/src/fleet/contracts/`.
2. For a new WebSocket message model, add it to `STREAM_MESSAGES` in `backend/src/fleet/api/openapi.py`.
3. Run `just contracts`.
4. Commit the changes to `openapi/` and `frontend/src/generated/`. CI checks both directories with `just check-contracts`.

## Add an endpoint

1. Check ARCHITECTURE section 13 for the path.
2. Use plural nouns. Use a verb only for an action such as `/confirm`.
3. Use the protected router to require the bearer token. Only `/healthz` is public.
4. Name the route function for its operation, such as `get_status`. FastAPI uses that name as the OpenAPI operation ID.
5. Return a Pydantic model with the correct status code.
6. Return errors through the shared handlers, in this shape:

```json
{ "error": { "code": "not_found", "message": "Incident not found.", "details": [] } }
```

7. For a list that grows, accept `cursor` and `limit`. Return `next_cursor`.

## Add a migration

1. Run `just migration <name>` to create a numbered Alembic revision. Use a `snake_case` name.
2. Put raw SQL in `op.execute`. Do not write `BEGIN` or `COMMIT`. Alembic manages the transaction.
3. Never edit a merged revision.

## Add a frontend feature

1. Create `frontend/src/features/<feature>/`. Keep its tests beside its code.
2. Import files directly. Do not add an `index.ts`.
3. Use the shared components in `frontend/src/components/ui/`.
4. Give each control an accessible name. Check keyboard use and a 320 px width.
