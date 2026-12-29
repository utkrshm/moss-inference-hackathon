set dotenv-load

lefthook := 'frontend/node_modules/.bin/lefthook'

default:
    @just --list

# Create .env with a random token if it does not exist
env:
    @test -f .env || (umask 077 && echo "FLEET_ACCESS_TOKEN=$(openssl rand -hex 32)" > .env)

# Install everything for local work
setup: env setup-backend setup-frontend setup-browser setup-hooks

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

# Run every check except browser and container tests
check: lint check-backend check-frontend check-contracts

[working-directory('backend')]
check-backend:
    uv run pyright
    uv run pytest

[working-directory('frontend')]
check-frontend:
    bun run typecheck
    bun run test:coverage
    bun run build

# Generate TypeScript types from the Python contracts
[working-directory('frontend')]
contracts:
    bun run generate:contracts

# Fail if the generated types are out of date
check-contracts: contracts
    git diff --exit-code -- frontend/src/generated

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
