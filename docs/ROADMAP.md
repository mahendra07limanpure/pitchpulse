# PitchPulse - Development Roadmap

## Development Strategy

Complete mandatory requirements before implementing
bonus features.

Every phase must include meaningful automated tests. Record evidence in
[the matrix](REQUIREMENTS_MATRIX.md). Integrate UI with each working
backend feature. Verify builds from Phase 0 and deployed behavior as
soon as a target is available. Repeat checks after each relevant change.

Do not mark a task complete until implementation
and verification are finished.

## Submission schedule (IST, targets rather than commit evidence)

Deadline **December 27, 2026 at 11:59 PM IST**. Mandatory features and
public availability take priority over all optional work.

| December | Target |
|---|---|
| 21 | Foundation and authentication locally verified. Record genuine work. |
| 22 | Cricket engine, simulator and transactional outbox. Confirm always-on host and model quotas. |
| 23 | WebSockets, recovery, deployed connectivity and 50-client testing. |
| 24 | Predictions, concurrency and leaderboard. |
| 25 | Grounded Q&A, per-ball AI commentary and moderated chat. |
| 26 | Mobile polish and deployment. Two-hub scaling only if mandatory checks pass. |
| 27 | Regression, public incognito checks, documentation and submission preparation. |

Use a public GitHub repository created after Dec 21, 2026 00:00 IST.
Verify genuine commits across five days and scan staged files and history
for secrets before committing or pushing. Never backdate activity.
Keep the public app operational through January 31, 2027. Preserve exact
required endpoints and tool names. Check README setup, .env.example,
test logins, feature status, AI usage log and root ARCHITECTURE.md
diagrams, models and trade-offs. Prepare exactly three description lines
within 600 characters. Verify both links before submission because they
lock. Obtain explicit approval before publishing, pushing or submitting.

Capacity review — [Render Free](https://render.com/docs/free) can sleep
after inactivity and is unsuitable for continuous simulation. Select an
always-on process with WebSocket support and persistent storage. Compare
[Groq limits](https://console.groq.com/docs/rate-limits) with at least
28,800 deliveries/day at three seconds. Three-ball batches need at least
9,600 calls/day before retries, moderation and Q&A. Confirm model-specific
RPM, RPD and token budgets in the actual account before activation.

## Phase 0 - Project Foundation

Status: Local foundation verified with standalone services. Compose and hosted CI pending.

- [x] Verify existing Git history and documentation without reinitializing.
- [x] Verify runtime compatibility, pin versions and generate one workspace lockfile.
- [x] Configure npm workspaces.
- [x] Scaffold Next.js frontend.
- [x] Scaffold Express TypeScript backend.
- [x] Configure shared types package.
- [x] Configure ESLint and Prettier.
- [x] Configure environment variables.
- [x] Configure Docker Compose.
- [x] Configure PostgreSQL.
- [x] Configure Redis.
- [x] Configure Prisma.
- [x] Implement health endpoint.
- [x] Verify development environment.

- [x] Configure CI, strict types, Zod environment checks, Helmet and redacted Pino logs.
- [x] Verify ioredis and database connectivity, startup and graceful shutdown.

### Phase 0 exit checks

- [x] Clean install, shared imports, Prisma validation and generation succeed.
- [ ] Compose services pass health checks and a real Redis and PostgreSQL probe.
- [x] Web loads on mobile and calls the API. GET /api/health returns 200 and exactly {"status":"ok"}.
- [x] Automated health contract and invalid configuration tests pass without exposing secrets.
- [x] Lint, formatting, types, tests and production builds pass locally. Record CI separately.
- [x] Document setup and verification evidence. Stop for approval before Phase 1.

## Phase 1 - Authentication and Authorization

Evaluation: 10 points.

- [x] Create user database model.
- [x] Implement signup.
- [x] Implement login.
- [x] Implement JWT authentication.
- [x] Implement password hashing.
- [x] Implement role-based authorization.
- [x] Create admin seed.
- [x] Test admin authorization middleware using a test-only route.

The simulation route remains scheduled for Phase 2.
- [x] Write authentication tests.

## Phase 2 - Cricket Engine and Database

Evaluation: 12 points.

- [x] Create match model.
- [x] Create innings model.
- [x] Create player model.
- [x] Create ball model.
- [x] Implement sequence allocation.
- [x] Implement cricket scoring.
- [x] Implement legal delivery counting.
- [x] Implement extras.
- [x] Implement wickets.
- [x] Implement strike rotation.
- [x] Implement innings transitions.
- [x] Implement match looping.
- [x] Create demo match.
- [x] Implement continuous simulator with configurable drift budget and simulated labels.
- [x] Coordinate automatic and admin delivery using a transaction lock and nextDeliveryAt.
- [x] Persist snapshots, REST lastSequence and outbox atomically.
- [x] Test seeded runs, competing callers, failures, restart and duplicate publication.
- [x] Verify local cadence and process restart recovery.
- [ ] Verify deployed cadence and restart recovery.
- [x] Implement match endpoints.
- [x] Implement ball replay endpoint.
- [x] Write cricket engine unit tests.

## Phase 3 - Real-Time Infrastructure

Evaluation: 20 points.

- [x] Implement native WebSocket server.
- [x] Implement match-specific subscriptions.
- [x] Implement live ball broadcasting.
- [x] Implement reconnect replay.
- [x] Prevent replay-to-live race conditions.
- [x] Implement client sequence tracking.
- [x] Implement heartbeat.
- [x] Implement backpressure handling.
- [x] Implement automatic reconnect.
- [x] Write WebSocket integration tests.
- [x] Run 50-client load test.
- [x] Verify sub-second delivery.
- [x] Check every client for gaps, duplicates, order and maximum latency.
- [x] Verify local reconnect, duplicates and bounded writes. See [results](benchmarks/websocket-load-test.md).
- [ ] Repeat on deployed WSS with network throttling.

## Phase 4 - Predictions and Leaderboard

Evaluation: 15 points.

- [x] Create prediction model.
- [x] Implement prediction endpoint.
- [x] Validate prediction buckets.
- [x] Prevent duplicate predictions.
- [x] Implement prediction locking.
- [x] Implement transactional scoring.
- [x] Implement idempotent scoring.
- [x] Implement leaderboard endpoint.
- [x] Broadcast leaderboard updates.
- [x] Test concurrent submissions, first-ball extras, cycle changes, incomplete overs and settlement retries.

## Phase 5 - Artificial Intelligence

Evaluation: 18 points.

Groq integration tested with mocks. Live capacity and coverage pending.

- [x] Create AI provider abstraction.
- [ ] Select one provider and verify production quota before continuous generation.
- [ ] Test batch timeout, per-ball mapping, lease recovery, bounded retries and quota metrics.
- [x] Claim durable PostgreSQL jobs with expiring leases.
- [x] Implement asynchronous commentary.
- [x] Persist AI commentary.
- [x] Broadcast commentary updates.
- [x] Implement deterministic match statistics.
- [x] Implement grounded match Q&A.
- [x] Implement unsupported-question refusal.
- [x] Implement prompt injection protection.
- [x] Implement timeout and retry handling.
- [x] Write AI grounding tests.

## Phase 6 - Fan Chat

Evaluation: 10 points.

Local Redis and WebSocket verification with mock moderation. Live moderation pending.

- [x] Create chat message model.
- [x] Implement chat endpoint.
- [x] Reuse Phase 1 authentication for chat posting.
- [x] Test atomic rolling Redis limits, concurrent bursts and moderation outages.
- [x] Implement AI moderation.
- [x] Return HTTP 422 for abusive messages.
- [x] Implement chat persistence.
- [x] Implement real-time chat events.
- [x] Implement chat history.
- [x] Write moderation and rate-limit tests.

## Phase 7 - Frontend and Product Quality

Responsive scorecard and fan panels verified locally at five widths. Screen-reader review remains open.

Contributes to engineering evaluation.

- [ ] Create design system.
- [x] Create responsive application layout.
- [x] Create live scoreboard.
- [x] Create ball-by-ball timeline.
- [ ] Create batsman and bowler statistics.
- [x] Create AI commentary feed.
- [x] Create prediction interface.
- [x] Create leaderboard.
- [x] Create fan chat interface.
- [x] Create Ask the Match interface.
- [x] Create authentication screens.
- [x] Create connection status indicator.
- [ ] Implement loading states.
- [ ] Implement empty states.
- [ ] Implement error states.
- [ ] Implement keyboard navigation.
- [ ] Implement screen-reader accessibility.
- [ ] Verify mobile responsiveness.

## Phase 8 - Horizontal Scaling

G1 locally verified. See docs/benchmarks/websocket-load-test.md.

- [x] Implement Redis Pub/Sub.
- [x] Run two backend instances.
- [x] Verify Phase 2 simulator coordination with two instances and Redis outages.
- [x] Verify cross-instance event delivery.
- [x] Verify cross-instance reconnect behavior.
- [x] Document scaling limitations.

## Phase 9 - G2 and official bonus features

G2 is implemented with local tests and a Groq selection smoke test. Public verification is pending.

- [x] G2 (good to have) — AI innings summary with three highlights.
- [ ] Offline PWA scorecard.
- [ ] Wicket push notifications.
- [ ] Voice-based Ask the Match.

## Phase 10 - Additional Innovation

Only implement after mandatory and official
bonus features are stable.

- [ ] Hindi and English AI commentary.
- [ ] Interactive match analytics.
- [ ] Live system performance dashboard.
- [ ] Shareable match highlights.

## Phase 11 - Engineering and Testing

Evaluation: 15 points across engineering and UX.

- [ ] Run unit tests.
- [ ] Run integration tests.
- [ ] Run API contract tests.
- [ ] Run WebSocket load tests.
- [ ] Run end-to-end tests.
- [ ] Run type checking.
- [ ] Run linting.
- [ ] Run production builds.
- [ ] Review security.
- [ ] Verify mobile experience.
- [ ] Review Phase 0 GitHub Actions and run full regression checks.
- [ ] Record actual performance measurements.

## Phase 12 - Deployment

- [ ] Configure production database.
- [ ] Configure production Redis.
- [ ] Configure production environment variables.
- [ ] Deploy backend.
- [ ] Deploy frontend.
- [ ] Deploy AI worker.
- [ ] Verify persistent WebSocket connections.
- [ ] Verify always-live simulator.
- [ ] Run deployed API contract tests.
- [ ] Run deployed 50-client load test.
- [ ] Verify public demo URL.

## Phase 13 - Submission

- [ ] Update README with verified features.
- [ ] Add architecture documentation.
- [ ] Add setup instructions.
- [ ] Add application screenshots.
- [ ] Add measured benchmark results.
- [ ] Document limitations.
- [ ] Prepare demo walkthrough.
- [ ] Prepare scaling explanation.
- [ ] Prepare AI grounding explanation.
- [ ] Prepare reconnect replay explanation.
- [ ] Verify final submission requirements.

## Decisions to confirm before the affected phase

- Foundation and deployment — compatible pins, host, connection budgets and native hashing support.
- Engine — format, tie rules, drift margin, minimum spacing and early admin response.
- Predictions — incomplete-over VOID policy, optional cycle guard and tie ranking.
- AI — provider, quotas, maximum batch wait, retry budget and validated coverage.
- Chat — moderation outage response and history refresh interface.

## Score Tracker

| Requirement | Maximum | Verified |
|---|---:|---:|
| Authentication | 10 | Pending |
| Live feed | 12 | Pending |
| Realtime | 20 | Pending |
| Predictions | 15 | Pending |
| Fan chat | 10 | Pending |
| AI features | 18 | Pending |
| Engineering | 15 | Pending |
| Bonus | 30 | Pending |
| Total | 130 | Pending |

Do not assign achieved points without verification.

Final scoring is determined by the judges.
