# PitchPulse - API Contract

## 1. Contract Rules

The mandatory endpoint paths, request fields and
required response fields must remain unchanged.

Additional response fields are permitted only when
they do not break compatibility.

Where the official problem statement does not define
a response schema or status code, this document
provides proposed implementation conventions.

The [matrix](REQUIREMENTS_MATRIX.md) identifies official obligations.
Sections 2–16 retain the project contract. Section 17 explains compatible
PitchPulse additions. Existing clients need no new request fields.

## 2. Authentication

Protected endpoints use:

    Authorization: Bearer <token>

Roles:

- FAN
- ADMIN

New signups always receive the FAN role.

## 3. Health Check

GET /api/health

Required response:

    {
      "status": "ok"
    }

## 4. Signup

POST /api/auth/signup

Request:

    {
      "email": "fan@example.com",
      "password": "example-password",
      "name": "Cricket Fan"
    }

Required response structure:

    {
      "token": "<jwt>",
      "user": {
        "id": "<user-id>",
        "name": "Cricket Fan",
        "email": "fan@example.com",
        "role": "FAN"
      }
    }

PitchPulse success status: 201.

## 5. Login

POST /api/auth/login

Request:

    {
      "email": "fan@example.com",
      "password": "example-password"
    }

Required response structure:

    {
      "token": "<jwt>",
      "user": {
        "id": "<user-id>",
        "name": "Cricket Fan",
        "email": "fan@example.com",
        "role": "FAN"
      }
    }

PitchPulse success status: 200.

### Implemented PitchPulse authentication conventions

Email is trimmed and lowercased. Passwords are 8–128 UTF-16 code units,
never truncated. Names are trimmed and 1–80 characters. Extra role
fields are ignored. Signup returns 409 on normalized email conflicts.
Invalid fields return 400, oversized bodies 413, and invalid login
credentials the same 401 for unknown accounts and incorrect passwords.
Limits use Redis fixed windows per direct peer for each route (default
10 signup and 20 login requests per minute). Exceeding a limit returns
429 with Retry-After. Limiter outages return 503.

GET /api/auth/me is a PitchPulse extension. Supply Authorization: Bearer
<token> and receive 200 with `{"user":{"id":"…","name":"…","email":"…","role":"FAN"}}`
or 401 for missing, invalid or expired credentials. Protected role checks
return 403 for insufficient privileges. Next browser routes under /session
keep JWTs out of page JavaScript. Direct mandatory responses retain token.

## 6. Get Matches

GET /api/matches

Must include the always-live match with ID "demo".

Proposed response:

    {
      "matches": [
        {
          "id": "demo",
          "status": "LIVE",
          "teamA": "India",
          "teamB": "Australia",
          "innings": 1,
          "score": {
            "runs": 72,
            "wickets": 2,
            "overs": "8.3"
          }
        }
      ]
    }

## 7. Get Missed Balls

GET /api/matches/:id/balls?since=<seq>

Example:

    GET /api/matches/demo/balls?since=120

Required response structure:

    {
      "balls": [
        {
          "seq": 121,
          "matchId": "demo",
          "innings": 1,
          "over": 10,
          "ballNumber": 1,
          "runs": 4,
          "isWicket": false
        }
      ]
    }

Return all balls with seq greater than since.

Return results in ascending sequence order.

## 8. WebSocket

Required connection URL:

    /ws?matchId=<id>&since=<seq>

Example:

    ws://localhost:4000/ws?matchId=demo&since=120

Required ball message fields:

    {
      "type": "ball",
      "seq": 121
    }

Proposed complete ball event:

    {
      "type": "ball",
      "seq": 121,
      "matchId": "demo",
      "innings": 1,
      "over": 9,
      "ballNumber": 1,
      "runs": 4,
      "isLegal": true,
      "isWicket": false,
      "score": {
        "runs": 76,
        "wickets": 2,
        "overs": "9.1",
        "runRate": 8.29
      }
    }

The seq field must be an increasing integer.

Historical balls must arrive before live balls.

## 9. Additional WebSocket Events

The following are proposed application extensions.

### Commentary

    {
      "type": "commentary",
      "ballSeq": 121,
      "text": "Four runs from that delivery!"
    }

### Chat

    {
      "type": "chat",
      "message": {}
    }

### Leaderboard

    {
      "type": "leaderboard",
      "leaderboard": []
    }

### Innings Summary

    {
      "type": "innings_summary",
      "innings": 1,
      "highlights": []
    }

Additional events must not interfere with the
required ball sequence protocol.

## 10. Submit Prediction

POST /api/matches/:id/predictions

Authentication required.

Request:

    {
      "innings": 1,
      "over": 10,
      "bucket": "6-10"
    }

Allowed bucket values:

- "0-5"
- "6-10"
- "11+"

Rules:

- One prediction per fan per over.
- Prediction must be submitted before the over starts.
- Duplicate and late predictions must be rejected.

HTTP 409 for duplicates or
already-started overs.

## 11. Leaderboard

GET /api/matches/:id/leaderboard

Proposed response:

    {
      "leaderboard": [
        {
          "rank": 1,
          "userId": "<user-id>",
          "name": "Cricket Fan",
          "points": 30
        }
      ]
    }

## 12. Fan Chat

POST /api/matches/:id/chat

Authentication required.

Request:

    {
      "text": "What a brilliant shot!"
    }

Rules:

- Maximum five messages per ten seconds.
- Moderate before persistence and broadcast.
- Abusive messages return HTTP 422.
- HTTP 429 on rate limit.

## 13. Ask the Match

POST /api/matches/:id/ask

Bearer authentication required. Default limit is 20 questions per UTC day.

Request:

    {
      "question": "Who is the top scorer?"
    }

Required response structure:

    {
      "answer": "<grounded answer>"
    }

If the answer cannot be determined from stored data:

    {
      "answer": "I cannot answer this question from the available match data."
    }

The response must never contain invented statistics.

## 14. Simulate

POST /api/matches/:id/simulate

Authentication required.

Admin role required.

Proposed authorization responses:

- HTTP 401: Missing or invalid token.
- HTTP 403: Authenticated non-admin user.

The endpoint must use the same safe delivery
generation service as the automatic simulator.

## 15. General Error Convention

Proposed error structure:

    {
      "error": {
        "code": "ERROR_CODE",
        "message": "Human-readable explanation"
      }
    }

Proposed status codes:

| Status | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Unauthenticated |
| 403 | Unauthorized |
| 404 | Resource not found |
| 409 | Conflict |
| 422 | Abusive chat content |
| 429 | Rate limit exceeded |
| 500 | Internal server error |
| 503 | Temporarily unavailable |

## 16. Contract Testing

Create automated contract tests for every mandatory
endpoint and the WebSocket connection.

Tests must verify:

- Exact endpoint paths.
- Required request fields.
- Required response fields.
- Bearer authentication.
- Admin authorization.
- Increasing integer sequences.
- Reconnect replay ordering.
- Prediction locking.
- Duplicate prediction rejection.
- Chat moderation HTTP 422.

## 17. PitchPulse conventions and extensions

- Generated match snapshots include `simulated: true`, `matchCycle`,
  `inningsId`, `lastSequence` and score including run rate. Read these
  together. Render “Simulated” even when status is LIVE. Connect with
  since equal to that snapshot's lastSequence. Section 6 is abbreviated.
- REST and socket balls share delivery identity (matchId, seq). The
  proposed over is one-based. After nine complete overs the next legal
  delivery is over 10, ball 1, displayed as 9.1. Illegal deliveries can
  repeat a ball number. Runs include extras. Include post-ball score,
  legality and innings identity for replay. Only ball events advance since.
- Replay all committed seq > since through the captured watermark in
  ascending order. Batch reads internally without truncating results.
  Resume from the last contiguous applied sequence after a disconnect.
- Predictions keep {innings, over, bucket}. Resolve the next eligible
  one-based over under lock. An optional matchCycle can identify stale
  requests (409). Without it identical old and current requests
  cannot be distinguished. The first wide or no-ball also closes entry.
  Score all extras. An unfinished final over is VOID
  with no points. Keep history and default the leaderboard to this cycle.
- Commentary updates carry ballSeq and text. Proposed source values
  are AI and FALLBACK. Generation status is PENDING, PROCESSING,
  GENERATED or FAILED. Refresh recent entries after reconnect for late
  updates. A fallback does not satisfy the AI requirement.
- Apply the chat limit per authenticated user in a rolling window.
  Moderation or Redis failure returns 503 without saving or sending.
- Admin simulation respects the same due time as automatic generation.
  Early request response is 409 without advancing the sequence.

## 18. Implemented Phase 2 REST behavior

GET /api/matches returns a public repeatable-read matches snapshot.
Both simulated and isSimulated are true. Includes team names, striker,
nonStriker, bowler, freeHit, targetRuns, result, nested score, innings
identity, startSequence and lastSequence. A terminal delivery retains
the previous final score when the snapshot already shows a new innings.

GET /api/matches/demo/balls?since=0 streams all history in ascending
order in one balls array. With since=120 and watermark 120 or less,
the response is {"balls":[]}. Reads use batches of 256 through a fixed
watermark. Missing or invalid nonnegative integer cursor returns 400.
Unknown match returns 404. Each delivery includes bat runs, extras,
legality, player IDs, score, cycle, innings and simulated flag.

POST /api/matches/demo/simulate requires an ADMIN bearer token and no
body. Responses are 200 with {"ball":{...}} when due, 401 for missing
or invalid credentials, 403 for FAN, 404 for unknown match and 409
when early. There is no scheduling override.


## 19. Phase 3 socket extensions

Public /ws?matchId=demo&since=120 accepts exactly one matchId and one
nonnegative integer since. Bad parameters return HTTP 400 before upgrade,
unknown match 404, disallowed browser origin 403 and full server 503.
No authorization or subprotocol is required. The stream is read-only.
Only committed seq > since are sent, oldest first. Use the last contiguous
applied seq on reconnect. Repeated offers never advance the cursor twice.

Ball frames use type "ball" and the shared ball fields including score.
New deliveries add createdAt, commentaryStatus, totalRuns, batsman, bowler
and match (the post-transition active scoreboard). Legacy deliveries may
omit extensions. Clients negotiating pitchpulse.v1 also receive a ready
frame with the current cursor after synchronization. It is not a ball.

## Implemented match extensions

Paths below follow /api/matches/:id. Non-ball updates use the pitchpulse.v1
socket subprotocol. Only ball events advance the reconnect cursor.

- POST /predictions returns 201 with prediction. GET /predictions/me
  requires authentication and returns the fan's latest five predictions.
  GET /leaderboard includes the eligible window and current cycle standings
  with integer accuracy percentages. Refresh both after reconnect.
- GET /commentary returns up to 100 generated lines by descending seq.
  Merge commentary updates by ballSeq. POST /ask preserves {answer}.
  X-Answer-Source distinguishes stored answers from AI selection.
- POST /chat accepts 1–300 trimmed printable characters and returns 201
  with message. GET /chat?limit=50 accepts 1–100, oldest first within
  the latest approved messages. Merge history, POST and chat events by
  message.id. Each message contains id, name, text and ISO createdAt.

## AI controls and summaries

- GET /api/matches/demo/access returns authenticated mode, available,
  until (Unix milliseconds, zero when inactive) and remaining unreserved
  milliseconds. Admin responses include aggregate usage. POST the same
  path with {"action":"start"} or {"action":"stop"}. Duplicate start
  reuses an active grant. Exhaustion or unavailable activation returns 429.
- POST /api/matches/demo/mode requires ADMIN and a mode of on_demand,
  always_on or disabled in the JSON body. Redis retains the override.
  Authentication gates activation, not public generated lines.
- GET /api/matches/:id/summaries returns the latest ten completed
  summaries under summaries. Optional inningsId selects a historical
  innings. Each innings_summary update carries matchId, inningsId,
  innings, matchCycle, source (AI or STANDARD) and three highlights.
  Merge by inningsId. Only ball events move the replay cursor.
