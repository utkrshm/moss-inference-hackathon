set dotenv-load

lefthook := 'frontend/node_modules/.bin/lefthook'
ruler := 'frontend/node_modules/.bin/ruler'
agent_files := 'AGENTS.md CLAUDE.md .mcp.json .codex/config.toml .cursor/mcp.json .gemini/settings.json .claude/skills .agents/skills opencode.json'

default:
    @just --list

# Create .env with a random token if it does not exist
env:
    @test -f .env || (umask 077 && echo "FLEET_ACCESS_TOKEN=$(openssl rand -hex 32)" > .env)

# Install everything for local work
setup: env setup-backend setup-frontend setup-browser setup-hooks agents

[working-directory('backend')]
setup-backend:
    uv sync --locked

[working-directory('frontend')]
setup-frontend:
    bun install --frozen-lockfile

[working-directory('frontend')]
setup-browser *args:
    bunx playwright install {{ args }} chromium

# Install the Git hooks from lefthook.yml
setup-hooks:
    {{ lefthook }} install

# Copy skills and licenses from the locked dependencies
agents-vendor:
    #!/usr/bin/env bash
    set -euo pipefail
    skills=.agents/skills
    packages=frontend/node_modules

    copy_skill() {
        local source=$1 target="$skills/${1##*/}" license=$2 file
        rm -rf -- "$target"
        mkdir -p -- "$target"
        for file in "$source"/*; do
            # Copy nested skills separately.
            if [[ -d "$file" && -f "$file/SKILL.md" ]]; then
                continue
            fi
            cp -R -- "$file" "$target/"
        done
        cp -- "$license" "$target/LICENSE"
        if [[ $# -eq 3 ]]; then
            cp -- "$3" "$target/NOTICE"
        fi
    }

    fastapi_paths=$(uv run --project backend python -c '
    from importlib.metadata import files
    from pathlib import Path

    import fastapi

    skill = Path(fastapi.__file__).parent / ".agents/skills/fastapi"
    license_file = next(path.locate() for path in files("fastapi") if path.name.startswith("LICENSE"))
    print(skill, license_file, sep="\t")
    ')
    IFS=$'\t' read -r fastapi_skill fastapi_license <<< "$fastapi_paths"
    if [[ -d "$fastapi_skill" ]]; then
        copy_skill "$fastapi_skill" "$fastapi_license"
    else
        rm -rf -- "$skills/fastapi"
        printf '%s\n' "FastAPI does not include a skill. Skip fastapi." >&2
    fi

    router="$packages/@tanstack/react-router"
    copy_skill "$router/skills/react-router" "$router/LICENSE"
    copy_skill "$router/skills/compositions/router-query" "$router/LICENSE"

    core="$packages/@tanstack/router-core"
    core_skills="$core/skills/router-core"
    copy_skill "$core_skills" "$core/LICENSE"
    for name in code-splitting data-loading navigation not-found-and-errors path-params search-params type-safety; do
        copy_skill "$core_skills/$name" "$core/LICENSE"
    done

    playwright="$packages/playwright-core"
    for name in playwright-cli playwright-trace; do
        copy_skill "$playwright/lib/tools/skills/$name" "$playwright/LICENSE" "$playwright/NOTICE"
    done

# Generate agent rules and MCP settings, then copy skills for Claude Code
agents: agents-vendor
    {{ ruler }} apply --no-gitignore --no-backup
    rm -rf .claude/skills
    mkdir -p .claude
    cp -R .agents/skills .claude/skills

# Fail if the agent files change when regenerated
check-agents: agents
    git diff --exit-code -- {{ agent_files }}
    test -z "$(git status --porcelain --untracked-files=all -- {{ agent_files }})"

# Run the warehouse process
sim:
    uv run --project backend fleet sim

# Run the supervisor process
supervisor:
    uv run --project backend fleet supervisor

# Run the dashboard
[working-directory('frontend')]
web:
    bun run dev

# Format and fix every tracked file
format:
    {{ lefthook }} run pre-commit --all-files --no-stage-fixed

# Format every tracked file and fail if that changed anything
lint:
    {{ lefthook }} run pre-commit --all-files --no-stage-fixed --fail-on-changes

# Scan the Git history for secrets
secrets:
    frontend/node_modules/.bin/betterleaks git --redact

# Run every check except browser and container tests
check: lint secrets check-agents check-backend check-frontend check-contracts

[working-directory('backend')]
check-backend:
    uv run pyright
    uv run lint-imports
    uv run pytest

[working-directory('frontend')]
check-frontend:
    bun run typecheck
    bun run test:coverage
    bun run build

# Create a database migration
migration name:
    uv run --project backend fleet db new {{ name }}

# Regenerate the OpenAPI specs and the TypeScript client from the FastAPI apps
contracts:
    uv run --project backend fleet openapi openapi
    cd frontend && bun run generate:contracts

# Fail if a generated contract is out of date or the spec breaks a lint rule
check-contracts: contracts
    git diff --exit-code -- openapi frontend/src/generated
    test -z "$(git status --porcelain -- openapi frontend/src/generated)"
    frontend/node_modules/.bin/redocly lint openapi/supervisor.json openapi/warehouse.json

# Run browser tests against both real processes
[working-directory('frontend')]
e2e:
    bun run test:e2e

# Start the full stack and print its address
up:
    docker compose up --build --detach --wait --wait-timeout 120
    @echo "http://$(docker compose port web 8080)"

# Check both services through the running stack
smoke:
    @curl --fail --silent --show-error http://$(docker compose port web 8080)/supervisor/api/status
    @curl --fail --silent --show-error http://$(docker compose port web 8080)/warehouse/api/status

down:
    docker compose down
