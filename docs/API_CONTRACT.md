# Krikbuzz Live - API Contract

## 1. Contract Rules

The mandatory endpoint paths, request fields and
required response fields must remain unchanged.

Additional response fields are permitted only when
they do not break compatibility.

Where the official problem statement does not define
a response schema or status code, this document
provides proposed implementation conventions.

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

Proposed success status: 201.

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

Proposed success status: 200.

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
          "over": 9,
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

Proposed error status: 409 for duplicates or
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
- Proposed rate-limit response: HTTP 429.

## 13. Ask the Match

POST /api/matches/:id/ask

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