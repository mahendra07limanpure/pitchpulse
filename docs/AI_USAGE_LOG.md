# PitchPulse AI usage log

These are development activities, separate from in-product AI.
No continuous commentary, moderation or match Q&A provider is enabled.

| Date (IST) | Assistant | Work and verification |
|---|---|---|
| 2026-12-21 | OpenAI Codex | Reviewed supplied documents, identified replay and transaction risks, applied approved branding and architecture changes and drafted the matrix. |
| 2026-12-21 | OpenAI Codex | Built the Phase 0 workspaces, service probes, health API, shell, CI and tests. Ran local Windows checks with standalone services. Docker and hosted CI unverified. |
| 2026-12-21 | OpenAI Codex | Implemented the User migration, Argon2id authentication, JWT middleware, Redis counters, Next session routes and forms. Added integration and browser tests and corrected an alert locator after an Edge failure. Checked public repository metadata and researched hosting and AI capacity. |

Append actual assistance, review and test outcomes as work proceeds.
No claims of human review, external release or historical commits are implied.


### 2026-12-21 — Phase 2

OpenAI Codex implemented the cricket engine, migration, outbox, REST
routes, match centre and tests. Measured competing schedulers and restart
recovery. Scoped the administrator count assertion to its own fixture after
parallel tests created two different admins. No in-product AI was enabled.


### 2026-12-22 — Phase 3

OpenAI Codex implemented ws delivery, replay and gap repair, outbox
integration, browser session recovery and the load harness. Verified
loopback measurements and mobile reconnection and reviewed hosting
constraints. Pinned Prisma's transitive mysql2 following an audit finding.
No production deployment or AI-generated cricket data.

## December 22, 2026 · Phases 4–6

Codex implemented prediction locking, settlement and rankings, the Groq
adapter, a leased commentary worker, grounded Ask, chat moderation, Redis
limits, frontend integration and tests. It investigated a lease timing
failure and switched lease comparisons to the database clock. Tests used
mock responses and real local storage. No live provider calls, production
coverage or cost claims. Human review of model quality remains pending.

## December 23, 2026 · Controls and release preparation

Codex reviewed both sprint briefs and Groq documentation, moved a local
key out of the tracked template, added activation and per-user limits,
integrated strict GPT OSS results, polished the dashboard, implemented
Redis fan-out, wrote the two-process interruption test and added durable
innings summaries and container targets. It fixed an extra development
snapshot request and aligned the test cadence with the existing 50 ms
scheduler correction. No paid services were activated.

The Groq models endpoint confirmed openai/gpt-oss-20b. Nine completions
used 1,932 input and 552 output tokens (2,484 total including reasoning).
The first 334-token schema probe produced one unexpected wording.
Subsequent calls used constrained choices, low effort and no external tools.
Two batches of three were validated, one persisted against PostgreSQL.
The adapter selected a grounded answer and three distinct verified
highlights. The API accepted ordinary cricket discussion and rejected
abuse with 422. A separate summary worker attempt hit the deliberately
small smoke-test summary allocation before making another network call.
That path left the job retryable. End-to-end persistence and replay
remain mock/local evidence. This small sample is insufficient for
production moderation assurance or sustained service.
