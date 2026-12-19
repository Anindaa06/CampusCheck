# CampusCheck

Real-time QR event check-in system for a college campus.

[![CI](https://github.com/Anindaa06/CampusCheck/actions/workflows/ci.yml/badge.svg)](https://github.com/Anindaa06/CampusCheck/actions/workflows/ci.yml)

**Live demo:** <https://your-live-link-here>
**Demo faculty login:** `faculty@<college-domain>` / `<demo-password>`

---

## Problem Statement

Taking attendance at campus events is slow and easy to cheat. Paper sheets take time, static QR codes get screenshotted and shared with absent friends, and organizers have no live view of who is actually in the room.

CampusCheck fixes this. Faculty start an event and show a **rotating, signed QR code** on the projector. Students scan it with their phones and check in with one tap. Faculty see a **live dashboard**, end the event (which instantly invalidates the QR), and export attendance as CSV.

## Features

- Role-based auth (faculty / student) with JWT; students sign up with a college email only
- Event management with a state machine: `DRAFT -> LIVE -> ENDED`
- Rotating QR: a signed token valid for about 20 seconds, refreshed automatically on the projector screen
- One-tap student check-in; walk-ins allowed, pre-registered students marked as attended
- Pre-registration, so faculty can see "registered but not arrived"
- Live dashboard over WebSockets: headcount, checked-in list, not-arrived list, check-in rate graph
- End event: QR invalid immediately, final counts persisted
- Streamed CSV export of attendance
- Race-safe capacity enforcement and idempotent duplicate scans
- Rate limiting on login and check-in

## Architecture

```mermaid
flowchart LR
    Faculty[Faculty browser<br/>Projector + Dashboard]
    Student[Student browser<br/>QR scanner]
    Nginx[Nginx<br/>load balancer]
    FE[Frontend<br/>React static]
    B1[Backend 1<br/>Express + Socket.IO]
    B2[Backend 2<br/>Express + Socket.IO]
    Redis[(Redis<br/>sets, TTL keys,<br/>rate limits, pub/sub)]
    PG[(PostgreSQL<br/>source of truth)]

    Faculty --> Nginx
    Student --> Nginx
    Nginx --> FE
    Nginx --> B1
    Nginx --> B2
    B1 --> Redis
    B2 --> Redis
    B1 --> PG
    B2 --> PG
    Redis -. Socket.IO adapter .- B1
    Redis -. Socket.IO adapter .- B2
```

### Check-in flow

1. Faculty screen calls `GET /events/:id/qr-token` every ~15 s. The server signs `eventId.window.signature` (HMAC-SHA256), where `window = floor(unixSeconds / 20)`, and stores a Redis key with a TTL.
2. Student scans the QR and calls `POST /checkin` with the token.
3. The server verifies the signature, accepts only the **current and previous** window, and confirms the Redis TTL key exists.
4. It confirms the event is `LIVE`.
5. A single **Lua script** runs atomically on the Redis set `event:{id}:checkedin`: duplicate -> return duplicate; set size >= capacity -> return full; otherwise `SADD` and return the new count.
6. The check-in is inserted into PostgreSQL (`ON CONFLICT DO NOTHING`). If the insert fails, the student is removed from the Redis set.
7. Socket.IO broadcasts `checkin:new` and `headcount:update` to the dashboard room, across all backend instances.

## Tech Stack

| Layer | Choice |
|---|---|
| Frontend | React (Vite), Tailwind, html5-qrcode, qrcode.react, socket.io-client |
| Backend | Node.js, Express, Socket.IO, JWT, zod, bcrypt, Helmet, pino |
| Database | PostgreSQL |
| Cache / real-time | Redis (ioredis, Socket.IO Redis adapter) |
| Infra | Docker, docker-compose, Nginx (2 backend instances) |
| Testing / CI | Jest, Supertest, GitHub Actions, k6 |

## Design Decisions and Trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| Redis Set for live headcount | `SADD` returns 0 on duplicates, so duplicate scans are idempotent and counting is O(1) | Redis is volatile; PostgreSQL remains the source of truth and the Set can be rebuilt from it |
| Lua script for capacity | Check-and-add runs atomically, so simultaneous scans cannot exceed capacity | Slightly more complex than a plain command; logic lives in Lua |
| Unique `(event_id, student_id)` in PostgreSQL | Final guard against duplicates even if Redis state is lost | Extra write path to handle conflicts |
| Rotating signed token (20 s window, current + previous accepted) | Screenshots become useless; previous window tolerates clock skew and slow scans | Faculty screen must keep refreshing; students need a working camera and network |
| Socket.IO Redis adapter | Dashboard updates reach clients connected to any backend instance | Adds Redis as a dependency for real-time features |
| WebSocket-only transport | No sticky sessions needed behind Nginx | No long-polling fallback on restrictive networks |
| Rate limits keyed by user id (check-in) and IP+email (login) | Fair under campus NAT and for load tests | Requires authenticated identity before limiting check-ins |
| Streamed CSV export | Constant memory for large events | Slightly more code than building the file in memory |

## Project Structure

```
campuscheck/
├── backend/            # Express API, Socket.IO, migrations, tests
├── frontend/           # React (Vite) app
├── loadtest/           # k6 scripts
├── nginx/              # Nginx config
├── scripts/            # seed, token generator, scan simulator, ws listener
├── docs/               # SPEC.md, DEPLOY.md
├── docker-compose.yml
├── docker-compose.dev.yml
└── .github/workflows/ci.yml
```

## Setup

### Prerequisites

- Node.js 20+
- Docker and Docker Compose
- k6 (optional, for load tests)

### Option A: Full stack with Docker

```bash
git clone https://github.com/<your-username>/campuscheck.git
cd campuscheck
cp .env.docker.example .env
docker compose up --build -d
docker compose ps
```

Open <http://localhost>. Migrations and the faculty seed run automatically through the `migrate` service.

### Option B: Local development

```bash
# 1. Start Postgres and Redis
docker compose -f docker-compose.dev.yml up -d

# 2. Backend
cd backend
cp .env.example .env
npm install
npm run migrate
npm run seed:faculty
npm run dev          # http://localhost:4000

# 3. Frontend (new terminal)
cd frontend
npm install
npm run dev          # http://localhost:5173
```

### Environment variables

| Variable | Description |
|---|---|
| `PORT` | Backend port (default 4000) |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` | Secret for signing auth tokens |
| `QR_SECRET` | Secret for signing QR tokens |
| `QR_WINDOW_SECONDS` | QR token window length (default 20) |
| `ALLOWED_EMAIL_DOMAIN` | Student signup email domain, e.g. `kiit.ac.in` |
| `FACULTY_EMAIL`, `FACULTY_PASSWORD` | Credentials created by `seed:faculty` |
| `CORS_ORIGIN` | Allowed frontend origin |
| `INSTANCE_ID` | Backend instance label, returned as `X-Served-By` |
| `VITE_API_URL` | API base URL used by the frontend |

## API Documentation

All endpoints except `/auth/*` and `/health` require `Authorization: Bearer <jwt>`.

| Method | Endpoint | Role | Description |
|---|---|---|---|
| POST | `/auth/signup` | public | Student signup (name, rollNo, branch, year, email, password) |
| POST | `/auth/login` | public | Login, returns user and JWT |
| GET | `/auth/me` | any | Current user |
| POST | `/events` | faculty | Create event (starts as `DRAFT`) |
| GET | `/events` | any | Faculty: own events. Student: non-draft events |
| GET | `/events/:id` | any | Event details |
| PATCH | `/events/:id` | faculty (owner) | Edit event (not allowed once `ENDED`) |
| POST | `/events/:id/start` | faculty (owner) | `DRAFT -> LIVE` |
| POST | `/events/:id/end` | faculty (owner) | `LIVE -> ENDED`, invalidates QR |
| GET | `/events/:id/qr-token` | faculty (owner) | Current rotating QR token (call every ~15 s) |
| POST | `/events/:id/register` | student | Pre-register for an event |
| POST | `/checkin` | student | Check in with a scanned QR token |
| GET | `/events/:id/dashboard` | faculty (owner) | Initial dashboard snapshot |
| GET | `/events/:id/export.csv` | faculty (owner) | CSV attendance export (after `ENDED`) |
| GET | `/health` | public | Health check |

### Examples

**Signup**
```bash
curl -X POST http://localhost:4000/auth/signup -H 'Content-Type: application/json' \
  -d '{"name":"Test One","rollNo":"2205001","branch":"CSE","year":3,"email":"s1@kiit.ac.in","password":"Passw0rd!"}'
```

**Check-in**
```bash
curl -X POST http://localhost:4000/checkin \
  -H "Authorization: Bearer $STUDENT_JWT" -H 'Content-Type: application/json' \
  -d '{"token":"<scanned-qr-token>"}'
```

| Result | HTTP | Body |
|---|---|---|
| Checked in | 200 | `{"status":"checked_in","headcount":42}` |
| Duplicate scan | 200 | `{"status":"already_checked_in"}` |
| Invalid or expired token | 400 / 410 | error message |
| Event not live | 409 | error message |
| Capacity full | 409 | error message |
| Rate limited | 429 | error message |

### WebSocket events

Connect with `auth: { token: <jwt> }`, then emit `dashboard:join` with the event id (faculty owner only).

| Event | Payload |
|---|---|
| `headcount:update` | `{ eventId, headcount }` |
| `checkin:new` | `{ student: { name, rollNo, branch, year }, checkedInAt }` |
| `event:ended` | `{ eventId, finalCount }` |

### CSV columns

`name, roll_no, branch, year, email, registered, checked_in, check_in_time`

## Database Schema

- `users` (id, name, email, password_hash, role, roll_no, branch, year, created_at)
- `events` (id, faculty_id, name, description, venue, starts_at, capacity, status, created_at, ended_at, final_count)
- `registrations` (event_id, student_id, registered_at), primary key `(event_id, student_id)`
- `checkins` (event_id, student_id, checked_in_at), **unique** `(event_id, student_id)`

Indexes exist on `event_id` and `student_id` for `registrations` and `checkins`.

## Testing

```bash
cd backend
npm ci
npm run db:create-test          # create campuscheck_test if needed, then migrate it
npm run test:unit
npm run test:integration        # reads DATABASE_URL_TEST + REDIS_URL_TEST from root .env
npm run test:coverage
```

Copy `.env.example` to `.env` at the repository root and set the local database password before these commands. It defines a separate `campuscheck_test` URL and Redis database 1. The integration setup loads these values with dotenv unless the environment already provides them (as in CI), refuses database names that do not end in `_test`, and truncates the test database and Redis database between tests. Unit tests cover auth and event validators, the QR token service with an injected clock, and mocked route behavior. Integration tests cover auth, event transitions, valid and duplicate check-ins, token expiry, previous-window acceptance, two-windows-old rejection, ended-event rejection, capacity enforcement, and 50 simultaneous check-ins at capacity 10 (exactly 10 successes and 10 database rows).

`npm run test:coverage` runs both suites and enforces 70% coverage thresholds for branches, functions, lines, and statements. Integration tests fail with a clear setup error if their dedicated test service URLs are missing; no tests are silently skipped.

GitHub Actions runs lint and tests for backend and frontend on every push and pull request, using Postgres and Redis service containers.

## Load Testing

Demo and load scripts:

```bash
npm run seed                      # 1 faculty + 500 students
node scripts/gen-tokens.js        # writes loadtest/tokens.json
node scripts/simulate-scans.js http://localhost <eventId> <facultyJwt> 100 20
EVENT_ID=<id> FACULTY_JWT=<jwt> BASE_URL=http://localhost/api k6 run loadtest/checkin.js
```

### Results

> Fill these in from your own k6 run.

| Metric | Result |
|---|---|
| Concurrent check-ins | 500+ within 60 s |
| p95 check-in latency | `___ ms` |
| Error rate | `___ %` |
| Duplicate check-ins in DB | 0 |
| Test environment | `<machine / 2 backend instances / Docker>` |

## Security

- Passwords hashed with bcrypt; JWT secrets and QR secrets come from environment variables
- Helmet, configured CORS, zod input validation on every endpoint
- Student signup restricted to the college email domain; faculty accounts created only by script
- Short-lived signed QR tokens, validated against Redis TTL keys
- Redis-backed rate limiting on login and check-in
- CSV export guards against formula injection
- Centralized error handling and structured logging (pino)

## Deployment

Deployed on `<Render / Railway / AWS>`. Step-by-step instructions are in [docs/DEPLOY.md](docs/DEPLOY.md). On managed platforms the platform load balancer replaces Nginx.

## Roadmap

- Email or SMS reminders for pre-registered students
- Geofencing as an extra check-in signal
- Recurring events and per-semester attendance reports
- Admin UI for faculty management

## License

MIT
