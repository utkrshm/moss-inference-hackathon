# FLEET - Product Requirements Document

**An autonomous incident recovery agent for warehouse robot fleets.**

| | |
| --- | --- |
| Event | Moss Inference Hackathon (Bengaluru Edition) |
| Track | Long-Horizon Agents |
| Version | 1.0 |
| Companion | [ARCHITECTURE.md](ARCHITECTURE.md) covers how the system is built |

**How to read the numbers.** Every number is marked as a *target* (what we aim for), an *illustration* (an example to explain an idea) or a *vendor claim* (published by someone else). Measured results will be reported separately.

---

## 1. Summary

Warehouse robots work well until something goes wrong. When a robot breaks down, a station closes and urgent orders keep arriving, a person usually has to work out what happened and put things back on track.

FLEET takes on that job. It watches a robot fleet, notices when something breaks, investigates, works out what is affected, and coordinates a safe recovery. It then checks that the recovery really worked and remembers the result for next time.

FLEET is **not** a fleet management system. It is a recovery layer that sits on top of one. The easiest comparison is a site reliability engineer (SRE), but for physical robots.

> We aren't building an AI that performs a long task. We're building an AI that takes long-term responsibility for an evolving system, making fast, accountable decisions whenever the system changes.

The self-healing layer is the product. The simulated warehouse only exists to prove it.

---

## 2. The problem

### 2.1 Background

Picture a fulfilment warehouse with 50 autonomous mobile robots, or AMRs (*illustration*). They move inventory, bring goods to picking stations, deliver items to packing stations, replenish stock and take finished orders to dispatch.

A conventional fleet management system (FMS) already handles the routine side: assigning robots, coordinating traffic, managing charging and scheduling tasks. The trouble starts when events fall outside its predefined workflows.

### 2.2 What goes wrong

| Incident | Why it is hard |
| --- | --- |
| A robot breaks down while carrying a payload | Another robot cannot simply repeat the task, because the goods are stuck on the first robot |
| A station becomes unavailable | Several incoming deliveries need a new destination |
| A robot loses connectivity | Its location and the state of its payload become uncertain |
| A corridor becomes inaccessible | Existing assignments and deadlines may no longer hold |
| An urgent order arrives during a disruption | Priorities must be reconsidered |
| A container fails to scan at its destination | Delivery cannot be confirmed |
| A recovery action fails | A different strategy is needed |

Taken one at a time, ordinary automation can handle many of these. **The hard part is when several incidents interact, the information is incomplete, and no single predefined rule covers the whole situation.** That is where FLEET adds value.

### 2.3 What happens today

An operations supervisor receives alerts, reads logs, looks up procedures, works out which orders are affected, coordinates with other systems, and performs or approves each fix by hand. This is slow, and it gets much harder when failures overlap.

### 2.4 Problem statement

> Existing robotic fleet management systems efficiently automate routine operations, but complex operational disruptions can require manual investigation, coordination and intervention. We need a persistent, low-latency AI agent that can understand fleet-wide incidents, retrieve relevant operational knowledge, select validated recovery strategies and coordinate their execution while maintaining operational constraints.

### 2.5 Is this a real industry problem?

Yes, but it is not an empty market. Incident handling is already an established part of commercial robot operations (RobOps).

| Existing system | What it already covers |
| --- | --- |
| OTTO Fleet Manager | Task assignment, charging optimisation, congestion prevention, historical exception analysis |
| InOrbit | Robot observability, automated incident responses, remote intervention, historical diagnostics |
| Formant | Fleet monitoring, incident management, operator interventions |
| Open-RMF | Open-source multi-robot task planning, scheduling, fleet integration and traffic coordination |

FLEET does not claim to invent incident response. Its difference is narrower: **autonomous, context-sensitive recovery from compound incidents, across robots and operational systems, with persistent memory and verified execution.** It is not ordinary task allocation or path planning with an LLM attached.

---

## 3. Users and value

### 3.1 Users

| User | What they need from FLEET |
| --- | --- |
| **Operations supervisor** (primary) | Fewer manual investigations, and a clear view of what was done and why |
| **Floor manager** | To state a temporary rule in plain language and have it respected |
| **Floor technician** | A specific request when physical work is needed: which robot, which payload, where |

### 3.2 Target customers

- Third-party logistics companies (3PLs)
- Automated fulfilment centres
- Manufacturing facilities
- Robotics-as-a-Service providers
- Companies running mixed fleets from different robot manufacturers

### 3.3 Business value

FLEET should reduce mean time to recovery (MTTR), human interventions per operating hour, order delays caused by robot failures, unnecessary robot downtime, and repeat incidents caused by ineffective fixes. All five can be measured directly.

---

## 4. Why this needs a long-horizon agent

This section explains when an LLM is the right tool, and what a specialised agent adds over a general-purpose one.

### 4.1 Where an LLM is needed

Many events do not need one. FLEET uses the simplest tool that works.

| Situation | Right tool |
| --- | --- |
| Battery falls below a threshold | Conventional rule |
| Obstacle ahead and a valid alternate route exists | Classical path planner |
| Robot completes a delivery | Deterministic state update |
| Robot fails with contradictory telemetry while several deadlines are at risk | **Agent investigation** |
| Floor manager announces a constraint in natural language | **LLM interpretation**, then a validated constraint update |
| A recovery procedure that worked before now conflicts with a new policy | **Context-sensitive reasoning** |

If the only problems were low batteries and obstacles, a few `if` statements would be enough. The case for an LLM is the combination of unstructured information, changing conditions, hard constraints and ambiguous exceptions.

### 4.2 What a specialised agent adds

A general-purpose agent can already remember steps, use tools, split up tasks, run autonomously and resume. FLEET's advantage lies elsewhere.

The difference is the kind of work. A coding agent completes a bounded assignment and stops. An operational agent owns an evolving problem and keeps responding to outside events.

| Capability | General agent + basic sidecar | FLEET runtime |
| --- | --- | --- |
| Memory | Past actions and conversation history | Authoritative domain state and decision provenance |
| Scheduling | Scheduled or manually resumed | Event-driven prioritisation across active incidents |
| Actions | General-purpose tools | Validated, narrowly permissioned domain actions |
| Verification | Model reasoning, scripts, tests | Domain-specific acceptance criteria and invariants |
| Recovery | Retry or resume | Reconcile real external state, then compensate safely |
| Efficiency | General-purpose inference loop | Small decisions using minimal context |
| Concurrency | Parallel sessions | Shared-resource coordination with conflict prevention |

A well-engineered sidecar could implement the whole right-hand column. The result would be this runtime. The value is in the system around the model, not in the model alone.

At any moment FLEET must know which robots are executing which tasks, which resources are reserved, which actions have physically completed, which tasks can be reassigned without duplication, and which failures need a person. A conversation history is not an adequate source of truth for any of these.

### 4.3 Why fast inference matters

This problem has a **long operational horizon but a short decision horizon**. FLEET is responsible for hours or days, but each decision should take milliseconds to seconds. If the next event were eight hours away, a 200 ms response would not matter. Here, events arrive in quick succession and each recovery needs many small, sequential decisions.

| Average time to first token (TTFT) | Waiting for first tokens over 60 sequential calls |
| --- | --- |
| 1,000 ms | 60 s |
| 150 ms | 9 s |

*Illustration only. This is simple arithmetic that excludes generation, tool execution and concurrency. It is not a prediction of recovery time.* Section 10.6 describes how we test the real effect.

---

## 5. Goals and non-goals

### 5.1 Goals

1. Recover from **compound** incidents, not just isolated ones.
2. Replan when conditions change, without restarting the investigation.
3. Never let an unsafe or prohibited action through.
4. Know the difference between an action being requested, accepted and actually done.
5. Survive a crash in the middle of a recovery without losing or duplicating work.
6. Learn from verified outcomes, and measure whether that helps.
7. Prove the value against fair baselines on identical scenarios.

### 5.2 Non-goals

- Replacing the fleet manager, the path planner or robot navigation. Multi-agent path finding is mature: published work has evaluated [up to 1,000 agents in simulated warehouses](https://arxiv.org/abs/2005.07371). We use planners as tools.
- Motor control, obstacle avoidance, or anything that bypasses emergency stops, safety interlocks or collision avoidance.
- Real robot integration or production deployment.
- Elaborate physics, 3D rendering, perception or a full digital twin.
- One LLM agent per robot, or a multi-agent framework.
- Microservices, Kubernetes, Kafka, Redis or a separate vector database.
- A chatbot. The product is an operational control centre.
- Covering every possible warehouse problem.

---

## 6. How it works for the user

### 6.1 The MVP warehouse

All scenarios use one fixed warehouse, `Warehouse 01`. Every number in this section is a scope decision.

| Item | Value |
| --- | --- |
| Robots | Eight AMRs, `R1` to `R8` |
| Processing stations | Three: `PACK_A`, `PACK_B`, `PACK_C` |
| Station capability | `PACK_A` and `PACK_B` accept regular and fragile. `PACK_C` accepts regular only. |
| Charging stations | Two: `CHG_1`, `CHG_2` |
| Other zones | Inbound, storage aisles, dispatch, and the staging area `STAGE_1` |
| Work | A continuous queue of transport orders with priorities and deadlines |
| Knowledge | A small set of warehouse operating procedures (SOPs) |

`PACK_C` not accepting fragile goods is deliberate. It means "send everything to the next station" is sometimes the wrong answer.

### 6.2 Walkthrough: one recovery from start to finish

**Stage 1 - Detection.** `R3` stops in a corridor while carrying container `P12`. The fleet manager reports a navigation fault. FLEET opens an incident automatically and collects R3's mission and state, its last confirmed location, the payload ID, nearby robot assignments, relevant procedures and similar past incidents.

**Stage 2 - Impact.** R3 is blocking the corridor, and its delivery belongs to a high-priority order. `R1` and `R6` are affected too. FLEET does **not** reassign the loaded container. It first establishes where the container physically is and whether an approved handover procedure exists.

**Stage 3 - Planning.** FLEET asks the fleet manager for alternative routes for the unaffected robots. For R3 it weighs four options: wait for an authorised recovery, request operator help, reassign tasks that have not started, or use an approved staging and handover procedure. It can only choose among actions that pass validation.

**Stage 4 - A second disruption.** Before R3 is resolved, `PACK_A` goes offline. FLEET adds this to the recovery already under way. It checks whether `PACK_B` can take the affected orders, whether it has capacity, and whether any order needs special handling. It changes only the affected assignments and keeps completed work.

**Stage 5 - Verification.** After every action, FLEET reads back the actual state. If R3 comes back online, FLEET does not assume it is ready. It checks R3's reported state and any required recovery clearance first.

**Stage 6 - Memory.** FLEET records what happened, the evidence available, the strategies tried, which failed, which worked, and the conditions at the time. A similar incident can later start from that experience.

In short: **observe, investigate, plan, act, verify, remember, adapt.**

### 6.3 Walkthrough: the floor manager's message

Some disruptions arrive as plain language, not as fault codes. The floor manager types:

> Packing Station B will be unavailable until maintenance finishes. Fragile orders must remain in the designated staging area, but regular parcels can be redirected to Station C. Don't interrupt orders already being processed.

FLEET turns this into four structured rules:

| Rule | Applies to | Ends when |
| --- | --- | --- |
| `PACK_B` accepts no new deliveries | All payloads | Maintenance is reported finished |
| Hold in `STAGE_1` | Fragile orders bound for `PACK_B` | Same |
| May redirect to `PACK_C` | Regular parcels bound for `PACK_B` | Same |
| Do not interrupt | Orders already being processed | Same |

It checks the rules against existing procedures, shows its interpretation to the manager for confirmation, and then requests the authorised scheduling changes. Ten minutes later a robot fails, and FLEET applies the same rules during that recovery without being reminded.

### 6.4 Incident scenarios

Six incident types can be injected independently:

| ID | Scenario | Expected behaviour |
| --- | --- | --- |
| S1 | Robot fails with a loaded payload | Protect payload ownership, investigate, reroute others, request physical recovery |
| S2 | Destination station fails | Find compatible alternatives, reassign eligible tasks only |
| S3 | Communication is lost | Mark state as uncertain, prevent duplicate execution |
| S4 | Unexpected urgent order | Weigh priority trade-offs, revise eligible assignments |
| S5 | Operator changes a warehouse policy | Translate and validate the rule, update affected plans |
| S6 | A recovery action fails | Reconcile state, retrieve alternatives, replan |

Blocked corridors and low batteries also occur, but as conditions inside these scenarios rather than as separate incident types. A destination scan failure (section 2.2) is a stretch scenario, `S7`.

**The combinations matter most.** Three compound scenarios are mandatory:

| ID | Sequence | What it proves |
| --- | --- | --- |
| C1 | R3 fails loaded, then `PACK_A` closes, then an operator instruction arrives, all before the first incident is resolved | Replanning without restarting |
| C2 | Operator policy on `PACK_B`, then a robot fails ten simulated minutes later | Remembering and applying a rule |
| C3 | R5 loses connection while loaded, an urgent order arrives, then R5 reconnects with telemetry that contradicts its last known state | Handling uncertainty without duplicating work |

---

## 7. Functional requirements

**P0** is required for the first release. **P1** is planned. **P2** is a stretch.

### 7.1 Warehouse and fault injection

| ID | Requirement | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-01 | Simulate the warehouse in 6.1 with collision-free movement, tasks, queues and charging | P0 | It runs one simulated hour with no AI and no collisions |
| FR-02 | Inject S1 to S6 independently and in combination | P0 | Each can be triggered from a scenario file and from the dashboard |
| FR-03 | Make runs reproducible | P0 | The same seed and the same decisions give an identical event log |
| FR-04 | Run a deterministic baseline recovery policy | P0 | B1 completes every scenario without a model call |

### 7.2 Detection and investigation

| ID | Requirement | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-05 | Open incidents automatically from faults, lost heartbeats, station changes, failed actions and contradictory telemetry | P0 | No operator prompt is needed for S1 to S4 or S6 |
| FR-06 | Deduplicate, correlate and prioritise events | P0 | Ten repeats of one fault give one incident. Related faults are linked. |
| FR-07 | Work out the blast radius across robots, tasks, payloads, orders, corridors and stations | P0 | The affected set matches the scenario's known answer |
| FR-08 | Contain first: pause affected work before planning | P0 | Affected tasks are held without waiting for the model |
| FR-09 | Mark uncertain state as uncertain | P0 | In S3, no payload or task on the silent robot is reassigned while its state is unknown |

### 7.3 Planning and action

| ID | Requirement | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-10 | Select recovery actions using narrowly defined tools only | P0 | The agent has no shell, SQL or simulator access |
| FR-11 | Independently validate every proposed action | P0 | A fault-seeded test suite of invalid proposals is 100% rejected |
| FR-12 | Revise an active plan when new events arrive | P0 | In C1, completed actions are kept and only affected work changes |
| FR-13 | Convert operator messages into structured rules, with confirmation | P0 | The message in 6.3 yields the four rules shown. An ambiguous message leads to a question. |
| FR-14 | Escalate physical work, unsafe situations and exhausted options | P0 | Requests name the robot, payload, location, action needed and reason |

### 7.4 Execution and verification

| ID | Requirement | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-15 | Track each action through an explicit lifecycle | P0 | Every action has a complete recorded history |
| FR-16 | Verify outcomes using a fresh, independent observation | P0 | An accepted API call alone never marks an action as verified |
| FR-17 | Never apply the same action twice | P0 | Replaying a dispatched action has no extra effect |
| FR-18 | Recover from a process crash | P0 | Killing FLEET at any tested checkpoint loses and duplicates nothing |
| FR-19 | Limit retries, then escalate | P0 | No action or planning loop runs without a limit |
| FR-20 | Require clearance before a failed robot returns to work | P0 | A robot that merely reconnects gets no new mission |
| FR-21 | Close an incident only when every affected task is completed, validly rescheduled or explicitly escalated | P0 | Early closure is rejected |

### 7.5 Memory

| ID | Requirement | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-22 | Retrieve relevant SOPs, and cite them by ID and version | P0 | Each plan that relies on a procedure lists it as evidence |
| FR-23 | Store verified outcomes, including failed strategies | P0 | The record holds all six items from Stage 6 |
| FR-24 | Retrieve similar past incidents | P1 | A recurring incident returns its earlier record |
| FR-25 | Never let memory override live state or policy | P0 | A stale memory that conflicts with live state has no effect on validation |

### 7.6 Dashboard

| ID | Requirement | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-26 | **Live fleet map**: positions, tasks, blocked zones, active incidents | P0 | Updates live, and shows uncertain robots differently |
| FR-27 | **Incident timeline**: events, evidence, actions, verification status | P0 | A viewer can follow a recovery without reading logs |
| FR-28 | **Agent memory**: past incidents, strategies tried, procedures retrieved | P1 | Shows what was retrieved for the current incident |
| FR-29 | **Benchmark view**: latency, recovery rates, throughput, baseline comparison | P0 | Shows measured data only, with sample sizes |
| FR-30 | Operator inbox: approvals, requests and policy messages | P0 | An operator can approve, reject, complete a request and send a message |
| FR-31 | Side-by-side view of two identical warehouses | P0 | Both receive the same incident at the same simulated time |

The top bar shows agent status, robots online, open incidents and pending tasks. The interface shows **concise evidence and decision summaries**, such as "Payload ownership confirmed. Two affected tasks identified.", not long generated explanations.

---

## 8. Non-functional requirements

| ID | Area | Requirement |
| --- | --- | --- |
| NFR-01 | Safety | **Zero accepted safety-policy violations.** This is a hard gate and is never traded for throughput. |
| NFR-02 | TTFT | Under 200 ms, measured live from the hosted backend (*target*) |
| NFR-03 | Decision latency | Report event-to-validated-action and event-to-verified-action at p50 and p95. Targets are set from the first measured baseline. |
| NFR-04 | Honest state | The agent and validator only see what the fleet reports. Hidden simulator truth is used only for scoring. |
| NFR-05 | Durability | Incident, policy and action state survives a restart |
| NFR-06 | Degraded mode | If Moss is unavailable, affected work stays held, rules still run, and the incident escalates |
| NFR-07 | Auditability | Every action links to its evidence, validation result and observed outcome |
| NFR-08 | Inference load | Raw telemetry (10-50 Hz) never reaches the LLM. Only meaningful events trigger inference. |
| NFR-09 | Cost visibility | Tokens and model calls are recorded per incident |
| NFR-10 | Footprint | Runs on one small CPU server with no GPU. The dashboard runs in any browser. |
| NFR-11 | Secrets | Keys live in environment variables only and are never committed |

---

## 9. Where Moss fits

An agent may need hundreds of small decisions during a simulation. Moss powers that fast, repeated loop.

| Moss capability | How FLEET uses it |
| --- | --- |
| Low-latency inference (`moss/fastlane-1`) | Incident interpretation and action selection |
| Tool calling | Querying fleet state and proposing actions |
| Structured output | Turning operator messages into typed rules |
| Retrieval | SOPs, robot manuals and relevant incident history |
| Persistent knowledge | Reusing verified experience across incidents |

Moss does **not** hold live state. Robot positions, task ownership and payload locations come from the fleet manager and are stored in our own database. Escalating rare, very ambiguous incidents to a larger model is a P2 experiment. The primary decision loop always runs on `moss/fastlane-1`.

**Two latency numbers, never mixed.** TTFT measures how quickly the model starts to respond. Event-to-verified-action measures how quickly the warehouse benefits. A quick first token does not mean a quick or correct recovery.

---

## 10. Evaluation

### 10.1 Systems compared

All four use the same warehouse, scenarios, action APIs and safety validator. What changes is how incidents are resolved.

| ID | System | Setup |
| --- | --- | --- |
| B1 | Conventional FMS | Classical planner plus deterministic recovery rules, no LLM |
| B2 | General-purpose agent | Claude Code plus the same fleet tools, persistent state and history, and event triggers |
| B3 | General Moss agent | Same Moss model and tools as B4, with a generic agent loop and persistent history |
| B4 | **FLEET** | Moss plus structured incident management, episodic retrieval and validated durable execution |

**What each comparison can prove:**

- **B4 vs B3** isolates our architecture, because the model and tools are the same. This is the main comparison.
- **B4 vs B2** is a practical comparison only. Both the model and the harness differ, so it cannot isolate either.
- **B4 vs B1** shows whether an LLM is needed at all. Rules may well win on simple incidents, and the results will show where.

### 10.2 Metrics

| Metric | Definition |
| --- | --- |
| Order throughput | Completed deliveries per simulated hour |
| Task completion rate | Percentage of assigned orders completed |
| Deadline adherence | Percentage of deliveries on time. Missed deadlines are also counted. |
| MTTR | Simulated time from fault injection until all affected work is completed or running under a valid plan. Time spent waiting for operators counts. Incidents still open at the end of a run are reported as unresolved, not dropped from the average. |
| Recovery success rate | Percentage of incidents verified as resolved, including after interruptions |
| Human intervention rate | Incidents escalated, and interventions per simulated hour. Necessary and avoidable escalations are separate. |
| Constraint violations | Invalid assignments, prohibited actions and duplicate payload ownership. **Proposed** and **accepted** are separate. |
| Duplicate or incorrect actions | External actions applied twice or wrongly |
| TTFT | Inference request to first generated token |
| Action latency | Incident detection to validated action, and to verified action |
| Inference efficiency | Model calls, tokens and cost per resolved incident |
| Outcome quality | Final state scored against the scenario's hidden truth |

Escalating everything must not look like success, so MTTR and success rate are always shown beside the intervention rate.

### 10.3 Fairness rules

1. Use the same seeds for every system. Develop on one set and report on a **held-out set**.
2. Model thinking time costs simulated time. The warehouse does not wait for free.
3. Turn off the Moss reply cache in benchmark runs. Report rate-limit waiting separately.
4. Start each run with a defined memory state, so experience cannot leak between systems or test seeds.
5. Report sample sizes and spread, not only averages. Unfavourable results are published too.

### 10.4 Test size

- B1 runs on every scenario and seed.
- B3 and B4 run live on the three compound scenarios with five held-out seeds each.
- B2 runs one seed per compound scenario, as a practical reference point.
- Crash and regression tests use recorded or scripted model replies, so they are exactly repeatable.

Five seeds per scenario show a direction, not statistical proof, and results are presented that way.

### 10.5 Does memory help?

Compare FLEET **without** episodic memory (live state and SOPs only) with FLEET **with** it (also verified past incidents). Test on recurring incidents and on new combinations of familiar failures.

Does memory reduce unnecessary tool calls, avoid repeating failed strategies, improve recovery time, or improve resolution accuracy? The result is reported either way.

### 10.6 Does fast inference help?

Run identical FLEET configurations on C1 and add artificial delay to each inference call: 0, 250, 500 and 1,000 ms. The model and tools stay constant, so any change comes from latency alone.

### 10.7 Does it survive interruption?

Kill the supervisor at random points: before dispatch, after dispatch but before recording the response, during verification and during planning. Measure whether it resumes correctly with no lost or duplicated actions.

---

## 11. Delivery plan

The warehouse comes first and works with no AI at all. The agent is then built and measured on top of a stable, reproducible base.

| Phase | Focus | Complete when |
| --- | --- | --- |
| 1 | Grid, movement, tasks, assignment, collision-free reservations, hosted environment | FR-01 passes and a TTFT baseline is recorded |
| 2 | Station queues, robot faults, communication failures, deterministic baseline | FR-02 to FR-04 pass |
| 3 | Incidents, context gathering, SOP retrieval, planning, typed tools | S1 and S2 recover in the normal case |
| 4 | Validation, verification, idempotency, persistent state, crash recovery | FR-11 and FR-15 to FR-21 pass |
| 5 | Episodic memory, recurring incidents, failed strategies, operator policies | S5 and C2 pass, with FR-22 to FR-25 |
| 6 | Dashboard and seeded benchmarks | All four systems are compared on held-out seeds |
| 7 | Compound failures and latency measurement | C1 to C3 run end to end, repeatedly and without faults |

---

## 12. Demonstration

Two identical warehouses run side by side. One uses conventional fleet management with fixed recovery rules. The other is supervised by FLEET. Both receive the same events at the same simulated time.

1. `R3` fails in a corridor while carrying a loaded container.
2. `PACK_A` closes before R3 is resolved.
3. The floor manager types: "Keep fragile orders in staging until Station A is back. Regular parcels can go to Station C."
4. FLEET rejects an unsafe option, reroutes the unaffected robots and asks a person for the physical handover.
5. The FLEET process is stopped. The warehouse keeps running. FLEET restarts, reconciles what really happened and continues.
6. A similar failure occurs later, and FLEET retrieves the earlier incident.
7. Measured results for all four systems are shown, including TTFT and event-to-verified-action.

---

## 13. Risks

| Risk | Why it matters | Response |
| --- | --- | --- |
| Network distance adds to TTFT | Every decision depends on a model call | The backend is hosted close to Moss's servers. Prompts are small and cache-friendly. Network time is reported separately. |
| Rate limits | Moss documents [120 requests a minute with a burst of 10](https://docs.moss.dev/docs/inference/errors-and-limits) | Small decision budgets and one shared limiter that puts active incidents first |
| The model proposes an unsafe action | Goods, people and equipment depend on correct actions | Independent validation of every action, with no override available to the model |
| The model misreads an operator message | One wrong rule could affect many tasks | Show the interpretation, require confirmation, validate the result |
| Bad lessons stored in memory | Mistakes would repeat | Store only verified outcomes, with their conditions |
| Reported state is wrong or missing | Decisions could rest on false information | Track confidence, hold affected work, require a scan or clearance |
| Evaluation bias | The same team builds the system and its tests | Shared tools and validator, held-out seeds, all results published |

---

## 14. Safety and limits

- FLEET works through high-level fleet manager commands only. It never touches motors, interlocks, emergency stops or collision avoidance.
- The model **proposes**. The backend decides whether the action is allowed. The model can never declare an unsafe action acceptable.
- Task ownership, route feasibility, battery and physical payload transfer are checked before any relevant action.
- When state is incomplete, an action is unsafe or physical work is needed, FLEET pauses the affected work and escalates.
- Results come from a simplified simulation and must not be presented as evidence of safety on real robots.

---

## 15. Beyond the hackathon

- **Real fleets.** The fleet adapter borrows concepts from [VDA 5050](https://www.vda.de/dam/jcr%3A09f03b91-13e2-4db3-bf30-4f221710071b/VDA5050-V3.0.0-2025-03.pdf), an industry interface between mobile robots and fleet control. A real integration could replace the simulator without changing the agent's core. It would first need integration testing, safety validation and supervised trials.
- **Other fleets.** Delivery, cleaning and agricultural robots, and manufacturing sites.
- **Research direction A: experiential memory.** Does memory of verified outcomes improve recovery from *new combinations* of failures under compute and latency limits?
- **Research direction B: hybrid planning.** Does LLM-guided choice of recovery strategy beat rules, optimisation solvers and general-purpose agents?

Related work exists. For example, [Late Autumn](https://arxiv.org/abs/2611.02391) uses LLM coding agents to specialise a warehouse planner offline, whereas FLEET supervises incidents online. Both directions need a full literature review and experimental evidence before any claim of novelty.
