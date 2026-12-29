# FLEET

An autonomous incident recovery agent for warehouse robot fleets.

**Built for:** Moss Inference Hackathon — Long-Horizon Agents track  
**Status:** Proposed project / early development

## The problem

Warehouses use fleets of autonomous mobile robots (AMRs) to transport goods between storage areas, picking stations and loading zones.

Fleet management systems coordinate tasks, routes and charging. However, unexpected events such as a robot breaking down, an aisle becoming blocked or a picking station going offline can disrupt several tasks at once.

Recovering from these disruptions requires more than finding a new route. Someone must determine which orders are affected, what happened to the goods already in transit, which robots are available and how to resume operations without creating another problem.

This becomes increasingly difficult when multiple failures happen together.

## Our proposed solution

FLEET is an AI-powered recovery layer that sits on top of an existing robot fleet management system.

It continuously monitors fleet activity, investigates incidents, plans recovery actions and follows up until the affected tasks are resolved. It remembers previous incidents and updates its plan as new information becomes available.

The agent does not directly control robot motors or bypass safety systems. It works through validated, high-level fleet management commands.

## Example scenario

1. A robot carrying an urgent order breaks down in a warehouse aisle.
2. FLEET identifies the affected order, blocked route and available robots.
3. It temporarily suspends affected tasks and proposes alternative routes.
4. It checks whether the stranded goods can be safely transferred to another robot.
5. It reassigns recoverable work and escalates any physical recovery that requires a human.
6. It monitors the fleet until the affected orders are completed or explicitly escalated.

If another failure occurs during recovery, FLEET revises its plan rather than starting the investigation again.

## Planned features

- Real-time fleet monitoring and incident detection.
- Multi-step incident investigation and recovery planning.
- Task reassignment based on robot availability, battery levels and order priorities.
- Continuous replanning as warehouse conditions change.
- Persistent incident history and recovery checkpoints.
- Deterministic validation of proposed actions.
- Human escalation for unsafe or unresolved situations.
- A live warehouse simulator and an incident dashboard.
- Side-by-side comparison against a rule-based recovery system.

## How it works

```mermaid
flowchart TD
    A[Warehouse simulator / fleet API] --> B[Fleet events and current state]
    B --> C[Long-horizon recovery agent]
    D[Incident memory and recovery history] <--> C
    C --> E[Proposed recovery actions]
    E --> F[Constraint and safety validator]
    F -->|Approved| G[Fleet management commands]
    F -->|Rejected| C
    G --> A
    A --> H[Monitoring and verification]
    H --> C
    C --> I[Operator escalation when required]
```

## Proposed tech stack

| Component                  | Technology                    |
| -------------------------- | ----------------------------- |
| Agent inference            | Moss inference API            |
| Backend                    | Python, FastAPI               |
| Simulation                 | Custom 2D warehouse simulator |
| Routing                    | A* with route reservations    |
| State and incident history | SQLite                        |
| Data validation            | Pydantic                      |
| Dashboard                  | React, TypeScript             |
| Live updates               | WebSockets                    |
| Testing                    | pytest                        |

## Getting started

> **Setup template:** The repository structure, environment variables, dependencies and commands below are intended for the planned implementation. They may not work until the corresponding components have been built.

### Prerequisites

- Python 3.11 or later
- Node.js 22 or a compatible LTS release
- Git
- A Moss API key

### 1. Clone the repository

```bash
git clone https://github.com/<owner>/<repository>.git
cd <repository>
```

Replace the placeholders with the actual GitHub repository details.

### 2. Configure the backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

On Windows PowerShell, activate the environment using:

```powershell
.venv\Scripts\Activate.ps1
```

### 3. Set up environment variables

```bash
cp .env.example .env
```

Example backend configuration (proposed application variables):

```dotenv
MOSS_API_KEY=your_api_key_here
SIMULATION_MODE=true
DATABASE_URL=sqlite:///./fleet.db
```

Keep real API keys out of version control.

### 4. Start the backend

```bash
uvicorn app.main:app --reload --port 8000
```

### 5. Start the dashboard

In a separate terminal, from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 6. Run the tests

From the backend directory, with its virtual environment activated:

```bash
pytest
```

## Planned repository structure

```text
.
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── agent/
│   │   ├── simulator/
│   │   ├── fleet/
│   │   ├── memory/
│   │   └── validation/
│   ├── tests/
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   └── package.json
├── scenarios/
├── README.md
└── ABOUT.md
```

## Hackathon demo

The demo will simulate a warehouse experiencing overlapping robot failures, blocked routes and station outages. We will compare how a rule-based fleet manager and FLEET recover from the same events.

We plan to measure recovery time, completed orders, missed deadlines, human interventions and invalid actions, as well as inference latency.

## Further reading

See [ABOUT.md](ABOUT.md) for the motivation, proposed architecture, reasoning workflow and evaluation plan.

## License

To be decided.
