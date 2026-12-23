# PitchPulse WebSocket load test

December 22, 2026 · local Windows loopback · Node 26 · standalone PostgreSQL
17.12 and Redis 8.12.2. No k6 executable was available. Node and ws allow
one monotonic clock for the real scheduler, dispatcher and socket clients.

## Reproduce

Use the README setup with local services, default timing and connection
limits. Run from the root with the ignored development .env in place.

```sh
npm ci
npm run db:generate
npm run build -w @pitchpulse/api
npm run load
```

The runner applies migrations in a fresh local test schema and leaves
it for inspection. The harness opens real loopback sockets on an ephemeral
port. Fifty peers stay connected. Five more disconnect after sequence 5
and reconnect after sequence 9. The scheduler runs for 123 seconds and
the harness allows 1.2 seconds for final receipts. It compares individual
sequence sets against persisted rows, also checking order and duplicates.

## Observed results

| Metric | Value |
|---|---:|
| Duration | 123.008 s |
| Peak / continuously connected | 55 / 50 |
| Committed balls | 50 |
| Expected / actual live | 2,730 / 2,730 |
| Expected / actual replay | 20 / 20 |
| Expected / actual total | 2,750 / 2,750 |
| Success | 100% |
| Missing / duplicate / out of order | 0 / 0 / 0 |
| Unexpected disconnects or errors | 0 |
| Live receipts over 1,000 ms | 0 |
| Reconnected and caught up | 5 / 5 |
| Reconnect start to final missed receipt | 10.66–94.39 ms |
| Process user / system CPU time | 5.313 / 1.437 s |
| Final RSS, server and clients combined | 165,249,024 bytes |

| Live delay | Min | Mean | Median | P95 | P99 | Max |
|---|---:|---:|---:|---:|---:|---:|
| Milliseconds | 8.38 | 81.42 | 67.19 | 191.18 | 479.88 | 500.22 |

The start timestamp is performance.now() immediately after Prisma's
transaction promise resolves. The end is entry to the client message
handler before JSON decoding. Database commit-to-driver scheduling delay
is excluded, so the measurement can understate physical commit latency.
No cross-host clock skew. Nearest-rank percentiles exclude historical
replay. These numbers do not measure public WSS or browser paint latency.

All 50 outbox events were broadcast. Shared reconciliation recovered 14
tails ahead of ordinary dispatch. Cursors suppressed 770 redundant server
offers. Clients saw zero duplicates. No publication failures, slow-client
terminations or heartbeat losses occurred during this run.

## Separate failure exercises

- Socket suite restarts the HTTP server, hub and dispatcher against the
  same database with clients attached, then replays across two innings
  and a cycle. A client connects while another delivery is committed.
- Controlled peer tests inject reversed notifications, a missing final
  notification and an oversized queued write. The slow peer uses a test
  socket, not a throttled public network. A real non-ponging peer expires.
- The outbox tests simulate lost acknowledgement, lease expiry and retry.
  A repeated event is filtered by the real hub. Pending records survive
  publisher downtime. The restart test replaces the server in-process,
  not the operating system.
- Mobile Edge blocks networking across at least two deliveries, restores
  the socket, checks the missing sequence and confirms only the initial
  two REST requests were made.

## December 23 · Redis scaling

Run `npm run scale` with standalone local PostgreSQL and Redis. Two Node
processes on ports 61146 and 61140 served 25 negotiated clients each,
with independent schedulers at 1,100 ms. Redis connection interruption
through a test-only TCP proxy lasted two deliveries. After recovery we
verified chat again, restarted one process and reconnected one of its fans
to the other process. Both groups received a leaderboard update, approved
chat and commentary with mock AI. Minimum persisted gap was 1,053 ms
(the scheduler permits 50 ms drift correction).

17 deliveries × 50 clients yielded 850/850 (100%), including 56 replayed.
Live latency from post-commit callback to client receipt on one machine
averaged 69.30 ms, p95 371 ms, p99 and maximum 459 ms. Zero missing,
duplicates, out-of-order or over one second. This short local test does
not measure public WSS latency or sustained production availability.

### Final single-hub regression · December 23

npm run load used 55 clients, five reconnects, 50 balls and 1.1-second
mock provider delay. All 2,750 expected deliveries arrived, including 20
replays. Live average 62.33 ms, p95 94.30 ms, p99 153.20 ms and maximum
153.81 ms. No client-visible duplicate, gap, late arrival or ordering error.
Peak memory was not sampled. Final process RSS was 180,080,640 bytes.
