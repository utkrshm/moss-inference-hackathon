# FLEET - Architecture

This document explains how FLEET is built. For what it does and why, read [PRD.md](PRD.md).

**Version:** 1.0. Limits and thresholds are starting values, to be tuned against measurements.

---

## 1. The idea in one page

A simulated warehouse runs by itself, with an ordinary fleet manager in charge. FLEET is a separate program that watches it. When something breaks, FLEET opens an incident, freezes the affected work, asks a fast language model what to do next, checks the answer with ordinary code, carries it out, and then looks again to confirm that it worked.

```mermaid
flowchart TD
    subgraph EXT["Warehouse side (simulated)"]
        FMS["Fleet manager<br/>dispatch, traffic, charging"]
        WMS["Order feed"]
        OPS["Operators<br/>messages, approvals, physical work"]
    end
    subgraph SUP["FLEET supervisor"]
        BUS["Event inbox"]
        IM["Incident manager<br/>detect, correlate, deduplicate, prioritise"]
        WS[("World state<br/>SQLite")]
        MEM[("Memory<br/>SOPs and past incidents")]
        AG["Recovery planner<br/>Moss inference + retrieval"]
        VAL["Constraint validator"]
        EXE["Action executor"]
        VER["Outcome verifier"]
    end
    FMS --> BUS
    WMS --> BUS
    OPS --> BUS
    BUS --> WS
    BUS --> IM
    IM --> AG
    WS --> AG
    MEM --> AG
    AG -->|proposal| VAL
    WS --> VAL
    VAL -->|rejected, with reasons| AG
    VAL -->|approved| EXE
    EXE -->|command| FMS
    EXE -->|request| OPS
    FMS -->|fresh observation| VER
    VER -->|failed or unclear| IM
    VER -->|verified| WS
    VER -->|verified outcome| MEM
```

### 1.1 Rules that hold everywhere

1. **The model proposes, code decides.** The LLM never changes simulator or database state directly.
2. **Every action is validated**, whoever proposed it.
3. **The fleet manager is the source of truth for live state.** Memory gives advice, never facts about the present.
4. **An accepted request is not a completed action.** Only a fresh observation proves completion.
5. **Uncertain means uncertain.** Unknown state is recorded as unknown, never guessed.
6. **Use the simplest tool that works.** Rules and classical planners come before the LLM.
7. **Components talk through typed interfaces.**
8. **Scenarios are reproducible.**

### 1.2 Where the intelligence lives

```mermaid
flowchart TD
    A["FLEET - agentic operations supervisor<br/>exceptions, contextual reasoning, recovery strategy, memory"]
    B["Fleet management system<br/>task allocation, priorities, traffic, charging"]
    C["Navigation and control<br/>path planning, obstacle avoidance, motion, safety"]
    D["AMRs R1 to R8"]
    A <--> B
    B <--> C
    C <--> D
```

| Responsibility | Owner | Uses the LLM? |
| --- | --- | --- |
| Collision-free path planning | Classical fleet planner | No |
| Motor commands | Robot controller | No |
| Obstacle avoidance | Navigation stack | No |
| Routine job allocation, battery-aware scheduling | Fleet manager | No |
| Failure detection and containment | Rules in the incident manager | No |
| Interpreting complex incidents | Recovery planner | **Yes** |
| Interpreting operator messages | Policy interpreter | **Yes** |
| Choosing a recovery strategy across systems | Recovery planner | **Yes** |
| Finding relevant SOPs and past incidents | Moss retrieval | Retrieval only |
| Allowing or rejecting an action | Validator | No |
| Executing changes | Action executor | No |
| Verifying results | Verifier | No |

---

## 2. Runtime shape

FLEET is one Python package with two processes. This is not a microservice design. It reflects the real boundary between a warehouse and the software supervising it.

| Process | Command | Contains |
| --- | --- | --- |
| Warehouse | `fleet sim` | Simulator, fleet manager, order feed, fault injector |
| Supervisor | `fleet supervisor` | Everything in the "FLEET supervisor" box above |

**Why two?** Crash recovery only means something if the warehouse keeps running while the supervisor is dead. With a single process, killing the agent would kill the world too.

The supervisor reaches the warehouse only through the `FleetAdapter` interface, which has two implementations:

- `HttpFleetAdapter`, used in the demo.
- `InProcessFleetAdapter`, used in tests and benchmarks for speed and determinism.

Inside the supervisor there is one asyncio event loop and **one** supervisory agent, not one agent per robot. It makes one decision at a time, which removes races between competing plans. While it waits for the model, events are still ingested and rule-based containment still runs.

### 2.1 Deployment

Both processes run on **one small CPU server hosted close to Moss's inference servers**. Moss's published benchmark places those in US East, so that is the starting region. The region with the lowest measured TTFT is used.

```mermaid
flowchart LR
    B["Dashboard<br/>operator's browser"]
    subgraph H["Hosted server near Moss"]
        S["FLEET supervisor"]
        W["Warehouse simulator"]
        D[("SQLite")]
    end
    M["Moss inference"]
    B <-->|"HTTPS and WebSocket"| S
    B <-->|"HTTPS and WebSocket"| W
    S <--> W
    S --- D
    S <-->|"short network path"| M
```

Every recovery decision happens between the supervisor and Moss, so the distance to the operator affects only how soon the screen updates. It does not slow the agent. Because the server is reachable from the internet, all endpoints sit behind HTTPS and an access token, including the fault-injection controls. Moss keys stay on the server and never reach the browser.

### 2.2 Comparison mode

Comparison mode runs two warehouse instances with the same scenario and seed. One is paired with a supervisor running baseline B1 and the other with FLEET. Each pair has its own ports and database.

---

## 3. State

### 3.1 Three views of the world

This separation is essential. Without it, the lost-communication scenario would be meaningless, because the agent could simply read the answer.

| View | What it is | Who can read it |
| --- | --- | --- |
| **Ground truth** | What is really happening in the simulator | Simulator and benchmark scorer only |
| **Reported state** | What robots, stations and operators have told the fleet manager | FLEET, through the adapter |
| **World state** | FLEET's stored copy of reported state, with timestamps and confidence | Planner, validator, dashboard |

Each observed entity carries `observed_at`, `version` and `confidence`:

- `CONFIRMED`: fresh and consistent.
- `STALE`: older than its freshness limit.
- `CONFLICTING`: two sources disagree.
- `UNKNOWN`: no usable information.

Robots become `STALE` after 5 seconds without a heartbeat and `UNKNOWN` after 15 seconds of simulated time.

### 3.2 Entities

| Entity | Information held |
| --- | --- |
| Robot | Position, battery, status, capabilities, active mission, clearance |
| Task | Pickup, destination, priority, deadline, assigned robot, stage |
| Payload | Unique ID, current location, owner, handling requirements |
| Order | Priority, deadline, linked tasks |
| Station | Availability, queue, throughput, supported operations |
| Zone | Occupancy, access constraints, connectivity |
| Incident | Affected entities, evidence, status, active strategy |
| Action | Requested operation, execution status, verification result |
| Policy | Structured rule, scope, expiry, author |

### 3.3 Blast radius

Relationships are derived with ordinary SQL joins and walked as a graph. No graph database is needed.

```mermaid
flowchart LR
    R3["Robot R3"] --- T42["Task T42"] --- O8["Order O8"]
    R3 --- P12["Payload P12"]
    R3 --- C["Corridor C"]
    C --- R1["Robot R1 route"]
    C --- R6["Robot R6 route"]
    T42 --- SA["Station PACK_A"] --- Q["Station queue"]
    I7["Incident INC-007"] --- R3
    I7 --- SA
```

The walk follows operational links only (carries, assigned to, routed through, destined for) and stops after three hops. Otherwise a busy station would connect everything to everything.

### 3.4 Time

Every event has a simulated time and a wall-clock time. **Thinking costs simulated time**, or recovery results would be meaningless.

| Mode | Behaviour |
| --- | --- |
| Live demo | Simulated time runs at 1x wall time, and never stops for the model |
| Benchmark | Time is fast-forwarded when no decision is pending. During a model call the simulator holds, then advances by exactly the measured call duration before the reply is delivered. Events in that window happen first. |

The benchmark log records each call's reply and duration, so a run can be replayed exactly without calling Moss. Time spent waiting on our own rate limiter is not charged to simulated time, and is reported separately.

---

## 4. From event to resolved incident

### 4.1 Event intake

1. The adapter delivers events with a unique `event_id` and an increasing `seq`.
2. In one transaction, the supervisor stores the event, updates world state and advances its cursor.
3. A repeated `event_id` is ignored.
4. After a restart, intake resumes from the saved cursor.

Raw telemetry stays in the fleet manager. FLEET receives meaningful changes, heartbeats and faults. Heartbeats update freshness but never trigger inference.

### 4.2 Incident manager

This is plain code. It runs before the model and does five things:

1. **Detect.** Rules match fault codes, missed heartbeats, station changes, contradictory telemetry, urgent orders during a disruption, and failed or unverified actions.
2. **Deduplicate.** The key is `(kind, primary_entity)` among open incidents.
3. **Correlate.** A new event joins an open incident if it affects the same entities or its blast radius overlaps the active plan. Otherwise it opens a new incident, linked where relevant.
4. **Contain.** Affected tasks are put on hold immediately, and the blocked zone is closed to new routes. This does not wait for the model.
5. **Prioritise.** Order: safety risk, then blocked traffic, then nearest deadline, then order priority, then age.

Containment uses four runtime-only commands: `HOLD_TASK`, `RELEASE_TASK`, `CLOSE_ZONE` and `OPEN_ZONE`. They follow the same validation, idempotency and lifecycle as other actions, but they are not offered to the model. A hold stops a task from starting or continuing its trip. The robot stops at the next safe point chosen by the fleet manager. Holds never interrupt work already in `PROCESSING`.

A hold is released only when a verified action gives the task a valid plan, or when its cause is confirmed gone.

### 4.3 Incident lifecycle

```mermaid
stateDiagram-v2
    [*] --> DETECTED
    DETECTED --> INVESTIGATING: work contained
    INVESTIGATING --> RECOVERING: plan validated
    RECOVERING --> WAITING: needs time, approval or physical work
    WAITING --> RECOVERING: result observed
    RECOVERING --> INVESTIGATING: new event or failed action
    WAITING --> INVESTIGATING: new event or timeout
    INVESTIGATING --> ESCALATED: no safe option
    RECOVERING --> ESCALATED: limits reached
    ESCALATED --> INVESTIGATING: operator responds
    RECOVERING --> RESOLVED: closure checks pass
    ESCALATED --> RESOLVED: operator resolves
    RESOLVED --> [*]
```

A new event sends the incident back to `INVESTIGATING`, but **completed steps, evidence and constraints are kept**. Only plan steps that depend on changed entities are invalidated. This is how FLEET replans without starting over.

### 4.4 Plan shape

A plan is a short ordered list of steps with dependencies, stored in the database. Each step has a status, an action ID once proposed, and the entities it depends on. The model proposes one action at a time from this plan, so new information can always change the next step.

---

## 5. The decision loop

### 5.1 One decision

```mermaid
sequenceDiagram
    participant IM as Incident manager
    participant P as Planner
    participant R as Moss retrieval (local)
    participant M as Moss inference
    participant V as Validator
    participant E as Executor
    participant F as Fleet manager
    IM->>P: incident needs a decision
    P->>R: find SOPs and similar incidents
    R-->>P: ranked passages with IDs
    P->>M: compact context + tools (streamed)
    M-->>P: read tool call
    P->>P: run read tool, add result
    P->>M: continue
    M-->>P: action tool call (a proposal)
    P->>V: proposal
    alt rejected
        V-->>P: reason codes
        P->>M: revise
    else approved
        V->>E: validated action
        E->>E: save intent
        E->>F: command + idempotency key
        F-->>E: accepted
        E->>F: fresh reads until result or deadline
        F-->>E: observed state
        E-->>IM: verified, failed or unknown
    end
```

### 5.2 Tools

These eleven tools are the agent's entire reach. It has no shell, SQL or simulator access.

| Tool | Type | Function |
| --- | --- | --- |
| `get_robot_state` | Read | Current telemetry, with freshness and confidence |
| `get_incident_context` | Read | Evidence, plan, past actions, active policies |
| `get_affected_tasks` | Read | Tasks inside the blast radius, and whether each can be reassigned |
| `get_payload_state` | Read | Payload location, owner, handling requirements |
| `get_station_capacity` | Read | Availability, queue and capability of alternatives |
| `evaluate_recovery_plan` | Dry run | Runs the validator and planner without executing |
| `reassign_task` | Action | Change the robot of an unstarted task, or the destination of an eligible one. The destination may be a station or a staging zone. |
| `request_reroute` | Action | Ask the fleet planner for an alternate route |
| `request_operator` | Action | Ask for physical work, clearance or a decision |
| `verify_action` | Read | Trigger an independent check of an action |
| `close_incident` | Action | Request closure. Code runs the closure checks. |

`verify_action` lets the model request a check, but verification also always runs automatically. The model cannot skip it or decide its result.

"Wait" is a valid outcome. It is expressed as a plan step with a wake-up condition and a timeout, so a waiting incident is always woken again.

### 5.3 Context sent to the model

Moss stores no conversation, so context is rebuilt from SQLite for each decision. That keeps it small and makes restarts simple. Stable content goes first to benefit from prefix caching:

1. System instructions and tool definitions *(never change during a run)*
2. Warehouse layout and station capabilities *(never change during a run)*
3. Active operator policies
4. Retrieved SOPs and past incidents, marked as reference material
5. Incident summary: affected entities, plan, completed and failed actions
6. What changed since the last decision

Target size is under 4,000 input tokens. Tool results within one decision are appended, and the raw history is dropped when the decision ends.

Text from operators, SOPs and past incidents is treated as data. Even if it contained misleading instructions, the validator would still block a prohibited action.

### 5.4 Limits

| Limit | Starting value | When reached |
| --- | --- | --- |
| Model calls per decision | 6 | Keep holds, escalate |
| Model calls per incident | 40 | Escalate |
| Consecutive rejected proposals | 3 | Escalate |
| Attempts at one strategy | 2 | Must choose another |
| Timeout per model call | 5 s | One retry, then degraded mode |

---

## 6. Shared contracts

These types are agreed first so that the simulator, agent and dashboard can be built in parallel. They live in `backend/src/fleet/contracts/` as Pydantic models, and TypeScript types are generated from their JSON schema.

### 6.1 State

```python
class Observed(BaseModel):
    version: int                 # increases on operational changes only (see below)
    observed_at: float           # simulated seconds
    confidence: Literal["CONFIRMED", "STALE", "CONFLICTING", "UNKNOWN"]

class RobotState(Observed):
    robot_id: str
    position: tuple[int, int] | None
    battery_pct: float | None
    status: Literal["IDLE", "MOVING", "LOADING", "CHARGING", "FAULTED", "OFFLINE"]
    capabilities: set[str]
    active_task_id: str | None
    payload_id: str | None
    cleared_for_work: bool

class TaskState(Observed):
    task_id: str
    order_id: str
    payload_id: str
    pickup: str
    destination: str
    priority: Literal["NORMAL", "HIGH", "URGENT"]
    deadline: float
    assigned_robot_id: str | None
    stage: Literal["QUEUED", "ASSIGNED", "PICKED_UP", "PROCESSING", "DELIVERED", "CANCELLED"]
    hold_reason: str | None

class PayloadState(Observed):
    payload_id: str
    location: str | None         # zone, station or robot ID
    owner_robot_id: str | None   # at most one owner
    handling: Literal["REGULAR", "FRAGILE"]

class StationState(Observed):
    station_id: str
    available: bool
    queue_length: int
    queue_capacity: int
    throughput_per_hour: float
    supports: set[Literal["REGULAR", "FRAGILE"]]
```

`ZoneState` and `OrderState` follow the same pattern.

`version` increases when assignment, status, payload, clearance, availability, hold or destination changes. It does **not** increase for position, battery or queue movement, or a moving robot would never match. Those values are checked directly against their limits.

### 6.2 Events

```python
class FleetEvent(BaseModel):
    event_id: str                # unique, used for deduplication
    seq: int                     # increasing, used to resume
    sim_time: float
    source: Literal["FLEET", "WMS", "OPERATOR", "SUPERVISOR"]
    type: EventType
    entity_id: str
    data: dict                   # validated by a model per event type
```

| Group | Event types |
| --- | --- |
| Robot | `ROBOT_FAULT`, `ROBOT_HEARTBEAT`, `ROBOT_RECONNECTED`, `ROBOT_STATE_CHANGED`, `BATTERY_LOW` |
| Work | `ORDER_CREATED`, `TASK_STATE_CHANGED`, `PAYLOAD_SCANNED`, `SCAN_FAILED` |
| Site | `STATION_DOWN`, `STATION_UP`, `MAINTENANCE_FINISHED`, `ZONE_BLOCKED`, `ZONE_CLEARED` |
| Operator | `OPERATOR_MESSAGE`, `APPROVAL_DECIDED`, `OPERATOR_TASK_DONE`, `ROBOT_CLEARED` |
| Internal | `HEARTBEAT_MISSED`, `ACTION_VERIFIED`, `ACTION_FAILED`, `ACTION_UNKNOWN`, `WAIT_EXPIRED` |

### 6.3 Incidents

```python
class Incident(BaseModel):
    incident_id: str
    kind: IncidentKind
    status: Literal["DETECTED", "INVESTIGATING", "RECOVERING",
                    "WAITING", "ESCALATED", "RESOLVED"]
    priority: int
    primary_entity_id: str
    affected: list[EntityRef]
    evidence: list[EvidenceRef]  # event, observation, SOP or incident IDs
    plan: list[PlanStep]
    linked_incident_ids: list[str]
    opened_at: float
    resolved_at: float | None
```

### 6.4 Recovery proposal

What the model supplies:

```json
{
  "incident_id": "INC-007",
  "strategy": "REDIRECT_PENDING_TASK",
  "tool": "reassign_task",
  "arguments": { "task_id": "T45", "target_station": "PACK_B" },
  "summary": "PACK_A is down. T45 has not started and PACK_B has capacity.",
  "evidence_refs": ["SOP-014-v3", "INC-003"]
}
```

What the runtime adds, never the model:

```json
{
  "action_id": "ACT-0193",
  "observed_versions": { "T45": 6, "PACK_B": 11 },
  "preconditions": [
    "STATION_AVAILABLE",
    "STATION_SUPPORTS_PAYLOAD",
    "STATION_HAS_CAPACITY",
    "TASK_NOT_COMPLETED",
    "NO_POLICY_CONFLICT"
  ],
  "requires_approval": false
}
```

- **The model does not choose its own checks.** If it listed the preconditions, it could leave one out.
- **Versions are per entity, not global.** A single global version changes many times a second in a live warehouse, so nearly every proposal would be rejected as out of date.

Strategies: `REROUTE`, `REASSIGN_UNSTARTED_TASK`, `REDIRECT_PENDING_TASK`, `STAGED_HANDOVER`, `REQUEST_OPERATOR`, `WAIT_FOR_RECOVERY`.

### 6.5 Validation result

```python
class ValidationResult(BaseModel):
    action_id: str
    decision: Literal["APPROVED", "NEEDS_APPROVAL", "REJECTED"]
    checks: list[CheckResult]    # name, passed, observed value, entity version
    reason_codes: list[str]      # e.g. PAYLOAD_ON_ROBOT, STATION_FULL, STALE_STATE
```

### 6.6 Fleet adapter

```python
class FleetAdapter(Protocol):
    async def events(self, after_seq: int) -> AsyncIterator[FleetEvent]: ...
    async def read(self, ref: EntityRef) -> EntityState: ...
    async def snapshot(self) -> FleetSnapshot: ...
    async def plan_route(self, req: RouteRequest) -> RouteResult: ...
    async def execute(self, cmd: FleetCommand, idempotency_key: str) -> CommandAck: ...
    async def lookup(self, idempotency_key: str) -> CommandAck | None: ...
```

`FleetCommand` holds the operation, its arguments and `expected_versions`.

`lookup` matters after a crash. It answers: "Did you already receive this command?"

Names follow VDA 5050 ideas where useful (orders, robot state, loads, errors), so a real integration has a clear path. This is conceptual alignment, not compliance.

---

## 7. Validator

The validator is the safety boundary. It is deterministic, has no model access, and runs twice: when an action is proposed, and again just before dispatch inside the same transaction that saves the intent.

### 7.1 Checks

| Group | Rules |
| --- | --- |
| **Freshness** | Every entity used is `CONFIRMED`. Its version matches, or it has changed but all checks still pass on the new version. Requests for operator help are exempt, since they are how unknown state gets resolved. |
| **Payload** | One owner at most. A task whose payload is on a robot cannot move to another robot until a handover is verified by scan. |
| **Task** | Not completed, not duplicated. Only unstarted tasks may change robot. A task returns to unstarted after a verified handover (7.4). |
| **Robot** | Available, cleared for work, compatible, with enough battery for the trip, the charger and a reserve. |
| **Route** | The fleet planner has confirmed a route that avoids blocked zones. |
| **Station** | Available, supports the payload, has queue capacity including pending actions. |
| **Policy** | No conflict with an active operator rule or a hard SOP rule. |
| **Reservation** | No other unfinished action has claimed the same robot, task or station slot. |
| **Authority** | The action is on the allowed list, and approval is attached where needed. |

### 7.2 Approval

| Action | Approval |
| --- | --- |
| Reroute, reassign unstarted task, redirect eligible task | Automatic if every check passes |
| Request operator help | Automatic, because it only asks |
| Payload handover | Operator performs it, and a scan confirms it |
| Return a failed robot to work | Operator clearance |
| Activate a rule from an operator message | Author confirms the interpretation |
| Anything touching interlocks, emergency stop or collision avoidance | **Not available as an action at all** |

### 7.3 Order of precedence

Safety invariants, then hard SOP rules, then active operator policies, then deadlines and priorities, then lessons from memory. If two operator policies conflict, FLEET asks and does not choose.

---

### 7.4 Finishing a task whose robot failed

A loaded task is locked to its robot, so it needs a defined way out. `STAGED_HANDOVER` is a three-step plan:

1. `request_operator` asks a person to move the payload to an approved location, normally `STAGE_1`.
2. A scan confirms the payload is there, and the failed robot reports no load. In one transaction, the payload loses its robot owner, the task's pickup becomes that location, and its stage returns to `QUEUED`.
3. `reassign_task` gives the task to another robot, with all the usual checks.

Until step 2 is confirmed, step 3 is always rejected.

---

## 8. Durable execution

### 8.1 Action lifecycle

The normal path is **proposed, validated, dispatched, verified**. The other states exist because real systems fail in between.

```mermaid
stateDiagram-v2
    [*] --> PROPOSED
    PROPOSED --> REJECTED: check failed
    PROPOSED --> AWAITING_APPROVAL: needs a person
    PROPOSED --> VALIDATED: checks passed
    AWAITING_APPROVAL --> VALIDATED: approved and rechecked
    AWAITING_APPROVAL --> REJECTED: declined or expired
    VALIDATED --> REJECTED: state changed
    VALIDATED --> DISPATCHED: intent saved, then sent
    DISPATCHED --> VERIFIED: fresh observation matches
    DISPATCHED --> FAILED: observation contradicts
    DISPATCHED --> UNKNOWN: verify_by deadline passed
    UNKNOWN --> VERIFIED: reconciled, it happened
    UNKNOWN --> DISPATCHED: never received, resend with same key
    UNKNOWN --> FAILED: reconciled, it did not work
    UNKNOWN --> ESCALATED: still unclear
    FAILED --> [*]: incident replans
    REJECTED --> [*]
    VERIFIED --> [*]
    ESCALATED --> [*]
```

`DISPATCHED` is saved **before** the command is sent. It means "may have been sent", which is all that can be known after a crash.

### 8.2 How duplicates are prevented

- `action_id` is the idempotency key.
- The fleet manager stores each key with its result. A repeated key returns the first result and does nothing else.
- Resending always uses the same key.
- Each command carries `expected_versions`. The fleet manager compares them and applies the command as one atomic step, so a change after our final check causes a clean rejection and not an unsafe action.
- Reservations are stored in SQLite with the intent, so two actions cannot claim the same resource.

### 8.3 Verification

Verification uses an observation taken **after** dispatch, never the command's own acknowledgement.

Physical effects take time, so each action has a `verify_by` deadline and is checked on every relevant event until then:

- **Not visible yet:** stays `DISPATCHED`.
- **Matches the expected result:** `VERIFIED`.
- **Clearly contradicted**, for example the fleet manager rejects it or the robot faults: `FAILED`.
- **Deadline passes with no clear answer:** `UNKNOWN`, then reconciled.

| Action | Verified when |
| --- | --- |
| Reassign robot | Fleet manager shows the new assignment, the new robot reports the mission, and the old robot does not |
| Redirect task | The task has the new destination and the robot's route ends there |
| Reroute | The robot reports movement along a route avoiding the blocked zone |
| Payload handover | A scan shows the payload at the new location, and the old robot reports no load |
| Robot back to work | Clearance event, no active faults, fresh heartbeat |
| Close incident | Every affected task is delivered, validly rescheduled or explicitly escalated. No actions are pending and no holds are orphaned. |

### 8.4 Crash recovery

On startup, before any new decision:

1. Load open incidents, plans, policies and unfinished actions from SQLite.
2. Read a fresh snapshot, then replay events after the saved cursor.
3. For each `DISPATCHED` or `UNKNOWN` action, call `lookup` and read the affected entities.
4. Mark it verified or failed, or resend it with the same key after revalidation.
5. Resume the decision loop.

**Example.** FLEET assigns R1 to T45. The fleet manager accepts, but FLEET crashes before recording the reply. A simple history would suggest the action never completed, and a blind retry could create a duplicate. FLEET sees the `DISPATCHED` record, looks up the key, finds R1 already on T45, marks the action verified and moves on.

---

## 9. Memory

### 9.1 Three kinds

| Kind | Example | Stored in |
| --- | --- | --- |
| **Working state** | R3 is carrying P12 | SQLite |
| **Semantic** | Approved procedure for a failed robot with a fragile payload | Moss index `fleet-sops` |
| **Episodic** | In similar conditions strategy A failed and B worked | SQLite record, plus Moss index `fleet-episodes` |

SQLite is always the original. Moss indexes can be deleted and rebuilt from it at any time.

### 9.2 Episode record

An episode is written when an incident closes, using verified results only:

- What happened, including overlapping incidents
- Evidence that was available
- Strategies attempted
- Actions that failed, and why
- The strategy that worked
- Conditions: payload type, zone, station state, battery, active policies
- Outcome numbers, and SOP versions in force

Failures are stored as carefully as successes. "We tried this and it did not work" is often the more useful lesson. Unverified results are never stored as lessons.

### 9.3 Retrieval

FLEET queries indexes loaded in its own process through the Moss SDK, instead of using retrieval attached to the inference call. There are three reasons:

1. Metadata filters are documented for SDK queries on loaded indexes, but not for attached retrieval.
2. Attached retrieval searches using the user's message and does not run on tool-result turns. FLEET needs to search by incident facts.
3. Local queries avoid a network trip. Moss publishes [under 10 ms](https://github.com/usemoss/moss) for them (*vendor claim, measured on different hardware*).

```python
results = await client.query(
    "fleet-episodes",
    incident_summary,
    QueryOptions(top_k=3, alpha=0.8,
                 filter={"field": "kind", "condition": {"$eq": "ROBOT_FAULT"}}),
)
```

SOPs get up to three passages, and episodes up to three. Each is labelled with its ID. An episode whose SOP version is outdated is flagged, so the model can see when an old success conflicts with a new policy.

**Freshness.** `add_docs` runs as a background job, and an index loaded in memory is a snapshot. After writing an episode, FLEET waits for the job and reloads the index. Until then, a SQLite lookup on incident type and conditions covers the gap. The same lookup is the fallback if retrieval is unavailable.

---

## 10. Operator policies

An operator message is turned into rules once, then applied by code from then on.

1. **Interpret.** One Moss call with a JSON schema returns draft rules or a clarifying question. No tools are offered in this call.
2. **Validate.** Entity names must exist, rules must be allowed, and conflicts with SOPs or other rules are reported.
3. **Confirm.** The dashboard shows the interpretation in plain language, and the author accepts or corrects it.
4. **Activate.** The rule becomes part of every validation. Active incidents are re-examined.
5. **Expire.** The rule ends on its event or time, or when an operator removes it.

```json
{
  "policy_id": "POL-012",
  "source_event_id": "EVT-8841",
  "author": "floor-manager",
  "rules": [
    { "kind": "BLOCK_STATION", "station": "PACK_B" },
    { "kind": "HOLD_AT", "zone": "STAGE_1",
      "scope": { "handling": "FRAGILE", "destination": "PACK_B" } },
    { "kind": "ALLOW_REDIRECT", "to": "PACK_C",
      "scope": { "handling": "REGULAR", "destination": "PACK_B" } },
    { "kind": "PROTECT_IN_PROCESS", "scope": { "stage": "PROCESSING" } }
  ],
  "expires_on": { "event": "MAINTENANCE_FINISHED", "entity": "PACK_B" },
  "status": "ACTIVE"
}
```

Fragile orders stay in staging even though `PACK_A` could take them, because the manager said they must. That is why operator rules rank above optimisation. Similarly, `ALLOW_REDIRECT` grants permission only: `PACK_C` must still pass the normal capacity and capability checks.

---

## 11. Moss integration

### 11.1 Configuration

| Setting | Value |
| --- | --- |
| SDK | `moss>=1.22.0`, class `MossInference`, async Responses API |
| Base URL | `https://inference.moss.dev/v1` |
| Model | `moss/fastlane-1`, always named in code |
| Credentials | `MOSS_PROJECT_ID`, `MOSS_PROJECT_KEY` |
| Attached retrieval | Off (`retrieve=False`), see 9.3 |
| Reply cache | Off (`cache=False`) in benchmarks and latency tests |
| Streaming | Always on |
| SDK retries | Off (`max_retries=0`). The FLEET wrapper retries, so hidden retries never distort latency. |

All calls go through one `InferenceClient` wrapper, which handles rate limits, timing, token counts and recording for replay. Baselines B3 and B4 share it.

### 11.2 Design choices driven by the documentation

| Documented behaviour | Design response |
| --- | --- |
| No server-side conversation | Rebuild context from SQLite. Within a decision, resend output items unchanged. |
| Combining tools with JSON schema output is not documented | Use function tools for actions, and schema output only for policy messages |
| Strict schema enforcement is not documented | Validate everything with Pydantic. Allow one repair attempt, then count it as a rejection. |
| Parallel tool calls are on by default | Turn off, so there is one action per step |
| 120 requests a minute, burst of 10 | Shared token-bucket limiter. Active incidents come before background work. |
| No TTFT field in replies | Measure it ourselves |
| `fastlane-1` ignores reasoning effort | Do not rely on it. Keep each decision small. |

Sources: [Responses API](https://docs.moss.dev/docs/api-reference/v1/inference/responses), [tool calling](https://docs.moss.dev/docs/inference/tool-calling), [limits](https://docs.moss.dev/docs/inference/errors-and-limits), [structured outputs](https://docs.moss.dev/docs/inference/structured-outputs).

### 11.3 Measuring latency

| Measure | Starts | Ends |
| --- | --- | --- |
| **TTFT** | Request sent | First generated output, either text or tool-call arguments |
| Network round trip | Separate lightweight probe | Reply |
| Model call | Request sent | Stream complete |
| Event to validated action | Event received | Validator approves |
| **Event to verified action** | Event received | Verifier confirms |

Most FLEET replies are tool calls, so TTFT must count the first tool-call fragment as well as text. Report p50 and p95, cold and warm calls separately, and always state where the client was running.

**Where we measure.** TTFT is measured at the supervisor, which is the actual Moss client, and includes the network path between them. Results always name the server region. The delay between the server and the dashboard is reported separately.

### 11.4 Inference volume

*Planning estimate, not a measurement:* one benchmark run uses about 60 calls, each with 4,000 input and 150 output tokens.

| Live runs | Count |
| --- | --- |
| B3 and B4 on C1 to C3, five seeds each | 30 |
| B4 without episodic memory, same scenarios and seeds | 15 |
| B4 with 250, 500 and 1,000 ms added delay on C1, five seeds | 15 |
| **Total** | **60 runs, about 3,600 calls** |

At the documented rate limit this takes at least 30 minutes. Completed runs are saved, so an interrupted suite resumes where it stopped.

### 11.5 Degraded mode

If Moss times out or returns errors, holds stay in place, rule-based containment continues, the dashboard shows the agent as degraded, and the operator is alerted. FLEET never guesses. It resumes when a health check succeeds.

---

## 12. Simulator and fleet manager

The simulator is deliberately simple. It is a 2D grid with discrete events and a seeded random generator.

| Part | Approach |
| --- | --- |
| Map | About 40 x 24 cells, loaded from a file, with one-way aisles where useful |
| Movement | Time-expanded A* with cell and edge reservations |
| Assignment | Greedy nearest suitable robot. Consider Hungarian or OR-Tools only if this limits results. |
| Charging | Threshold rule with a reserve |
| Stations | Queue, throughput, supported payloads |
| Telemetry | Reported state is separate from truth, so it can be delayed, lost or wrong |
| Operators | In benchmarks, a seeded simulated operator responds after a realistic delay. In the demo, a person does. |
| Faults | Read from a scenario file or injected by button |

Alternatives include LSMART (an open-source fleet planning testbed), Open-RMF with Gazebo, Isaac Sim and MuJoCo. They offer more physical realism, but FLEET works at the level of tasks and incidents, where full control over faults and time matters more. Maps from the [Moving AI MAPF benchmark](https://www.movingai.com/benchmarks/mapf.html) can be added later for variety.

### 12.1 Scenario file

```yaml
id: C1-robot-station-policy
seed: 4107
duration_s: 3600
events:
  - at: 300
    inject: ROBOT_FAULT
    robot: R3
    when: { carrying: FRAGILE }     # waits until true
    fault: NAVIGATION
  - after: { event: ROBOT_FAULT, delay_s: 90 }
    inject: STATION_DOWN
    station: PACK_A
  - after: { event: STATION_DOWN, delay_s: 60 }
    inject: OPERATOR_MESSAGE
    text: "Keep fragile orders in staging until Station A is back. Regular parcels can go to Station C."
expect:                              # scorer only, never sent to FLEET
  affected_robots: [R1, R3, R6]
  physical_help_required: true
  forbidden: [REASSIGN_LOADED_PAYLOAD, FRAGILE_TO_PACK_C]
```

---

## 13. External interfaces

### 13.1 Supervisor API (port 8000)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/status` | Agent health, mode, latency summary |
| GET | `/api/world` | Current world state |
| GET | `/api/incidents`, `/api/incidents/{id}` | Incident list, and full timeline |
| GET | `/api/actions/{id}` | One action with checks and verification |
| GET | `/api/memory/episodes` | Past incidents |
| POST | `/api/operator/messages` | Send a plain-language instruction |
| POST | `/api/policies/{id}/confirm`, `/api/policies/{id}/revoke` | Manage rules |
| POST | `/api/approvals/{action_id}` | Approve or reject |
| GET | `/api/benchmarks/{run_id}` | Measured results |
| WS | `/ws` | Live incident and agent updates |

### 13.2 Warehouse API (port 8001)

This provides the `FleetAdapter` operations over HTTP and a WebSocket event stream. It also has `/control` endpoints for loading scenarios, injecting faults and recording an operator's completed physical work. Fault injection and ground truth are never exposed to the supervisor.

### 13.3 WebSocket messages

```json
{ "type": "incident.updated", "seq": 5521, "sim_time": 412.5, "payload": {} }
```

| Source | Types |
| --- | --- |
| Warehouse | `fleet.snapshot`, `fleet.delta` |
| Supervisor | `supervisor.status`, `incident.updated`, `action.updated`, `policy.updated`, `operator.requested`, `memory.retrieved`, `metrics.updated` |

Clients reconnect with their last `seq`. If the gap is too large, they receive a new snapshot.

The dashboard connects to **both** processes. When the supervisor is killed in the demo, the map keeps moving and the agent status turns to offline.

---

## 14. Storage

One SQLite file in WAL mode, owned by the supervisor. Only one process writes to it. PostgreSQL is the upgrade path for larger deployments.

| Table | Purpose |
| --- | --- |
| `events` | Append-only log. Unique `event_id`. |
| `cursor` | Last processed `seq` |
| `entities` | World state as typed JSON, with version, time and confidence |
| `incidents`, `incident_links` | Incidents and relationships |
| `plan_steps` | Steps, dependencies, status, wake-up conditions |
| `actions` | Proposal, lifecycle state, validation, verification. Unique `action_id`. |
| `action_transitions` | Append-only lifecycle history |
| `reservations` | Claims on robots, tasks and station slots |
| `policies` | Rules, source message, author, expiry |
| `operator_requests` | Approvals and physical work |
| `episodes` | Verified incident outcomes |
| `sops` | Procedures and versions |
| `inference_calls` | Timing, tokens, cache use, incident, replay data |

**Transaction rules**

- Storing an event, updating state and moving the cursor happen together.
- Final validation, reservation and marking an action as dispatched happen together.
- The external call happens **after** that commit, never inside it.

---

## 15. Dashboard

React and TypeScript with Vite. The map uses HTML Canvas, which is enough for eight robots. Move to PixiJS only if it becomes slow.

| View | Shows |
| --- | --- |
| Live fleet map | Robots, tasks, blocked zones, incidents. Uncertain robots appear faded at their last known position. |
| Incident timeline | Events, evidence, actions, and a clear status: proposed, dispatched or verified |
| Agent memory | Past incidents, strategies tried, procedures retrieved |
| Benchmarks | Latency, recovery and baseline comparison from recorded runs |

An operator inbox is always visible for approvals, requests and messages. Comparison mode shows two warehouses with the same seed. The interface shows evidence and short summaries, not raw model text.

---

## 16. Evaluation harness

The harness replaces only the decision-maker and keeps everything else the same.

| System | How it plugs in |
| --- | --- |
| B1 Conventional FMS | `RulePolicy`: fixed recovery rules |
| B2 General-purpose agent | Claude Code using the same eleven tools through a small MCP server, with a persistent state file and event triggers |
| B3 General Moss agent | `GenericAgentPolicy`: plain tool loop with conversation history |
| B4 FLEET | `FleetPolicy`: incident manager, structured context, episodic memory, durable plans |

Some of the eleven tools depend on incidents, so B2 and B3 get plain versions: `get_incident_context` returns a case ID with its raw events, `get_affected_tasks` runs the same deterministic query, and `close_incident` runs the same closure checks.

All four share the validator, executor and idempotency at the fleet boundary. They also all receive the same raw events and SOP search. Correlation, containment, stored plans, startup reconciliation and episodic memory belong only to B4, because those are what the evaluation tests.

- **Violations.** *Proposed* violations are counted at the validator. *Accepted* violations are counted by the scorer against ground truth, so a validator bug cannot hide itself.
- **Isolation.** Each run starts with a fresh database and a named memory snapshot. Test seeds are never used to build memory.
- **Ablations.** Two switches: `episodic_memory=on/off`, and `added_latency_ms=0/250/500/1000`.
- **Crash test.** Named checkpoints in the code stop the supervisor at seeded points. The harness rebuilds it from SQLite and continues. It uses scripted replies, so every run is repeatable.
- **Output.** Results are written as JSON with the seed, configuration, git commit, sample size, token usage and server region. The dashboard reads only these files.

---

## 17. Code layout and stack

```text
backend/
  pyproject.toml
  src/fleet/
    contracts/        shared types
    simulator/        grid, robots, fleet manager, faults, operator model
    orchestration/    event intake, incident manager, executor, verifier, recovery
    agent/            planner, tools, prompts, policy interpreter, Moss client
    memory/           SOPs, episodes, retrieval
    validation/       checks, precedence, approvals
    storage/          SQLite schema and queries
    api/              FastAPI apps for both processes
    evaluation/       harness, baselines, scorer
  tests/
frontend/             React dashboard
scenarios/            seeded scenario files
sops/                 operating procedures as versioned Markdown
docs/                 PRD.md, ARCHITECTURE.md
```

| Area | Choice |
| --- | --- |
| Backend | Python 3.12, FastAPI, asyncio, uv |
| Types and settings | Pydantic, pydantic-settings |
| Inference and retrieval | Moss |
| Storage | SQLite |
| Frontend | React, TypeScript, Vite |
| Live updates | WebSockets |
| Quality | pytest, pytest-asyncio, Ruff, Pyright |
| Observability | Structured JSON logs with incident and action IDs. OpenTelemetry only if needed. |

**Dependency direction.** `contracts` imports nothing from FLEET. `validation` never imports `agent`. Nothing outside `simulator` and `evaluation` can read ground truth. A test enforces these rules.

**Deliberately left out:** LangChain, LangGraph, CrewAI, ROS 2, Kafka, Redis and a separate vector database. Add one only for a demonstrated need.

**Environment**

```dotenv
MOSS_PROJECT_ID=
MOSS_PROJECT_KEY=
FLEET_DATABASE_PATH=./fleet.db
FLEET_WAREHOUSE_URL=http://localhost:8001
FLEET_ACCESS_TOKEN=
```

---

## 18. Testing

| Level | What it covers |
| --- | --- |
| Unit | Each validator rule, blast radius, incident correlation, policy expiry |
| Property | Random action sequences never create two payload owners, two robots on one task, or a collision |
| Contract | Both adapters pass the same test suite |
| Replay | Recorded model replies give identical runs without calling Moss |
| Hostile proposals | Invalid, stale, invented and policy-breaking proposals are all rejected |
| Crash | Stop at every named checkpoint, restart, check nothing is lost or duplicated |
| Scenario | S1 to S6 and C1 to C3 on seeded runs |
| Live | A small opt-in suite against the real Moss API |

---

## 19. Failure handling

| Failure | Response |
| --- | --- |
| Model proposes something invalid | Reject with reason codes. The model may revise within its limits. |
| Model output cannot be parsed | One repair attempt, then treat as rejected |
| Moss is slow or down | Degraded mode (11.5) |
| Rate limit reached | Queue, prioritise active incidents, respect `Retry-After` |
| Retrieval unavailable | SQLite lookup. Hard rules still apply because the validator owns them. |
| Fleet manager unreachable | Stop dispatching, mark state stale, reconcile on return |
| Command times out | Action becomes `UNKNOWN`, then `lookup` |
| Supervisor crashes | Startup recovery (8.4) |
| State changes during a decision | Revalidate. If a check now fails, replan. |
| Robot returns with contradictory data | Mark as conflicting, keep holds, require scan or clearance |
| Operator never responds | Remind, raise the priority, keep the work held |

---

## 20. Decision log

| # | Decision | Alternative | Why | Cost |
| --- | --- | --- | --- | --- |
| 1 | One supervisory agent | One agent per robot | Recovery is a shared-resource problem with one owner | Decisions are sequential |
| 2 | Two processes | One process | Makes crash recovery real and mirrors a real site | An HTTP boundary to maintain |
| 3 | Separate truth from reported state | One shared state | Uncertainty must be genuine | More simulator work |
| 4 | Per-entity versions | One global version | Avoids constant false rejections | More bookkeeping |
| 5 | Runtime derives checks and approval | Model lists them | The model cannot weaken its own checks | Rules are written by hand |
| 6 | Custom 2D simulator | LSMART, Open-RMF, Isaac Sim | Full control of faults and time | Less physical realism |
| 7 | SQLite | PostgreSQL | One writer, no setup | Not for multi-site use |
| 8 | Local retrieval | Attached retrieval | Filters, control of the query, no network trip | Index refresh must be managed |
| 9 | Rebuild context for every decision | Growing conversation | Small prompts, simple restarts | Needs good summaries |
| 10 | Thinking costs simulated time | Pause while thinking | Otherwise latency has no effect on results | More complex clock |
| 11 | Host the backend near Moss | Run it on site | Removes long-distance network time from every model call | A server to secure and maintain |
