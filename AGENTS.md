# AGENTS.md

## 1. Project Identity

Project Name: PitchPulse

Repository: pitchpulse

Official hackathon problem: Krikbuzz Live

Tagline: Every Ball. Every Fan. Every Second.

Project Type: Full-stack hackathon application.

Objective: Build a reliable, scalable, AI-powered,
real-time cricket match centre that satisfies every
mandatory hackathon requirement and maximizes the
evaluation score.

## 2. Source of Truth

Before implementing any feature, read:

- docs/PROBLEM_STATEMENT.md
- ARCHITECTURE.md (authoritative)
- docs/API_CONTRACT.md
- docs/ROADMAP.md
- docs/REQUIREMENTS_MATRIX.md

If instructions conflict, prioritize the official
problem statement and mandatory API contract.

Do not silently change the required API contract.

## 3. Technology Stack

### Frontend
- Next.js
- React
- TypeScript
- Tailwind CSS
- shadcn/ui
- Framer Motion
- Recharts

### Backend
- Node.js
- Express.js
- TypeScript
- Native WebSocket using ws

### Database
- PostgreSQL
- Prisma ORM

### Infrastructure
- Redis
- BullMQ
- Docker Compose

### AI
- Provider-independent LLM abstraction
- One provider initially, selected after checking quotas
- Grounded match Q&A
- Asynchronous commentary
- AI chat moderation

### Testing
- Vitest
- Supertest
- Playwright
- k6

### CI/CD
- GitHub Actions

## 4. Development Principles

- Use TypeScript strict mode.
- Write modular and maintainable code.
- Follow separation of concerns.
- Prefer simple solutions over unnecessary abstractions.
- Avoid premature optimization.
- Use reusable components.
- Validate all external input.
- Use consistent naming conventions.
- Handle errors explicitly.
- Never leave critical features as placeholders.
- Do not introduce unnecessary dependencies.
- Keep dependencies compatible and pin their versions.

## 5. Implementation Workflow

For every implementation task:

1. Read the relevant documentation.
2. Inspect existing code.
3. Identify dependencies and affected files.
4. Explain the implementation plan.
5. Implement the requested feature.
6. Add or update automated tests.
7. Run tests, linting and type checking.
8. Fix failures introduced by the implementation.
9. Update relevant documentation.
10. Report results and remaining limitations.

Work on one implementation phase at a time.

Do not automatically proceed to the next phase.

Do not rewrite unrelated working code.

## 6. Mandatory Engineering Rules

### Authentication

- New users must always receive the fan role.
- Never accept a client-provided admin role.
- Enforce authorization on the server.
- Hash passwords securely.
- Never expose passwords or password hashes.
- Validate JWT tokens.
- Protect admin-only endpoints.

### Cricket Simulation

- The demo match must have ID "demo".
- Generate at least one delivery every three seconds.
- The simulator must run continuously.
- Every delivery must be persisted.
- Sequence numbers must increase monotonically.
- Sequence numbers must not reset when matches loop.
- Wides and no-balls must not increase legal ball count.
- Calculate scores and run rates accurately.
- Prevent duplicate simulator execution.

### WebSockets

- Use native WebSockets, not Socket.IO.
- Preserve the mandatory WebSocket URL.
- Persist deliveries before broadcasting.
- Deliver every ball to connected fans within one second.
- Replay missed balls in sequence order.
- Prevent replay-to-live race conditions.
- Prevent duplicate and out-of-order delivery.
- Implement heartbeat and connection cleanup.
- Handle slow clients and backpressure.

### Predictions

- Allow only the required prediction buckets.
- Prevent duplicate predictions using database constraints.
- Lock predictions when the corresponding over starts.
- Use database transactions for locking and scoring.
- Make scoring idempotent.
- Broadcast leaderboard updates.

### AI

- Never block live score updates while waiting for AI.
- Never invent cricket statistics.
- Use stored match data as the source of truth.
- Compute numerical statistics deterministically.
- Treat user prompts as untrusted input.
- Refuse unsupported questions.
- Implement provider timeouts and failure handling.
- Never expose API keys.
- Do not claim fallback text is AI-generated.

### Fan Chat

- Require authentication for posting messages.
- Validate message length and content.
- Enforce five messages per ten seconds.
- Moderate messages before broadcasting.
- Return HTTP 422 for abusive messages.
- Prevent XSS.
- Keep messages isolated by match.

### Approved PitchPulse engineering decisions

These are internal rules. Keep the official requirements and proposed
API extensions distinct. Follow docs/ARCHITECTURE.md for failure handling.

- Retain the modular monolith. Use Zod for configuration and input,
  Helmet for HTTP headers, Pino with redaction and ioredis for Redis.
- Prefer Argon2id. Use bcrypt if native deployment compatibility requires
  it. Provision admins only through a controlled server-side process.
- Label generated matches as simulated. Support seeded test runs.
- Serialize automatic and admin delivery through the same transaction
  lock and persisted nextDeliveryAt. Budget drift below the three-second limit.
- Atomically write delivery, score snapshot, match cursor and outbox.
  Deduplicate at-least-once publications and recover gaps from PostgreSQL.
- Return lastSequence with the matching REST snapshot. Bound socket buffers.
- Scope predictions to cycle-specific innings. Lock on the first delivery,
  even an illegal ball. Include extras and preserve historical scores.
- Apply the chat limit atomically in Redis over a rolling ten seconds.
- Use bounded AI micro-batches and validated per-sequence results.
  Verify provider quota before continuous production generation.
- Start meaningful tests in Phase 0. Test failures, retries, concurrency
  and reconnects. Integrate UI and verify deployments incrementally.
- Record evidence in the requirements matrix before marking items verified.

## 7. Frontend Standards

- Mobile-first responsive design.
- Dark sports-dashboard visual theme.
- Accessible typography and contrast.
- Keyboard navigation.
- Screen-reader support.
- Loading states.
- Empty states.
- Error states.
- Offline and reconnecting indicators.
- Avoid unnecessary animations.
- Never replace working backend features with mock data.

## 8. Security

- Store secrets in environment variables.
- Provide .env.example without real secrets.
- Never commit .env files.
- Validate request bodies and query parameters.
- Use secure authentication practices.
- Prevent SQL injection and XSS.
- Configure CORS appropriately.
- Do not expose internal error details to clients.
- Apply appropriate API rate limits.

## 9. Testing Standards

Every critical feature must have meaningful tests.

Required coverage includes:

- Authentication and authorization.
- API contract compliance.
- Cricket scoring edge cases.
- WebSocket fan-out.
- Reconnect replay.
- Prediction concurrency.
- Duplicate prediction prevention.
- Prediction scoring.
- Chat moderation.
- Chat rate limiting.
- AI grounding and refusal.
- Provider failure handling.
- Mobile frontend workflows.

Never create fake tests that pass without validating
actual functionality.

Never report performance numbers that were not measured.

## 10. Git Workflow

Use conventional commit messages.

Examples:

- chore: initialize project
- feat: implement cricket simulator
- fix: prevent duplicate ball delivery
- test: add websocket reconnect tests
- docs: update architecture documentation

Keep changes small and focused.

Do not commit secrets, build artifacts or node_modules.

## 11. Definition of Done

A feature is complete only when:

- Implementation is working.
- Mandatory contracts are preserved.
- Relevant tests pass.
- Type checking passes.
- Error cases are handled.
- Documentation is updated.
- No critical security issues remain.

## 12. Final Objective

Prioritize in this order:

1. Mandatory requirements.
2. Correctness and reliability.
3. Automated test compatibility.
4. Performance.
5. User experience.
6. Official bonus features.
7. Additional innovation.
