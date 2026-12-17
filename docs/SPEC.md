# PROJECT: CampusCheck - Real-time QR event check-in system for a college campus

## GOAL
Faculty create events and get a secure QR code. Students scan it to check in. Faculty see a live headcount and dashboard, end the event (which invalidates the QR), and export attendance as CSV. The project must be production-style: scalable, tested, containerized, deployed.

## ROLES
- Faculty: creates and manages events, views live dashboard, ends event, exports CSV
- Student: signs up once with details, pre-registers for events (optional), checks in by scanning the QR

## TECH STACK
- Frontend: React (Vite) + Tailwind, html5-qrcode for scanning, qrcode.react for display
- Backend: Node.js + Express, Socket.IO (with Redis adapter), JWT auth
- Database: PostgreSQL (source of truth)
- Cache/real-time: Redis
- Infra: Docker, docker-compose, Nginx (load balancer, 2 backend instances)
- Testing/CI: Jest + Supertest, GitHub Actions, k6 load test
- Deployment: live link (Render/Railway/AWS), documented in README

## CORE FEATURES
1. Auth: signup/login with JWT, role-based access (faculty/student). Students sign up with name, roll number, branch, year, college email (restrict to the college email domain). Faculty accounts are created by seed/admin script.
2. Event management (faculty): create event (name, description, venue, date/time, capacity), edit, view own events. Event states: DRAFT -> LIVE -> ENDED.
3. Start event: faculty sets event LIVE. A QR is displayed on the faculty screen (for projector).
4. Rotating QR: QR encodes a signed short-lived token (eventId + timestamp window, valid ~20 seconds), refreshed automatically on the faculty screen. Server accepts the current and previous window only. Screenshots shared with absent students become useless. Tokens stored/validated with Redis TTL.
5. Student check-in: student (already logged in) scans QR, one tap confirms. Server validates token, event is LIVE, student not already checked in, capacity not exceeded. Walk-ins are allowed; pre-registered students are marked attended.
6. Pre-registration: students can register for an event in advance, so the dashboard can show "registered but not arrived".
7. Live dashboard (faculty, via WebSockets): live headcount, list of checked-in students with timestamps, list of registered-but-not-arrived students, check-in rate graph over time.
8. End event: faculty sets event ENDED. QR immediately invalid, further scans rejected, final counts persisted to PostgreSQL.
9. CSV export: after ending, faculty downloads CSV (name, roll no, branch, year, email, registered?, checked-in?, check-in time). Stream the CSV from the database.

## REDIS USAGE (must be implemented)
- Live headcount per event using a Set of student IDs (SADD returns 0 on duplicate, so duplicate scans are idempotent)
- Rotating QR token validation with TTL keys
- Rate limiting on the check-in and login endpoints
- Pub/sub (Socket.IO Redis adapter) so dashboard updates reach clients connected to any backend instance

## CONCURRENCY AND CORRECTNESS
- Unique constraint on (event_id, student_id) in PostgreSQL as the final guard against duplicate check-ins
- Capacity check must be race-safe under simultaneous scans (atomic Redis operation or DB transaction)
- Handle 500+ students scanning within one minute without errors

## DATABASE TABLES
users, events, registrations (event_id, student_id, registered_at), checkins (event_id, student_id, checked_in_at, unique on event_id+student_id). Add indexes on event_id and student_id.

## API (REST)
- POST /auth/signup, POST /auth/login
- POST /events, GET /events, GET /events/:id, PATCH /events/:id
- POST /events/:id/start, POST /events/:id/end
- GET /events/:id/qr-token (faculty, called every ~15s)
- POST /events/:id/register (student)
- POST /checkin (student, body: QR token)
- GET /events/:id/dashboard (initial snapshot)
- GET /events/:id/export.csv (faculty, after end)

WebSocket events: headcount:update, checkin:new, event:ended

## NON-FUNCTIONAL REQUIREMENTS
- Input validation (zod/joi), password hashing (bcrypt), Helmet, CORS config, env-based secrets
- Centralized error handling and structured logging
- Unit and integration tests for auth, check-in logic, token expiry, duplicate scans, ended-event rejection
- GitHub Actions CI: lint + tests on every push
- docker-compose: frontend, 2 backend instances, Postgres, Redis, Nginx
- k6 load test script simulating 500+ concurrent check-ins; report p95 latency and error rate in README

## DELIVERABLES
- Working code in a GitHub repo with a clean folder structure
- README with: problem statement, architecture diagram, tech choices and trade-offs, setup instructions, API docs, load test results, live demo link
- Seed script (1 faculty, 500 fake students) and a script that simulates students scanning, for demos
- Deployed live link

## BUILD ORDER
1. Auth + DB schema
2. Event CRUD and states
3. Rotating QR + check-in with Redis
4. WebSocket live dashboard
5. CSV export
6. Tests + CI
7. Docker + Nginx
8. Load test
9. Deployment + README