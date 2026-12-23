# PitchPulse requirements matrix

[Official problem](PROBLEM_STATEMENT.md) · [Contract](API_CONTRACT.md) · [Plan](ROADMAP.md)

The first column identifies official scope. Modules and automated checks
are PitchPulse plans. Pending means no implementation evidence yet.
Record the commit, environment, test report and any measured results
when updating status. For visual and walkthrough checks also record manual
evidence. Never award points from planned tests.

## Mandatory contract and behavior

All HTTP paths below include the literal /api prefix. Socket paths stand alone.
Paths, required fields and official behaviors are binding. Additional
checks such as health status 200 reflect PitchPulse conventions.

| Official obligation | Planned module | Automated verification | Status |
|---|---|---|---|
| GET /api/health | API health | Assert 200 and exact {"status":"ok"} | Verified locally — foundation.test.ts |
| M1 POST /api/auth/signup {email,password,name} | Auth, User | Assert token and user, forced FAN despite supplied role, no hash | Verified locally |
| M1 POST /api/auth/login {email,password} | Auth | Assert token and user, reject bad credentials | Verified locally |
| M1 Bearer auth and server roles, POST /api/matches/:id/simulate admin only | Auth, simulator | Missing or invalid token, fan denial, admin allowed when due | Verified locally |
| GET /api/matches and always-live demo | Matches, simulator | Find demo on startup, after restart and across loops | Verified locally |
| At least one ball every three seconds forever | Scheduler | Measure maximum gap across competing schedulers | Local sample only, deployment pending |
| M2 Persist every sequenced delivery | Engine, Ball, outbox | Compare committed history after restart, rollback, loop and retry | Verified locally |
| M2 Accurate runs, wickets, overs and run rate after each ball | Engine, scoreboard | Seeded fixtures for extras, wickets, six legal balls, zero legal balls and transitions | Verified locally |
| GET /api/matches/:id/balls?since=<seq> | Replay repository | Assert balls array contains all and only later rows ascending across cycles | Verified locally |
| M3 /ws?matchId=<id>&since=<seq> | Native ws hub | Assert JSON type ball, increasing integer seq and match isolation | Verified locally, deployed WSS pending |
| M3 Every fan within one second, 50 clients | Hub, load harness | Compare each client's sequence log with committed balls, check maximum latency, gaps, duplicates and inversions | Verified locally, deployed WSS pending |
| M3 Missed balls in order before live | Hub, web cursor | Disconnect clients during load, reconnect from contiguous seq, inject writes during buffer drain and lost notifications | Verified locally, deployed WSS pending |
| M4 POST /api/matches/:id/predictions {innings,over,bucket} | Predictions | Accept 0-5, 6-10, 11+ for next over, reject other values and unauthenticated submissions | Local tests, see evidence below |
| M4 One per fan per over, lock at start | Predictions, engine | Race inserts against each other and first wide or no-ball, repeat across cycles | Local tests, see evidence below |
| M4 Score after over, correct 10 and adjacent 3 | Settlement | Check all nine bucket pairs including extras, rollback and retry without double credit | Local tests, see evidence below |
| M4 GET /api/matches/:id/leaderboard and live rankings | Leaderboard, hub, web | Compare committed scores with REST and live client after settlement | Local tests, see evidence below |
| M5 POST /api/matches/:id/chat {text}, persistent live match chat | Chat, hub | Send authenticated message, verify restart persistence and same-match delivery only | Local tests, see evidence below |
| M5 Five messages per ten seconds | Redis limiter | Concurrent sixth request rejected, rolling boundary and expiry checks | Local tests, see evidence below |
| M5 AI moderation blocks abuse with HTTP 422 | Moderation | Verify provider decision, 422 and no stored or broadcast abuse | Local plus Groq smoke, production pending |
| M6 One AI line per ball from that ball alone, nonblocking | Worker, commentary feed | Delay provider, validate live timing, per-seq facts, missing and repeated items, exclude fallback from coverage | Real batch tested, continuous unmet |
| M6 POST /api/matches/:id/ask {question} returns {answer} | Ask, statistics | Check top scorer against stored fixtures, reject invented numbers and refuse unsupported questions | Local plus Groq smoke, production pending |
| M7 Mobile scoreboard, feed, predictions, leaderboard, chat and Ask | Web | Playwright mobile journey using real API and sockets | Partial local browser coverage |
| M7 Loading, empty and error states | Web | Delay, empty and fail requests and assert accessible feedback | Pending |
| M7 Keyboard and screen-reader basics | Web | Test focus order, names, keyboard controls and live regions. Supplement with screen-reader review | Keyboard smoke passed, manual review pending |
| Deployed working demo and mandatory contract | Deployment, contract suite | Run every route and WSS check against public URL, verify cadence and recovery | Pending |

## Engineering, walkthrough and optional scope

| Official item | Planned module | Verification | Status |
|---|---|---|---|
| Engineering quality | CI, tests, docs, web | Run unit, integration, contract, accessibility and build checks. Review commits, instructions and UX manually | Pending |
| Explain reconnect, AI grounding and first bottleneck at 100,000 fans | Submission | Collect replay traces, grounding fixtures and load profiles. Rehearse explanations and separate hypotheses from measurements | Pending |
| G1 Two hubs via Redis Pub/Sub | Hub, Redis | Connect across instances, fail over, replay and check single simulator | Verified locally Dec 23 |
| G2 AI innings summary | Worker | Verify three grounded highlights at innings end | Local and real selection smoke |
| Bonus wicket push | Notifications | Check one push per wicket, none for ordinary balls | Pending |
| Bonus offline PWA scorecard | Web cache | Load offline after sync and verify last score and stale indicator | Pending |
| Bonus voice Ask | Web speech input | Test transcript through grounded Ask and denied permissions | Pending |

## Submission portal requirements (user-supplied)

| Requirement | Evidence or check | Status |
|---|---|---|
| Public GitHub repo after 2026-12-21 00:00 IST | GitHub API for mahendra07limanpure/pitchpulse, created 2026-12-21 14:48:07 IST | Verified public on Dec 21 |
| Genuine development commits on five days | Inspect git log by IST day, no backdating | Pending, one existing commit |
| No secrets in files or history | Scan worktree, staged diff and history again before push | Initial local pattern review only |
| Working public app in incognito through Jan 31, 2027 | Fresh browser workflow, uptime monitoring | Pending |
| README setup, .env.example, test logins, status and AI log | Local setup and self-signup documented, [usage log](AI_USAGE_LOG.md) | Final judge access and release review pending |
| Root architecture diagrams, data models and trade-offs | [Architecture](../ARCHITECTURE.md) | Present, update each phase |
| Preserve endpoints and tool names | Run contract tests and compare final submission | Partial |
| Three-line description, at most 600 characters | Count final lines and characters | Pending |
| Verify locked repo and deployment links before Dec 27, 2026 23:59 IST | Confirm both publicly, require approval before publication or submission | Pending |

## Evidence rules

### Phase 3 local evidence

See [WebSocket benchmark](benchmarks/websocket-load-test.md) and
tests/realtime/socket.test.ts. 43 Vitest and three Edge cases passed.
Single-instance loopback only. Hosted Phase 3 CI unverified.

### Phase 2 local evidence

Windows, December 21, 2026. Two schedulers with independent Prisma pools
competed on one isolated PostgreSQL match for 122 seconds at 2500 ms.
49 committed deliveries, 48 intervals. Mean 2497.86 ms, minimum 2394.75 ms,
maximum 2520.84 ms. Zero over 3000 ms, gaps, duplicates or transaction
errors. Successful calls averaged 20.44 ms (10.77–82.65 ms). 49 pending
events. Timing used performance.now() after transaction resolution.

41 Vitest and three Edge tests passed. Competing admin and scheduler
calls yielded one 200 and three 409s. An event key conflict rolled back
the delivery. Two compiled API processes returned history [1] then [1,2].
A deterministic tie preserved history across cycles. Mobile polling
recovered after request blocking. Compose and hosted CI remain pending.

### Phase 1 local evidence

2026-12-21, uncommitted working tree based on affac16. PostgreSQL User
migration deployed. npm run verify passed both builds, lint, formatting,
types and 25 Vitest cases (9 foundation and 16 authentication) on
standalone PostgreSQL and Redis. npm run test:browser passed two Edge
tests at 375 × 812, including login errors, restoration, logout and
origin rejection. Admin role checks used test-only middleware routing.
Production dependency audit reported zero vulnerabilities. Container
and hosted verification remain pending.

### Phase 0 local evidence

Windows working tree based on affac16, 2026-12-21. Node 26.15.0 and
npm 11.21.3. The root verify script passed Prisma validation and generation,
ESLint, Prettier, strict types, 9 Vitest checks in tests/contract/foundation.test.ts
and both builds. The storage test queried PostgreSQL 17.12 via Prisma and
received PONG from Redis 8.12.2 via ioredis. Both were standalone services.
The compiled API returned HTTP 200 with the exact health body and closed
on an emitted SIGTERM. A local Edge smoke check at 375 × 812 verified
Connected, Unavailable on blocked requests, and recovery. This checks only
the foundation shell. Docker Compose and hosted CI remain unverified.

### Future performance evidence

For 50 clients, correlate server commit timestamps with client receipt
using a common clock or measured clock offsets. Report uncertainty,
maximum live delay and every deadline violation. Compare per-client
sequences against persisted history, including reconnect boundaries.
Report disconnected intervals and replay catch-up time separately.
Run real provider checks before claiming AI functionality.

Official weights are auth 10, live feed 12, realtime 20, predictions 15,
chat 10, AI 18 and engineering 15. Mandatory total 100, bonus up to 30,
maximum 130. Individual bonus weights are unspecified.

### December 22 local regression

Prisma validation and generation, lint, formatting after correction,
type checking, all five Vitest suites and both production builds passed.
Health returned HTTP 200 and exactly `{"status":"ok"}`. Three mobile
Playwright tests passed against the local production builds, including
session handling, reconnect, stored Ask answers, duplicate chat events
and plain-text rendering. The duplicate payload was injected in-browser.

- M4 tests covered concurrent picks, lock races, scoring and voiding.
  Broader tie ordering and cycle transitions need additional coverage.
- M5 real Redis admitted five of nine simultaneous attempts. Four received
  429. Mock decisions, outages, approved history and socket IDs were tested.
  Exact expiry boundary and production moderation remain unverified.
- M6 mocked generation, invalid lines, recovery, timeout, quota failures and
  database-grounded answers passed. No real-provider or uptime evidence.
- Mixed load over 125 seconds delivered 2,750/2,750 balls across 55 local
  clients, including 20 replays on five reconnects. Live p95 was 103.66 ms
  and maximum 115.67 ms. No late, missing, duplicate or out-of-order client
  deliveries. The same test received leaderboard, commentary and chat
  updates with 1.1-second mock provider delay. Public WSS remains pending.

### December 23 sprint verification

- M1–M5 passed local regression. PostgreSQL and Redis were real. Production
  Groq moderation accuracy needs representative human review.
- M6 GPT OSS access, batch selection and storage, grounded choice and
  moderation were sampled with real requests. Two sessions on the same
  account share one allowance. A test seeded 50 Redis session entries,
  then two workers contended for a single batch. Only one called the mock.
  This does not simulate 50 authenticated HTTP activations. On-demand and
  disabled modes do not meet continuous coverage. Reported 100 RPD is
  insufficient for 11,520 calls/day at three per batch.
- M7 three Playwright tests passed against production builds using local
  services. Checked 320, 375, 390, 768 and 1200 px, keyboard expansion,
  guest prompts, deduplication and reconnect. Manual assistive technology
  and production checks remain open.
- G1 passed the [two-process benchmark](benchmarks/websocket-load-test.md).
  G2 mock tests verified completed-innings claims, three highlights, lease
  recovery, duplicate suppression, outbox payload, fallback and history.
  Real Groq chose three verified highlights separately. Live end-to-end
  summary broadcast remains pending.
- npm run verify passed 47 tests across six suites, Prisma validation
  and generation, lint, formatting, types and builds. Production dependency
  audit found zero vulnerabilities. Container execution, public deployment,
  WSS and availability through January 31 are unverified.
