# Krikbuzz Live - System Architecture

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

Avoid unnecessary microservices during the hackathon.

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
    Postgres   Redis          BullMQ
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
- createdAt
- updatedAt

The always-live demo match has ID "demo".

### Innings

Suggested fields:

- id
- matchId
- matchCycle
- inningsNumber
- battingTeam
- bowlingTeam
- totalRuns
- wickets
- legalBalls
- status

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
- batsmanId
- bowlerId
- batsmanRuns
- extraRuns
- totalRuns
- extraType
- isLegal
- isWicket
- dismissalType
- commentary
- createdAt

Constraints:

- Unique combination of matchId and seq.
- Sequence numbers must increase per match.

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
- payload
- createdAt
- publishedAt

Use a transactional outbox or another documented
reliable event-publishing mechanism to handle
failures between database commits and publication.

## 7. Cricket Simulation

The simulator generates a delivery at least once
every three seconds.

For each delivery:

1. Acquire the appropriate simulator lock.
2. Determine the current match state.
3. Generate a valid cricket delivery.
4. Allocate the next sequence number.
5. Persist the delivery.
6. Update the innings and match state.
7. Process completed-over prediction scoring.
8. Commit the database transaction.
9. Broadcast the ball event.
10. Queue AI commentary generation.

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
    Committed Ball Event
        |
    Redis Pub/Sub
        |
    WebSocket Hubs
        |
    Connected Fans

Every delivery must be persisted before publication.

AI commentary is delivered separately as an update
associated with the original ball sequence.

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

The transition must be race-condition safe.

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

Only one active simulator should generate deliveries
for the same match at a time.

Use database locking or a correctly implemented
distributed coordination mechanism.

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

## 13. AI Architecture

Use a provider-independent AI interface.

### Commentary

    Committed Ball
          |
      BullMQ Job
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

Use retries and timeouts.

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

Use deterministic calculations for numerical answers.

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

## 15. Observability

Track:

- Connected WebSocket clients.
- Ball generation rate.
- Event delivery latency.
- Reconnect count.
- Replay event count.
- Missing sequence detection.
- AI generation latency.
- AI provider failures.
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

ADR-004: BullMQ for asynchronous AI generation.

ADR-005: Modular monolith to minimize unnecessary
hackathon infrastructure complexity.

ADR-006: Deterministic statistics with grounded AI
rather than unrestricted LLM-generated statistics.