# PitchPulse deployment

## Scope and cost

No public deployment, subscription or submission has been made. The
simplest priced option evaluated is one always-running Linux VM with
TLS proxy, supervised containers and private persistent storage. This
has one failure domain. Build images in CI or on a separate machine.
[DigitalOcean Basic pricing](https://www.digitalocean.com/pricing/droplets)
lists 2 vCPUs, 4 GiB RAM, 80 GiB disk and 4,000 GiB transfer at
$0.03571/hour capped at $24/month. December 23–31 plus January costs
about $31.71 before tax, backups, domain and AI. Confirm actual regional
pricing, funding and capacity before purchase. No free uptime guarantee.

### Planning assumptions for 40 days

- 34,560 deliveries per day at 2.5 s gives 1,382,400 balls. At 2 KiB
  per ball including indexes and 2 KiB per outbox row, allow 5.3 GiB
  combined. At 1 KiB per commentary plus its event allow 1.32 GiB more.
  At 5,000 chats and 2,000 picks daily, allow 0.54 GiB at 2 KiB each
  including chat events. Measure actual relation sizes, WAL and backups.
  Keep full ball and outbox history. Alert at 60% disk utilization.
- With 50 fans at 1 KiB per delivery expect about 66 GiB outbound plus
  replay, TLS, pages and non-ball events. Start with 512 MiB for each
  Node API and web server, 384 MiB for the worker, 256 MiB for Redis
  and 1 GiB PostgreSQL. These are estimates. Observe resident memory,
  queue age, active sockets, event loop delay and durable Redis storage.
- At three deliveries per call, continuous generation needs at least
  11,520 calls/day or 460,800 calls total. Allow additional capacity for
  retries and interactions. With the 70% cutoff, budget at least 16,458
  calls/day before competing traffic. A 10-minute session is roughly 80
  calls, 30 minutes roughly 240. Simultaneous activations share jobs.
  Six per batch could halve call count but take 12.5 seconds to fill.
  The default wait is 5.5 seconds. Partial batches increase call count.
- The tested account reported 100 requests/day and 8,000 tokens/minute.
  See [Groq limits](https://console.groq.com/docs/rate-limits) and
  [models and prices](https://console.groq.com/docs/models). Confirm
  RPM, daily token limits and actual plan in the account dashboard.
  At $0.17/M input and $0.36/M output, an illustrative 300 input and
  150 output tokens per call would cost about $48.38 for 460,800 calls
  if metered at those rates. This is neither a quote nor proof of capacity.

## Release steps

1. Provision PostgreSQL 17 on a persistent private volume. Create an
   application database and non-superuser owner for migrations. Back up
   before releases and test restoration. Use encrypted remote connections
   with verified certificates. Budget ten connections per API or worker
   plus migration and operations headroom. Set DATABASE_URL to the private
   PostgreSQL URI through the host secret manager.
2. Provision private Redis 7.4+ with append-only persistence, noeviction,
   ACLs for Lua, sorted sets, counters and Pub/Sub. Use REDIS_URL with
   rediss:// for remote TLS or redis://redis:6379 on an isolated container
   network. Set REDIS_CHANNEL uniquely per environment. Use a separate
   Redis database per environment for quotas. Never expose database ports.
3. Copy the non-secret defaults from .env.example. Inject GROQ_API_KEY
   into API and worker only. Use GROQ_MODEL=openai/gpt-oss-20b,
   AI_COMMENTARY_MODE=on_demand, AI_COMMENTARY_SESSION_MINUTES=10,
   AI_COMMENTARY_USER_DAILY_MINUTES=30, AI_ASK_USER_DAILY_LIMIT=20,
   AI_BATCH_SIZE=3, AI_BATCH_WAIT_MS=5500, AI_TIMEOUT_MS=4500,
   AI_ATTEMPTS=3, AI_CONCURRENCY=3 and AI_RPM=8. AI_DAILY_REQUESTS=0
   disables external calls. Choose a positive budget only after checking
   available quota. A cap of 90 allows at most 63 commentary requests.
   Summary requests also have a 10% feature cap. Only always_on plus
   adequate funding and verified coverage can meet every-ball AI.
4. Create HTTPS DNS names for the web and API services and provision
   trusted certificates. Build from the repository root with Docker
   BuildKit. Replace api.example.org before building. No secrets in build
   arguments. The Docker targets have not been executed locally.

       for target in migrate api worker web; do
         docker build --target "$target" --build-arg NEXT_PUBLIC_API_URL=https://api.example.org -t pitchpulse-$target .
       done

5. Configure API and worker with NODE_ENV=production, PORT=4000,
   CORS_ORIGINS=https://play.example.org, JWT_ISSUER=pitchpulse-api,
   JWT_AUDIENCE=pitchpulse-web, JWT_EXPIRES_IN=3600, AUTH_WINDOW_SECONDS=60,
   LOGIN_LIMIT=20, SIGNUP_LIMIT=10, CHAT_LIMIT=5, CHAT_WINDOW_MS=10000
   and a random 48-byte hex JWT_SECRET shared between replicas. Keep
   ADMIN_EMAIL and ADMIN_PASSWORD out of runtime. Provision an admin
   separately using npm run admin in a controlled environment. Supply
   SIMULATOR_ENABLED=true, SIMULATOR_MATCH_ID=demo and
   SIMULATOR_INTERVAL_MS=2500. Use example WS defaults initially.
6. Run the migrate target once with DATABASE_URL on the private network
   before rolling out the API. Its command is npm run db:migrate.
   Start the api target with restart supervision (npm run start:api for
   non-container execution). Forward /api and /ws including Upgrade and
   Connection headers. Set idle timeout above WS_HEARTBEAT_MS. A second
   API must use the same database, channel and Redis. Both schedulers
   use the same locked match row. Check logs for subscription readiness.
7. Start one worker target with the same backend settings using
   npm run start:worker. Monitor pending age and failed jobs. The worker
   also generates standard summaries if the key or budget is absent.
8. Start web with NODE_ENV=production, PORT=3000,
   WEB_ORIGIN=https://play.example.org, NEXT_PUBLIC_API_URL matching the
   build and INTERNAL_API_URL pointing to the reachable API origin.
   Without containers use npm run start:web. HTTPS API configuration
   derives wss://api.example.org/ws?matchId=demo&since=0. Session
   cookies are Secure and HttpOnly in production. Never set secrets in
   NEXT_PUBLIC variables.
9. Check GET /api/health for HTTP 200 and exactly {"status":"ok"}.
   Check GET /api/matches twice for demo advancing. Create a fresh fan
   at /signup, log out and back in. Test a prediction, Ask and chat.
   Verify provider results and three highlights after an innings ends.
10. In browser network tools verify a 101 WSS upgrade, contiguous ball
    sequences and recovery after going offline. Repeat npm run scale
    locally before release. Measure public latency separately with 50
    clients against an authorized staging environment.
11. Configure uptime and expiry alerts on the web root and health URL.
    Also alert on stale lastSequence, worker backlog, Redis memory,
    subscription failures and provider limits. Health alone checks
    liveness. Monitoring must not be used to evade sleep policies.
12. Restart one API and the worker under supervision. Check sequence
    continuity, outbox recovery, expired leases and session allowances.
    Keep the previous image for rollback. Never reset replay storage.
13. Maintain funding, domain, certificates, backups and incident alerts
    through January 31, 2027. Before December 27, 2026 at 23:59 IST,
    check the public repo and demo from a clean browser. Submission
    remains manual.
