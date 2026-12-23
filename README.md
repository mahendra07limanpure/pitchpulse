# PitchPulse

> Every Ball. Every Fan. Every Second.

An AI-powered, real-time cricket match centre built
to deliver reliable live scores, intelligent cricket
commentary and interactive fan experiences.

## Project Status

Currently under development.

PitchPulse is our implementation of the [Krikbuzz Live hackathon problem](docs/PROBLEM_STATEMENT.md).

The always-live match `demo` is simulated. All generated matches
are labeled as simulations in the UI and match metadata.

## Vision

PitchPulse aims to combine the excitement of
live cricket with modern real-time infrastructure
and grounded artificial intelligence.

The application is designed around reliability,
low-latency updates, accurate match statistics
and fan engagement.

## Features

Checked items are implemented locally. Groq smoke tests passed. Full coverage and production deployment remain pending.

### Live Cricket

- [x] Real-time scoreboard
- [x] Ball-by-ball commentary
- [x] Always-live cricket simulator (local)
- [ ] Accurate cricket statistics
- [x] Automatic reconnect
- [x] Missed-ball recovery

### Fan Engagement

- [x] Over predictions
- [x] Real-time leaderboard
- [x] Fan chat
- [x] AI-powered chat moderation

### Artificial Intelligence

- [x] AI commentary
- [x] Grounded match Q&A
- [x] AI innings summaries
- [ ] Hallucination prevention

### Advanced Features

- [ ] Redis-based horizontal scaling
- [ ] Offline PWA scorecard
- [ ] Wicket push notifications
- [ ] Voice-based match assistant

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS, shadcn/ui |
| Backend | Node.js, Express.js |
| Database | PostgreSQL |
| ORM | Prisma |
| Realtime | Native WebSocket |
| Distributed messaging | Redis |
| Background jobs | PG jobs |
| Artificial Intelligence | Groq GPT OSS 20B |
| Testing | Vitest, Supertest, Playwright, k6 |
| Infrastructure | Docker |
| CI/CD | GitHub Actions |

## Approved PitchPulse architecture

    Next.js Web Client
            |
       REST + WebSocket
            |
       Express API
            |
      -------------------
      |        |        |
    Postgres Redis   AI Worker
      |        |        |
    Outbox   PG jobs    LLM

The Express modular monolith runs the simulator and WebSocket hub.
PostgreSQL stores deliveries, scores and publication records atomically.
A dispatcher retries publication. Consumers deduplicate by event ID.
Clients resume from the last contiguous sequence. Redis supports jobs,
chat limits and, for two hubs, Pub/Sub. One AI provider generates
per-ball commentary in small batches outside the scoring path.

Continuous production commentary requires verified provider capacity.
Tests start in Phase 0. UI integration and deployed checks progress
with each feature. See the matrix for evidence and outstanding work.

## Repository Structure

    pitchpulse/
    ├── apps/
    │   ├── web/
    │   └── api/
    ├── packages/
    │   └── shared/
    ├── prisma/
    ├── tests/
    ├── docs/
    ├── AGENTS.md
    ├── README.md
    └── docker-compose.yml

Phases 0–2 include signup, login, logout, session restoration,
server role checks, the responsive status page, Express health API,
shared health contract and database startup probes. The match centre loads a REST snapshot and recent history, then uses
/ws?matchId=demo&since=<lastSequence> on the API host. HTTPS selects WSS.
Allow the exact browser origin in CORS_ORIGINS and forward HTTP upgrades.
A reconnect resumes from the last contiguous sequence. The server uses
WS_MAX_CONNECTIONS, WS_MAX_PAYLOAD, WS_BUFFER_BYTES, WS_HEARTBEAT_MS
and WS_REPLAY_BATCH from .env.example. Defaults work without new secrets.
With no subscribers the outbox stays pending. No AI dependency is required.

After pulling schema changes run npm ci, npm run db:migrate and npm run db:generate
before npm run dev. Existing .env files use defaults for SIMULATOR_ENABLED
(true), SIMULATOR_INTERVAL_MS (2500, range 1000–2750), SIMULATOR_MATCH_ID
(demo) and SIMULATOR_WEIGHTS (nine comma-separated probabilities in the
order in .env.example, summing to one). Set SIMULATOR_ENABLED=false for
manual admin testing. Due-time checks still apply.

## Getting Started

Use Node.js 26 LTS and npm 11 from the repository root. Use Docker
Compose v2 for the container path or supply running PostgreSQL and Redis
instances. No AI key is needed. Apply the versioned User migration before starting.

In PowerShell, create the local configuration once. Preserve an existing
.env file. On Linux use `cp -n .env.example .env`.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Once per fresh .env only, generate a private local key without printing it
node -e "const f=require('fs'),s=f.readFileSync('.env','utf8');f.writeFileSync('.env',s.replace(/^JWT_SECRET=$/m,'JWT_SECRET='+require('crypto').randomBytes(48).toString('hex')))"
npm.cmd ci
npm.cmd run infra:up
npm.cmd run db:migrate
npm.cmd run verify
npm.cmd run dev
```

Use `npm` instead of `npm.cmd` on Linux. The Compose command starts
PostgreSQL and Redis on loopback ports 5432 and 6379 with persistent
volumes. Use the example credentials only for isolated development.
Changing the password in .env does not rotate an existing database user.
For existing services, skip infra:up and set DATABASE_URL and REDIS_URL
in .env to a reachable database and Redis instance. Keep .env untracked.

Open http://localhost:3000 and check http://localhost:4000/api/health.
The API checks both services at startup. Its health response is a
liveness check. The page checks API connectivity every ten seconds.
Set CORS_ORIGINS to exact browser origins without trailing slashes.
NEXT_PUBLIC_API_URL is public and must be set before building.

For later starts use `npm run infra:up` and `npm run dev`.
Stop both apps with Ctrl+C and use `npm run infra:down` for Compose.
Volumes are retained. Stop dev before running production builds.

### Verification

`npm run verify` validates Prisma, generates the client, runs lint,
format checks, strict type checks, Vitest including real service probes,
and builds both applications. Run `npm run db:generate` before standalone
tests on a clean install. The root lockfile pins dependencies including
a patched Effect 3 override for Prisma configuration.

The local Windows verification path uses standalone services. Compose
startup and GitHub-hosted execution require separate verification.

On the original Windows verification machine only, temporary binaries and
an initialized development cluster are in the ignored .tools directory.
If the standalone services have stopped, run these from the root before
starting the apps. Redis runs in the foreground, so use another terminal
for npm. Do not run Compose on the same ports at the same time.

```powershell
& .tools/node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe -D .tools/data -l .tools/pg.log start
Set-Location .tools/redis/Redis-8.12.2-Windows-x64-msys2
.\redis-server.exe --bind 127.0.0.1 --port 6379
```

Stop standalone Redis with Ctrl+C in its terminal. From the root stop
PostgreSQL with `& .tools/node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe -D .tools/data stop`.

## Authentication and test logins

For an existing checkout merge new variables from [.env.example](.env.example)
into the ignored root .env. Generate a separate random JWT_SECRET per
environment. The API requires 64–128 hex characters and rejects low-diversity
or repeated patterns. JWT_EXPIRES_IN is seconds (60–86400, default 3600).
Configure the expected issuer, audience and exact WEB_ORIGIN. Set HTTPS
origins in production. INTERNAL_API_URL optionally overrides the server-side
API destination. Only NEXT_PUBLIC_API_URL is public.

- Fan test login — create a disposable local account at /signup, log out,
  then use those credentials at /login. No shared production login exists.
  Prepare safe judge access before submission. Never publish admin credentials.
- Administrator — supply ADMIN_EMAIL and a unique ADMIN_PASSWORD (16–128
  characters) through temporary environment variables for `npm run admin`.
  Clear them afterwards. Existing admins remain unchanged and an existing
  fan address is refused. No public admin registration is available.
- Run `npm run db:migrate` to deploy checked-in migrations, never reset.
  Use `npm run db:generate` after schema changes.
- Run `npm test` against loopback services. Each run creates a dedicated
  test schema and scoped Redis counters. Test schemas remain for inspection.
  After building, run `npm run test:browser` with Edge on Windows or
  Playwright Chromium on Linux. Ports 3010 and 4010 must be available.
- Signup and login default to 10 and 20 attempts per peer per 60 seconds.
  Set SIGNUP_LIMIT, LOGIN_LIMIT and AUTH_WINDOW_SECONDS to tune. Behind
  Next, users share its quota. Redis failure returns 503. See the
  [architecture](ARCHITECTURE.md) for session and logging trade-offs.

## Engineering Goals

- Sub-second ball delivery.
- Reliable WebSocket reconnect and replay.
- Accurate cricket scoring.
- Transactional prediction processing.
- Grounded AI responses.
- Secure authentication.
- Responsive and accessible user interface.

## Documentation

- [Problem Statement](docs/PROBLEM_STATEMENT.md)
- [Architecture](ARCHITECTURE.md)
- [AI usage log](docs/AI_USAGE_LOG.md)
- [API Contract](docs/API_CONTRACT.md)
- [Requirements and verification matrix](docs/REQUIREMENTS_MATRIX.md)
- [Development Roadmap](docs/ROADMAP.md)

The problem statement defines official scope. The architecture and roadmap
record PitchPulse decisions. Proposed API extensions remain optional for clients.

## Performance

Run npm run load after building the API. See the [local results and
methodology](docs/benchmarks/websocket-load-test.md). 50 continuous clients
plus five reconnecting clients received 2,750/2,750 messages. The slowest
live receipt took 500.22 ms on loopback.

Target:

- 50 simultaneous WebSocket clients.
- Every ball delivered within one second.
- No missing ball events.
- No duplicate ball events.
- No out-of-order ball events.

Repeat these checks on the deployed endpoint before submission.

## Demo

Deployment URL: Coming soon.

## License

License to be selected after reviewing the
hackathon submission requirements.

## Match centre and worker

Run `npm run db:migrate` and `npm run db:generate` before starting
`npm run dev`. Sign in to predict the next over or send chat. Ask requires login. Standings and generated lines are public. Test with `npm run verify`, then
`npm run test:browser` and `npm run load` using local PostgreSQL and Redis.
Tests disable external AI calls.

For live AI set GROQ_API_KEY privately on the API and worker and give
AI_DAILY_REQUESTS a positive, verified budget. Run `npm run worker`
separately (production uses `node apps/api/dist/worker.js` with injected
environment). Without both settings, commentary stays pending, Ask uses
stored stats and chat cannot be approved. Never put credentials in NEXT_PUBLIC variables.

At 2.5 seconds per ball, 34,560 balls/day need at least 11,520 calls
with batches of three, plus backlog, retries, moderation and questions.
Check [Groq limits](https://console.groq.com/docs/rate-limits) for the
configured model, token throughput and pricing before enabling. Free
capacity and continuous coverage are unverified. Keep web, API, worker,
PostgreSQL and Redis available through January 31, 2027. Public HTTPS,
WSS and sustained load still need verification.

### Production checklist

Use a non-sleeping VM with a TLS reverse proxy and supervised Node
processes plus persistent PostgreSQL and Redis. Set NODE_ENV=production,
a private random JWT_SECRET, DATABASE_URL, REDIS_URL, PORT, WEB_ORIGIN
and CORS_ORIGINS. Build with NEXT_PUBLIC_API_URL set to the public HTTPS
API origin. Set INTERNAL_API_URL for the server proxy. Forward /ws
upgrades to the same API instance. Run migrations once per release before
starting processes. Budget up to ten default pg connections per API or
worker plus headroom for migrations. Use Redis with Lua, TIME and sorted
sets and avoid eviction of limiter keys. No BullMQ dependency is required.
On restart each API resumes the simulator from persisted state and
the worker reclaims expired leases. Confirm host capacity and backups.

### Shared AI controls

Use openai/gpt-oss-20b with low reasoning effort and no tools. The default
on_demand mode lets authenticated fans activate a shared ten-minute window,
30 minutes per user per UTC day. Switching off refunds unused time.
Ask allows 20 authenticated questions daily. The admin panel overrides
AI_COMMENTARY_MODE in Redis. Only always_on with sufficient capacity can
cover every ball. Disabled mode preserves stored lines and standard scores.
Use persistent Redis. The daily request ceiling defaults to zero. Commentary,
summaries and Ask stop at 70%, 80% and 90% of the shared ceiling respectively,
leaving capacity for moderation. AI_RPM limits minute buckets.

## Release and verification

See [Deployment](docs/DEPLOYMENT.md) for the production configuration,
cost model and release checklist. Run `npm run scale` locally to exercise
two separate API processes. [Measurements](docs/benchmarks/websocket-load-test.md)
include an interruption and restart. The worker also publishes the latest
completed innings summaries. A standard summary means no verified AI
selection was available.

### Three-line project description

PitchPulse streams simulated T20 cricket with live scores, predictions, moderated chat and grounded match answers.
Next.js and Express share typed contracts, PostgreSQL history, Redis fan-out and asynchronous Groq workers.
Next we will verify continuous AI capacity and public WSS latency, then harden operations for sustained play.
