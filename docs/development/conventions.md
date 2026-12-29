# Conventions

## One source for each fact

| Fact                                               | Source                                                       |
| -------------------------------------------------- | ------------------------------------------------------------ |
| Environment variables                              | root `.env`, listed in `.env.example`                        |
| Backend settings and default ports                 | the `fleet` settings module                                  |
| Python tool config                                 | `backend/pyproject.toml`                                     |
| Bun and Node versions                              | `packageManager` and `engines` in `frontend/package.json`    |
| Vite, dev proxy, and Vitest config                 | `frontend/vite.config.ts` and `frontend/vite.proxy.ts`       |
| Python format and lint rules                       | `[tool.black]` and `[tool.ruff]` in `backend/pyproject.toml` |
| Format rules for all other files                   | root `.prettierrc.json` and `.prettierignore`                |
| Indentation and line endings                       | root `.editorconfig`, which Prettier also reads              |
| Frontend lint rules                                | `frontend/biome.json`                                        |
| Formatter and linter commands, Git hooks           | root `lefthook.yml`                                          |
| API and WebSocket types                            | `backend/src/fleet/contracts/`                               |
| TypeScript copies of those types                   | generated `frontend/src/generated/contracts.ts`              |
| Service names, labels, and path prefixes in the UI | `frontend/src/features/connections/services.ts`              |
| Design tokens                                      | `frontend/src/styles.css`                                    |
| Commands                                           | root `justfile`                                              |
| Ignored files                                      | root `.gitignore`                                            |

Three repeats are deliberate, because these tools cannot read the source. Black and Ruff each state the line length. The container images pin their own runtime versions. The Vite proxy, Compose, and Caddy files name the ports 8000 and 8001.

## Change a contract

1. Edit the Pydantic model in `backend/src/fleet/contracts/`.
2. Run `just contracts`.
3. Commit the generated file. CI fails if it is out of date.

## Add an endpoint

1. Check ARCHITECTURE section 13 for the path.
2. Use plural nouns. Use a verb only for an action such as `/confirm`.
3. Require the bearer token. Only `/healthz` is public.
4. Return a Pydantic model with the correct status code.
5. Return errors through the shared handlers, in this shape:

```json
{ "error": { "code": "not_found", "message": "Incident not found.", "details": [] } }
```

6. For a list that grows, accept `cursor` and `limit`, and return `next_cursor`.

## Add a migration

1. Add the next numbered SQL file beside the existing ones.
2. Do not write `BEGIN` or `COMMIT`. The runner owns the transaction.
3. Never edit a migration that is on `master`.

## Add a frontend feature

1. Create `frontend/src/features/<feature>/`. Keep its tests beside its code.
2. Import files directly. Do not add an `index.ts`.
3. Use the shared components in `frontend/src/components/ui/`.
4. Give each control an accessible name. Check keyboard use and a 320 px width.
