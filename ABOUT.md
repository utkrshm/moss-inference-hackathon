# About FLEET

FLEET is a proposed long-horizon AI agent that helps autonomous robot fleets recover from unexpected disruptions in warehouses.

## 1. The problem

Modern warehouses rely on autonomous mobile robots (AMRs) to move inventory between different locations. A fleet management system assigns work to robots, plans routes, handles traffic and manages charging.

These systems can already handle many routine disruptions. The problem we want to address is more complicated: incidents that affect several robots, tasks, physical goods and operational priorities at the same time.

Consider a robot that breaks down while carrying a package through a narrow aisle. It may block other robots, delay multiple orders and leave a package stranded. Another robot cannot simply be assigned the same delivery task without first accounting for the physical package. If a station also goes offline, the original recovery plan may no longer be feasible.

An operator may need to combine information from task queues, robot telemetry, warehouse maps, inventory records and incident logs before deciding what to do.

The result can be delayed deliveries, reduced throughput and additional manual work. Our hypothesis is that an agent with access to these systems can reduce the time and effort required to recover from complex incidents.

## 2. The proposed solution

FLEET acts as an incident recovery supervisor on top of a conventional fleet management system.

Its job is not to drive robots, replace navigation algorithms or optimize every warehouse task. It focuses specifically on recovering operations when the normal workflow is disrupted.

For each incident, the agent:

1. Detects or receives an alert.
2. Investigates the affected robots, tasks, inventory and surrounding areas.
3. Determines the operational impact and identifies recovery options.
4. Proposes a sequence of actions.
5. Passes each proposed action through deterministic validation.
6. Executes approved actions through the fleet management API.
7. Monitors the outcome and updates its plan if conditions change.
8. Closes the incident when recovery is verified, or escalates it to an operator.

The agent maintains a record of what has already been attempted, what succeeded, what failed and what still needs to happen.

## 3. Why a long-horizon agent?

A fleet incident is not necessarily resolved by a single decision.

For example, reassigning the work of a failed robot may depend on clearing a blocked route, locating the package it was carrying, finding a compatible robot, ensuring sufficient battery and confirming that the destination remains available. Some of these actions finish later, fail unexpectedly or require human confirmation.

The agent must maintain its objective across many inference calls and environmental changes. It needs to distinguish between an action being requested, an action being accepted and an action actually succeeding.

A long-horizon agent therefore needs:

- **Persistent state:** A reliable record of incidents, plans and pending actions.
- **Live observations:** Access to the actual state of the warehouse.
- **Feedback:** Confirmation that each action had the intended effect.
- **Replanning:** The ability to revise a plan when new failures occur.
- **Verification:** Evidence that tasks are complete and constraints are respected.

A general-purpose coding agent with the same tools, state, event handling and validation could theoretically perform the same job. Our contribution is not that a different language model can reason about robots. It is a purpose-built recovery system with an explicit operational workflow, constrained actions and measurable recovery outcomes.

## 4. Example incident

A warehouse contains eight mobile robots, three workstations and two charging stations.

- Robot R3 breaks down while carrying an urgent order.
- R3 blocks a corridor used by other robots.
- A workstation subsequently becomes unavailable.
- Some remaining robots do not have enough battery to complete additional deliveries.

FLEET first identifies which orders and routes are affected. It requests valid alternative routes from the routing system, verifies task ownership and finds work that can safely be reassigned. If the stranded package requires physical assistance, it requests operator intervention rather than assuming the transfer has taken place.

When the workstation goes offline, FLEET revisits the existing plan, redirects only the eligible work and preserves already completed actions.

The recovery ends when all affected tasks have either been completed, rescheduled under a valid plan or explicitly escalated.

## 5. System design

| Component              | Responsibility                                                                  |
| ---------------------- | ------------------------------------------------------------------------------- |
| Fleet simulator        | Models robots, tasks, payloads, routes, battery levels and failures.            |
| Fleet state store      | Maintains the authoritative current state of the warehouse.                     |
| Recovery agent         | Investigates incidents, selects tools and proposes recovery actions.            |
| Incident memory        | Stores previous decisions, action results and lessons from earlier incidents.   |
| Routing and scheduling | Computes feasible routes and task assignments using deterministic algorithms.   |
| Action validator       | Rejects infeasible or unauthorized actions before execution.                    |
| Event monitor          | Observes changes, verifies results and triggers replanning.                     |
| Operator dashboard     | Visualizes incidents, robot activity, proposed actions and escalation requests. |

The language model handles high-level reasoning. Conventional algorithms handle routing, traffic management, state updates and operational constraints.

Live fleet state remains the source of truth. The agent's memory provides context but cannot override confirmed robot or inventory state.

### Example tools

- `get_robot_status` — inspect robot position, availability and battery.
- `get_affected_tasks` — identify tasks associated with an incident.
- `get_payload_status` — check where an order's goods are located.
- `find_alternative_routes` — ask the routing system for feasible alternatives.
- `propose_task_reassignment` — create a candidate task reassignment.
- `execute_validated_action` — execute a permitted action.
- `escalate_to_operator` — request human assistance when needed.

These are proposed interfaces, not implemented API endpoints.

## 6. Where Moss fits

The Moss inference API will power the recovery agent's reasoning loop.

Fleet recovery requires multiple small decisions in response to changing conditions. Low inference latency can help the agent inspect an incident, call tools and revise plans without introducing unnecessary delays.

We will measure both model latency and total time from an incident being detected to a validated recovery action. Fast generation alone does not guarantee fast or correct recovery.

The application will maintain durable state and enforce constraints independently of the model.

## 7. Hackathon scope

The first version will run entirely in a lightweight 2D warehouse simulation.

We intend to model:

- Eight mobile robots.
- Three workstations and two charging stations.
- Task priorities and delivery deadlines.
- Robot breakdowns and low battery conditions.
- Blocked routes and workstation outages.
- Overlapping incidents that require a previous plan to be revised.

A dashboard will show robot movements, active incidents, recovery plans, action outcomes and operator alerts.

Real robot integrations and production deployment are outside the initial hackathon scope.

## 8. Evaluation

We plan to run the same seeded incident scenarios with:

1. A conventional rule-based fleet recovery controller.
2. A general-purpose tool-calling agent with persistent state.
3. FLEET's specialized recovery workflow.

Where possible, the agent baselines will use the same available tools, model and operational constraints to isolate the effect of the recovery workflow.

| Metric                      | What it measures                                                       |
| --------------------------- | ---------------------------------------------------------------------- |
| Mean time to recovery       | Time required to restore disrupted operations.                         |
| Order completion rate       | Fraction of tasks successfully completed.                              |
| Throughput                  | Orders completed per unit of simulated time.                           |
| Missed deadlines            | Number of orders not completed on time.                                |
| Human interventions         | Number of cases escalated to an operator.                              |
| Constraint violations       | Invalid actions proposed or allowed by the system, tracked separately. |
| End-to-end response latency | Time from incident detection to a validated action.                    |

We will also test whether the system can resume an unresolved incident after an agent restart and respond to a new failure while recovering from an existing one.

These are planned experiments. No performance improvements are claimed before evaluation.

## 9. Safety and limitations

The agent must never bypass safety interlocks, emergency stops or physical collision avoidance. Task ownership, route feasibility, battery requirements and physical payload transfers must be checked before executing relevant actions.

When the fleet state is incomplete, a recovery action is unsafe or physical intervention is necessary, the system must pause the affected work and escalate it.

FLEET is not intended to replace existing fleet management products, which already provide varying levels of automation and incident handling. The proposed focus is on adaptive, multi-step recovery from compound incidents.

## 10. Long-term vision

Beyond the hackathon, the same recovery layer could potentially support existing AMR fleet platforms, manufacturing facilities and other multi-robot environments through their fleet management APIs.

Before deployment on physical robots, it would require integration testing, rigorous safety validation and controlled trials with human oversight.

The goal is to make fleets easier to operate when things go wrong, not just when everything goes according to plan.
