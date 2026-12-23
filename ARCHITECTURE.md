# PitchPulse - System Architecture

This document records PitchPulse design decisions. The official scope
and test evidence are mapped in [Requirements Matrix](docs/REQUIREMENTS_MATRIX.md).

## 1. Architecture Goals

- Low-latency real-time score delivery.
- Accurate and persistent cricket statistics.
- Reliable recovery after network disconnection.
- Secure authentication and authorization.
- Horizontally scalable WebSocket infrastructure.
- Non-blocking AI processing.
- Maintainable and testable code.

## 2. Architecture Style

Use a modular monolith with a separate frontend
and asynchronous AI worker.

Keep one backend codebase with a separate AI worker process. Avoid
microservices, Kubernetes, Kafka, GraphQL, complex CQRS frameworks,
extra databases, premature partitioning and unused infrastructure.

Design modules so they can be separated into
independent services in the future.

## 3. Monorepo

Use npm workspaces.

    apps/
      web/
      api/

    packages/
      shared/

    prisma/

    tests/
      contract/
      load/
      e2e/

## 4. High-Level Architecture

    Browser / Mobile
           |
      Next.js Client
           |
    -------------------
    |                 |
    REST API       WebSocket
    |                 |
    ------ Express ----
           |
    ---------------------------
    |          |              |
    Postgres   Redis          PG jobs
    |          |              |
    Storage    Pub/Sub        AI Worker
                              |
                           LLM API

## 5. Backend Modules

- Authentication module
- User module
- Match module
- Cricket simulation module
- Score calculation module
- WebSocket module
- Prediction module
- Leaderboard module
- Chat module
- AI commentary module
- AI Q&A module
- Moderation module
- Notification module

## 6. Database Design

### User

Suggested fields:

- id
- name
- email
- passwordHash
- role
- createdAt

Constraints:

- Unique email.
- Default role is FAN.

### Match

Suggested fields:

- id
- teamA
- teamB
- status
- currentInnings
- currentMatchCycle
- lastSequence
- nextDeliveryAt and lastDeliveryAt
- simulated (true for all generated matches)
- createdAt
- updatedAt

The always-live demo match has ID "demo".

### Innings

Suggested fields:

- id
- matchId
- matchCycle
- inningsNumber
- strikerId, nonStrikerId, currentBowlerId, targetRuns
- battingTeam
- bowlingTeam
- totalRuns
- wickets
- legalBalls
- status

Enforce unique (matchId, matchCycle, inningsNumber). Never reuse an
innings ID. Keep dependent match and innings foreign keys consistent.

### Player

Suggested fields:

- id
- name
- team
- role

### Ball

Suggested fields:

- id
- matchId
- inningsId
- seq
- over
- ballNumber
- nonStrikerId and dismissedPlayerId where applicable
- batsmanId
- bowlerId
- batsmanRuns
- extraRuns
- totalRuns
- extraType
- isLegal
- isWicket
- dismissalType
- scoreRunsAfter, wicketsAfter, legalBallsAfter
- commentary, commentaryStatus, attemptCount, processingLeaseUntil, leaseToken
- createdAt

Constraints:

- Unique combination of matchId and seq.
- Allocate contiguous sequences under the match lock across all cycles.
- Index (inningsId, over). Ball notation can repeat for illegal deliveries.

### Prediction

Suggested fields:

- id
- userId
- matchId
- inningsId
- over
- bucket
- status
- points
- createdAt
- scoredAt

Constraints:

- Unique combination of userId, inningsId and over.

Use a unique innings identifier across match cycles
to prevent conflicts when the demo match loops.

### ChatMessage

Suggested fields:

- id
- matchId
- userId
- text
- createdAt

### OutboxEvent

Suggested fields:

- id
- matchId
- eventType
- unique eventKey, attemptCount, nextAttemptAt, leaseUntil
- payload
- createdAt
- publishedAt

Index pending events by due time. Use the transactional outbox below.

## 7. Cricket Simulation

The simulator generates a delivery at least once
every three seconds.

Label every generated match “Simulated”. Accept a seed for deterministic
engine tests. Keep clocks and random input injectable.

Both the scheduler and admin endpoint call the same service. Configure
a target interval near three seconds, leaving measured headroom for
wake-up jitter, lock waits and commit time. Validate configuration
against the three-second ceiling. Wake for the persisted deadline
instead of sleeping a full interval after work completes.

For each delivery:

1. Lock the match row for the transaction.
2. Read database time after locking. If early, exit without writing.
   Otherwise load active innings and lock predictions on first delivery.
3. Generate a valid cricket delivery.
4. Allocate the next sequence number.
5. Persist the delivery.
6. Update the innings and match state.
7. Process completed-over prediction scoring.
8. Save post-ball totals, lastSequence, PENDING commentary and an
   outbox record. Advance nextDeliveryAt from the prior deadline.
   Enforce a minimum spacing from actual generation. Skip overdue slots
   after stalls instead of emitting catch-up bursts.
9. Commit all changes together. A rollback leaves the same sequence due.
10. Dispatch committed balls immediately. Schedule AI independently.

Use one database clock for due checks. Monitor actual commit gaps and
alert on any interval above three seconds. Tune spacing and headroom
under load. Outages can breach this target even with drift correction.

The simulator must not wait for the LLM.

Match cycles may reset the scoreboard but must
never reset the global per-match sequence.

## 8. Cricket Scoring Rules

- Six legal deliveries complete an over.
- Wides do not count as legal deliveries.
- No-balls do not count as legal deliveries.
- Extra runs contribute to the team score.
- Batsman runs contribute to individual statistics.
- Wickets must follow valid dismissal rules.
- Run rate is calculated from legal deliveries.
- Overs notation is not a decimal fraction.

Example:

    17 legal balls = 2.5 overs

Run rate:

    totalRuns * 6 / legalBalls

Handle zero legal deliveries safely.

## 9. Real-Time Event Flow

    Simulator
        |
    Database Transaction
        |
    Committed Ball (PENDING) Event
        |
    Lightweight Outbox Dispatcher
        |
    Local Hub (Redis Pub/Sub for two hubs)
        |
    Connected Fans

Every delivery must be persisted before publication.

AI commentary is delivered separately as an update
associated with the original ball sequence.

### Failure recovery

Use at-least-once publication. Claim due records with short recoverable
leases, preserve per-match order and acknowledge publication only after
the publish succeeds. A crash before sending leaves work retryable.
A crash after sending but before acknowledgement can repeat the same
event ID. Deduplicate by ID and (matchId, seq) at consumers. Publication
acknowledgement does not prove socket receipt. No exactly-once guarantee.

Keep AI enqueue independent of live publication. Sweep pending balls
after queue failures and reclaim expired processing leases. A queue
outage must not delay the dispatcher.

## 10. Reconnect and Replay

The client stores the last contiguous processed
ball sequence.

When reconnecting:

    /ws?matchId=demo&since=123

Server workflow:

1. Register the connection for live event buffering.
2. Read the current committed sequence watermark.
3. Fetch stored balls after the requested sequence
   up to the watermark.
4. Send missed balls in ascending sequence order.
5. Deduplicate buffered events.
6. Flush newer buffered events in order.
7. Transition the connection into live mode.

Read REST score and lastSequence in one consistent snapshot. Start
the socket at that cursor. Use a single serialized sender per socket.
Drain until empty and switch to live without yielding between the empty
check and switch. Ignore seq at or below the applied cursor. On a gap,
hold later events and fetch missing rows from PostgreSQL. Reconcile
against the committed watermark periodically and after Redis reconnect
to detect a lost final event. Bound replay and outgoing buffers. Close
slow connections for cursor-based recovery. Refresh recent commentary,
chat and leaderboard separately.

The client must detect gaps and recover from them.

Redis Pub/Sub is not durable storage.

PostgreSQL remains the source of truth for replay.

## 11. Horizontal Scaling

Use Redis Pub/Sub to distribute events across
multiple WebSocket server instances.

    Load Balancer
         |
    -----------------
    |               |
    WS Instance A   WS Instance B
    |               |
    ------ Redis ----
            |
         Postgres

Multiple schedulers may wake, but only one may commit a due delivery.
Use the same database transaction lock and deadline check as in Section 7.

## 12. Predictions

Allowed buckets:

- 0-5
- 6-10
- 11+

Scoring:

| Predicted / Actual | 0-5 | 6-10 | 11+ |
|---|---:|---:|---:|
| 0-5 | 10 | 3 | 0 |
| 6-10 | 3 | 10 | 3 |
| 11+ | 0 | 3 | 10 |

Predictions must be locked atomically when the
first delivery of the relevant over is committed.

Prediction scoring must be idempotent.

The leaderboard is calculated from committed
prediction scores.

Submission and delivery lock the same match row first. Resolve the
active cycle and next eligible one-based over before inserting. Reject
duplicates through the unique constraint. Optionally compare matchCycle
to reject stale clients. First delivery includes wides and no-balls.
Count extras in the over total. Use SUBMITTED → LOCKED → SCORED.
Settle only LOCKED rows once at six legal balls and publish the committed
leaderboard. Proposed incomplete-over rule is LOCKED → VOID with no
points. Void unused submissions at innings end. Keep historical scores,
default to the active cycle and defer historical and all-time views.

## 13. AI Architecture

Use a small provider interface with one provider initially. Verify quotas,
cost and measured capacity including chat, Q&A and retries before enabling
continuous production generation. Avoid LangChain, vector stores and RAG.

### Commentary

    Committed Ball
          |
      PostgreSQL micro-batch lease
          |
       AI Worker
          |
        LLM API
          |
    Persist Commentary
          |
    Broadcast Commentary Update

The commentary prompt receives only verified
information from the relevant delivery.

Configure batch size (initially two or three, one if required) and
maximum wait from the oldest pending ball. Flush on size or timeout,
including partial batches. Claim PENDING → PROCESSING with a lease.
Use isolated delivery facts keyed by match and sequence. Request JSON
items {seq, text}, one line per ball. Check schema, sequence membership,
uniqueness, completeness and factual consistency before persistence.
Reject invented facts and cross-ball references. Persist valid lines
once against their original sequences as GENERATED. Retry missing or
invalid items with timeouts, bounded exponential backoff and attempt
limits. Return retryable items to PENDING and mark exhausted items FAILED.
Reject stale worker writes using the lease token. Track request counts,
latency, failures, quota errors, oldest pending age and per-ball coverage.
Fallback is a display source only. FAILED balls remain unmet coverage.

Fallback commentary must be identified separately
from successful AI-generated commentary.

### Ask the Match

    User Question
          |
    Question Classification
          |
    Approved Database Query
          |
    Verified Structured Facts
          |
    Natural Language Response

Never allow the LLM to execute unrestricted SQL.

Use deterministic calculations for numerical answers. Allowlist intents
and parameterized queries scoped to the current cycle. Render verified
numbers directly and reject unsupported claims.

If the required facts are unavailable, return
a clear refusal.

### Moderation

    User Message
          |
    Authentication
          |
    Input Validation
          |
    Rate Limiting
          |
    AI Moderation
          |
    Database Persistence
          |
    WebSocket Broadcast

Atomically prune expired entries, count, admit and expire per-user
Redis entries in one sliding-window operation using unique request IDs.
Permit five in any ten seconds. If moderation or limiting is unavailable,
propose HTTP 503 with no persistence or broadcast.
Abusive messages must return HTTP 422.

Messages must not be broadcast before moderation.

## 14. Security

- JWT bearer authentication.
- Secure password hashing.
- Server-side role enforcement.
- Request validation.
- Environment-based secret management.
- Restricted CORS.
- Chat rate limiting.
- XSS prevention.
- Safe database queries.
- WebSocket resource limits.

Use Zod at startup and request boundaries, Helmet headers, Pino redaction
and ioredis. Prefer Argon2id after native build verification, with bcrypt
as the compatibility alternative. Provision admins server-side only.
Never log or return secrets, password hashes or internal errors.
Validate socket origins and inputs and cap connection resources.

## 15. Observability

Track:

- Connected WebSocket clients.
- Ball generation rate.
- Event delivery latency.
- Reconnect count.
- Replay event count.
- Missing sequence detection.
- AI generation latency, request volume, failures and quota errors.
- Outbox lag, retry counts and maximum committed delivery interval.
- API error rates.

Never fabricate monitoring or benchmark results.

## 16. Scaling to 100,000 Fans

Potential bottlenecks:

- WebSocket connection memory.
- Network egress.
- Fan-out CPU usage.
- Slow-client backpressure.
- Reconnect storms.
- Database replay queries.

Potential solutions:

- Horizontal WebSocket scaling.
- Efficient event serialization.
- Connection backpressure limits.
- Redis Pub/Sub.
- Indexed replay queries.
- Reconnect jitter.
- Snapshot caching.
- Separate background workers.

Actual bottlenecks must be established through
performance testing.

## 17. Deployment Strategy

Preferred approach:

- Docker Compose for local development.
- Next.js frontend on a compatible hosting platform.
- Express backend on a long-running container host.
- Managed PostgreSQL.
- Managed Redis.

The backend hosting platform must support persistent
WebSocket connections and a continuously running
ball simulator.

Do not deploy the simulator exclusively as a
short-lived serverless function.

## 18. Architecture Decisions

ADR-001: PostgreSQL over MongoDB for relational
integrity and transactional prediction processing.

ADR-002: Native WebSockets for mandatory protocol
compatibility.

ADR-003: Redis Pub/Sub for distributed event fan-out.

ADR-004: PostgreSQL leases for asynchronous AI generation.

ADR-005: Modular monolith to minimize unnecessary
hackathon infrastructure complexity.

ADR-006: Deterministic statistics with grounded AI
rather than unrestricted LLM-generated statistics.


## 19. Phase 1 authentication (implemented locally)

```text
Browser ── same-origin JSON ── Next /session/{signup,login,me,logout}
                               │ HttpOnly cookie ↔ Bearer token
Direct API client ─────────── Express /api/auth/{signup,login,me}
                               ├─ Redis atomic limits
                               └─ Prisma → PostgreSQL User
```

User has UUID id, name (80), unique normalized email (254), passwordHash,
FAN or ADMIN role defaulting to FAN and createdAt/updatedAt timestamptz(3).
The migration checks lowercase trimmed email and nonempty name. Prisma
generates identifiers and update times. Unique conflicts map to 409 even
under parallel signup. Public selects include only id, name, email and role.
Signup discards extra fields and sets FAN explicitly. Provisioning uses an
empty-update upsert and refuses a FAN conflict. It never rotates credentials.

Argon2id uses independent salts, 19 MiB, two iterations and one lane.
Unknown accounts verify against a dummy hash. HS256 tokens carry sub,
iat, exp, issuer and audience. Authentication verifies them and reads the
current role by UUID on each request. This costs one lookup but role
changes apply immediately. The role guard is reusable for simulation later.

Next stores the token in a host-only HttpOnly SameSite=Lax session cookie,
Secure in production. JSON mutations require a matching configured Origin.
Logout clears this cookie. Copied bearer tokens survive until expiry.
Use HTTPS and separate production secrets. The browser never persists a
JWT in localStorage. React renders names as text. Prisma binds query inputs.

Signup and login use separate Redis counters per socket peer with an atomic
first-request TTL. A fixed window permits boundary bursts. Forwarded IP
headers are ignored. Browser users sharing one Next server also share
its API quota. Before public load, tune limits and consider verified edge
limits per client. Never enable blanket proxy trust. Redis errors fail
closed with 503, with reconnect attempts. No chat limiter exists yet.


## 20. Phase 2 implementation

Transaction advisory locking serializes first creation of demo, 22
simulated Players and the first Innings. Restart preserves progress.
Ball references Innings by ID, match, cycle and innings number and has
a unique match/sequence index. Lineup IDs are engine-managed strings.

India bats first. Five bowlers rotate for at most four overs each.
Bowled is the only dismissal. Wides and no-balls add one extra without
bat runs. A no-ball awards a free hit until a legal delivery, suppressing
bowled as a dot. Odd runs swap strike and six legal deliveries swap ends.
Chases stop at first-innings runs plus one, retaining full boundary awards.
Ten wickets or 120 legal balls end an innings. Ties stand. The final
result remains on Match while the next cycle opens immediately. No
run-outs, byes, weather, super overs or external statistics.

Both triggers lock Match FOR UPDATE before checking PostgreSQL time.
Next deadline is the later of the previous deadline plus interval and
current generation time plus interval minus 50 ms. Ticks never overlap.
Failures retry after one second. Outages and stalls may exceed three
seconds. Missed ticks never produce bursts. One transaction advances
Match and Innings, saves Ball with JSON score, creates any successor
and inserts OutboxEvent keyed ball:<matchId>:<seq>.

The pull dispatcher claims the oldest unpublished match event via a
conditional update, 15-second lease and token-guarded acknowledgement.
Backoff is 250 ms to 60 seconds. Publishers must honor shutdown and
10-second abort signals and deduplicate keys. Phase 3 connects the WebSocket room below.
At 2500 ms expect 34,560 balls and as many events per day, about
12.6 million of each annually. No automatic deletion. See the
[local timing report](docs/REQUIREMENTS_MATRIX.md).


## 21. Phase 3 single-instance WebSocket delivery

The Express HTTP server upgrades public /ws subscriptions for the configured
demo room. Browser origins must match the allowlist. Native clients can omit
Origin. One bounded client registry handles this match. The ws server limits
payloads to 1 KiB by default, caps connections at 500 and pings every 15 s.
A missed pong terminates the peer. Shutdown stops dispatch and heartbeat,
terminates peers and closes storage. A new upgrade is rejected during drain.

The outbox dispatcher calls a replaceable Publish function. While a room
is populated it checks the ordered head roughly every 80 ms when idle,
then drains available records. Each event is serialized once. Publication
means acceptance by the room, not remote receipt. On idle rooms the backlog
remains durable. At-least-once retries may overlap recovery. Stored Ball
score JSON now includes the active match snapshot for socket playback.
Terminal events retain the completed innings score and carry the next
innings state separately. Legacy balls without that extension retain
their original score. The web client refreshes its snapshot if needed.

Register each peer before querying lastSequence. A single writer fetches
ascending pages of 64 balls through that watermark. Notifications received
in parallel enter a sequence map. Ignore already sent or buffered keys.
Read missing prefixes from PostgreSQL before draining later entries.
Drain and switch to live synchronously. A shared watermark check every
roughly 400 ms heals a lost tail even without a later event. Common tails
use one lookup. A stalled consumer exceeding the 256 KiB socket or pending
budget is disconnected for cursor-based recovery. Metrics every 30 seconds
include active and closed peers, nonzero cursor connections (a resume
proxy), offers, retries, duplicates, recoveries and backlog. Client receipt
latency requires the instrumented load harness.

The browser starts at the consistent REST watermark, ignores duplicates
and reconnects on gaps. Jittered exponential retries cap at 15 seconds.
A 20-second inactivity watchdog covers silent network loss. Changing
history depth refreshes the snapshot. Healthy sockets need no REST polling.

### Hosting feasibility

Use an always-on Node instance with persistent PostgreSQL and Redis, TLS
termination, upgrade forwarding and restart supervision through Jan 31,
2027. [Render Web Services](https://render.com/docs/websocket) support
persistent sockets, but instance replacement disconnects them. Avoid the
[idle free tier](https://render.com/docs/free). Another option is an
always-running Railway service with [serverless sleeping](https://docs.railway.com/deployments/serverless)
disabled. Check account limits and funding before activation. At 34,560
events/day and 50 clients expect 1,728,000 live messages/day, about 1.73 GB
of payload at an assumed 1 KB each before TLS, framing and replay. PostgreSQL
stores both the ball and event payload. Budget for indexes, history and
idle backlog. Public deployment remains pending. See the December 23 cross-instance benchmark.

## Implemented transaction boundaries for Phases 4–6

Submission locks the Match row used by the simulator before checking the
next eligible over. A unique user, innings and over key protects retries.
The first delivery locks picks, even for extras. The delivery transaction
settles a completed over including extras, awarding 10 for exact, 3 for
adjacent and 0 otherwise. Incomplete overs are void. Only unsettled rows
change. Leaderboard snapshots and their outbox entries commit with play.
Rank by current cycle points descending then user ID ascending. Accuracy
counts exact hits among scored picks. Full standings aggregation inside
the transaction needs benchmarking at larger fan counts.

The Ball table doubles as the durable job queue to avoid a second enqueue
write. Workers claim due jobs with SKIP LOCKED, release locks before Groq
requests and commit validated lines and outbox events together. Model
output is constrained to supplied ball-specific phrasings. Ask recognizes
supported questions, computes answers from a consistent PostgreSQL snapshot
and only accepts a supplied verified answer. Unsupported questions receive
a refusal. Ask requires a fan or admin session and defaults to 20 questions per UTC day per user. Redis coordinates the daily provider budget and
429 cooldown. Per-process concurrency and timeouts bound in-flight work.

Redis TIME and a Lua sorted-set operation admit five valid chat attempts
per user in a rolling ten seconds before moderation. Explicit threats can
be rejected locally. Approval always requires a schema-validated AI verdict.
A Redis or moderation outage fails closed. Approved text and its outbox
event commit together. Rejected text is discarded. Chat renders as plain
text and merges by ID. Auxiliary events use stable eventId keys and a
separate dispatch lane. Reconnection restores recent history and standings
from REST without changing the contiguous ball cursor.

## Multi-instance transport

API processes publish leased outbox events to REDIS_CHANNEL plus match ID.
Each uses a separate ioredis subscriber, resubscribes on readiness and
recovers recent auxiliary events from PostgreSQL after a disconnect.
Subscribers validate envelopes, deduplicate auxiliary keys in a bounded
set and retain the existing ball replay cursor and 400 ms tail check.
Namespaces must be unique across environments. Redis stores no replay log.

## AI control and innings lifecycles

Redis stores the shared mode override, expiring per-user daily counters
and active session deadlines. A Lua operation reserves time once per user.
Concurrent tabs reuse the same deadline. Explicit stop refunds unused
time. The worker only claims deliveries from the current shared activation
window in on_demand mode. Every viewer can read already generated lines.
The same PostgreSQL Ball row is leased once regardless of viewer count.
Always-on scans all due rows, including backlog. Disabled mode leaves chat,
Ask and summaries independent. UTC counters expire after two days.
Persist Redis and synchronize system clocks. Account-wide limits may
reset differently. API and worker share the same logical schema and keys.

Every completed Innings row becomes a durable job in the delivery
transaction. A worker leases its ID for 60 seconds, derives four verified
facts from the frozen innings and accepts exactly three distinct model
selections including the score. One transaction checks the lease, stores
highlights and writes the unique summary event. Exhausted attempts yield
a standard summary. Summary model selection is constrained, so wording
variety is limited. Ask caches only verified phrasings keyed by the freshly
computed fact and rechecks them against current choices before reuse.
