# Krikbuzz Live

## Problem Statement

Full Stack Developer - Build

Krikbuzz Live: A live cricket match centre with AI.

## Overview

India watches cricket on its phone.

When a match is on, millions of fans open the same
screen at the same second: the score must update
in under a second for everyone, a fan who loses
network must catch up without missing a ball, and
the app should feel alive with commentary,
predictions and chat.

Build Krikbuzz Live: a real-time match centre that
any fan would keep open through a match.

## Architecture Expected

- Mobile-first web client with a live scoreboard,
  ball-by-ball feed, predictions, leaderboard,
  fan chat and "Ask the match".

- API for authentication, matches, predictions,
  chat and ask functionality.

- A WebSocket hub that fans out every ball to
  every connected fan.

- A ball simulator that drives an always-live
  demo match with ID "demo".

- At least one ball every three seconds,
  looping forever.

- Persistent storage for users, balls,
  predictions and chat.

- An LLM for commentary, Q&A and moderation.

## Suggested Technology Stack

Any technology stack is allowed.

Suggested technologies:

- Next.js or React.
- Node.js with Express or NestJS.
- Python with FastAPI.
- Java with Spring Boot.
- PostgreSQL or MongoDB.
- ws, Socket.IO or native WebSockets.
- Redis for pub/sub when scaling out.

## Required Contract

### Health

GET /api/health

Response:

    {"status":"ok"}

### Authentication

POST /api/auth/signup

Request:

    {email,password,name}

POST /api/auth/login

Request:

    {email,password}

Response for both:

    {"token":"...","user":{...}}

Bearer token authentication.

### Matches

GET /api/matches

GET /api/matches/:id/balls?since=<seq>

Response:

    {"balls":[...]}

Return every ball after the specified sequence.

### WebSocket

/ws?matchId=<id>&since=<seq>

Every ball is a JSON message containing:

- type: "ball"
- An increasing integer seq.

### Predictions

POST /api/matches/:id/predictions

Request:

    {innings,over,bucket}

Allowed buckets:

- 0-5
- 6-10
- 11+

### Leaderboard

GET /api/matches/:id/leaderboard

### Chat

POST /api/matches/:id/chat

Request:

    {text}

### Ask the Match

POST /api/matches/:id/ask

Request:

    {question}

Response:

    {"answer":"..."}

### Simulation

POST /api/matches/:id/simulate

Admin only.

## Mandatory Requirements

### M1 - Auth and Roles

- Sign up and log in.
- Fan and admin roles enforced on the server.

### M2 - Live Feed

- Every delivery stored with a sequence number.
- Scoreboard with runs, wickets, overs and run rate.
- Overs must count legal balls only.
- Scoreboard must be correct to the ball.

### M3 - Realtime

- WebSocket fan-out to every fan of a match
  within one second.
- A reconnecting client sends its last seq.
- Every missed ball is delivered in order
  before live ones.

### M4 - Predictions

- Before each over, fans predict the runs bucket
  for the next over.
- Predictions are locked when the over starts.
- One prediction per fan per over.
- Predictions are scored after the over.
- Correct bucket: 10 points.
- Adjacent bucket: 3 points.
- Live leaderboard.

### M5 - Fan Chat

- Real-time chat per match.
- Rate limit: five messages per ten seconds.
- AI moderation that blocks abuse.
- Abusive messages return HTTP 422.

### M6 - AI

#### AI Commentary

- One line of AI commentary for every ball.
- Generated from the ball data only.
- Never blocks the live feed.

#### Ask the Match

- Answers questions such as "Who is the top scorer?"
- Answers must come from stored match data.
- Never invent a number.
- Refuse questions the data cannot answer.

### M7 - Product Quality

- Responsive mobile UI.
- Loading states.
- Empty states.
- Error states.
- Keyboard accessibility.
- Screen-reader basics.

## Good to Have

### G1 - Horizontal Scaling

Scale the WebSocket hub across two instances
using Redis pub/sub.

### G2 - AI Innings Summary

Generate an AI innings summary containing
three highlights when an innings ends.

## Bonus Features

- Push notifications for wickets.
- A PWA that works offline for the scorecard.
- Voice-based "Ask the match".

## Evaluation Checklist

| Area | Evaluation | Points |
|---|---|---:|
| Auth and roles | Secure auth and server roles | 10 |
| Live feed and data model | Sequenced balls, replay, correct scorecard | 12 |
| Realtime | 50 clients, delivery within 1 second, reconnect replay | 20 |
| Predictions and leaderboard | Locking, scoring, no duplicate predictions | 15 |
| Fan chat | Realtime, rate limiting, AI moderation | 10 |
| AI features | Grounded commentary, answers and guardrails | 18 |
| Engineering | Contract tests, unit tests, docs, commits and UX | 15 |
| Bonus | Working bonus features | +30 |

Mandatory total: 100 points.

Maximum possible score including bonus: 130 points.

## Technical Walkthrough Questions

The judges will ask:

1. How does a reconnecting fan get missed balls?

2. How do you stop AI from inventing statistics?

3. What breaks first at 100,000 fans?

## Success Criteria

The deployed application must satisfy the
mandatory API contract, demonstrate reliable
real-time functionality and provide a working
always-live demo match.