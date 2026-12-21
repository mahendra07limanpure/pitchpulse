# Krikbuzz Live

> Every Ball. Every Fan. Every Second.

An AI-powered, real-time cricket match centre built
to deliver reliable live scores, intelligent cricket
commentary and interactive fan experiences.

## Project Status

Currently under development.

This project is being built for a full-stack
development hackathon.

## Vision

Krikbuzz Live aims to combine the excitement of
live cricket with modern real-time infrastructure
and grounded artificial intelligence.

The application is designed around reliability,
low-latency updates, accurate match statistics
and fan engagement.

## Planned Features

### Live Cricket

- [ ] Real-time scoreboard
- [ ] Ball-by-ball commentary
- [ ] Always-live cricket simulator
- [ ] Accurate cricket statistics
- [ ] Automatic reconnect
- [ ] Missed-ball recovery

### Fan Engagement

- [ ] Over predictions
- [ ] Real-time leaderboard
- [ ] Fan chat
- [ ] AI-powered chat moderation

### Artificial Intelligence

- [ ] AI commentary
- [ ] Grounded match Q&A
- [ ] AI innings summaries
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
| Background jobs | BullMQ |
| Artificial Intelligence | Gemini or Groq |
| Testing | Vitest, Supertest, Playwright, k6 |
| Infrastructure | Docker |
| CI/CD | GitHub Actions |

## Proposed Architecture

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
    Storage  Pub/Sub   LLM

## Repository Structure

    krikbuzz-live/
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

The repository structure will be implemented
during the foundation phase.

## Getting Started

Setup instructions will be added after the
development environment is implemented and verified.

### Planned Prerequisites

- Node.js
- npm
- Docker
- PostgreSQL
- Redis
- LLM provider API key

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
- [Architecture](docs/ARCHITECTURE.md)
- [API Contract](docs/API_CONTRACT.md)
- [Development Roadmap](docs/ROADMAP.md)

## Performance

Performance results will be published after
running the automated load tests.

Target:

- 50 simultaneous WebSocket clients.
- Every ball delivered within one second.
- No missing ball events.
- No duplicate ball events.
- No out-of-order ball events.

These are engineering targets, not measured results.

## Demo

Deployment URL: Coming soon.

## License

License to be selected after reviewing the
hackathon submission requirements.