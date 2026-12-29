# Roadmap

The phases come from [PRD section 11](../PRD.md). The Bengaluru finale is on 24 January 2027.

| Phase | Work                                                               | Backend package                    | State         |
| ----- | ------------------------------------------------------------------ | ---------------------------------- | ------------- |
| 0     | Toolchain, two processes, contracts, storage, connection dashboard | `contracts`, `api`, `storage`      | This scaffold |
| 1     | Grid, movement, tasks, reservations, hosting, TTFT baseline        | `simulator`                        | Not started   |
| 2     | Queues, faults, lost communication, rule baseline                  | `simulator`, `evaluation`          | Not started   |
| 3     | Incidents, context, SOP retrieval, typed tools                     | `orchestration`, `agent`, `memory` | Not started   |
| 4     | Validation, verification, idempotency, crash recovery              | `validation`, `orchestration`      | Not started   |
| 5     | Episodic memory, operator policies                                 | `memory`, `agent`                  | Not started   |
| 6     | Full dashboard, seeded benchmarks                                  | `evaluation`, frontend             | Not started   |
| 7     | Compound failures, latency measurement                             | all                                | Not started   |

## Decisions

| Topic            | Decision                                                                                | Reason                                                             |
| ---------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Dashboard        | React and Vite, TanStack Router and Query, Zustand, Tailwind 4, shadcn-style components | Live data comes over WebSockets, so server rendering adds no value |
| Formatters       | Prettier and Black, run by Lefthook hooks                                               | One formatter for each file type, and editors support both         |
| JavaScript tools | Bun, Biome for lint, Vitest, Playwright                                                 | Fast installs and checks                                           |
| Storage          | aiosqlite with plain SQL and numbered migrations                                        | Crash recovery depends on exact transactions                       |
| API              | Paths from ARCHITECTURE section 13, no version prefix                                   | The dashboard is the only client                                   |

## Open

- **Hosting provider.** ARCHITECTURE section 2.1 needs a server near Moss in US East.
- **Moss SDK.** Add `moss>=1.22.0` in phase 3, with the first code that calls it.
