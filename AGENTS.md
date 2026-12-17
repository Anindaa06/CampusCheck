# CampusCheck

CampusCheck is a real-time QR event check-in system for college campuses. Faculty manage events and students check in with short-lived QR codes.

## Folder structure

```text
backend/    Express API and backend tests
frontend/   Frontend application (not built yet)
loadtest/   k6 load tests
nginx/      Nginx configuration
scripts/    Development and demo scripts
docs/       Project specification and documentation
```

## Working rules and conventions

- Read `docs/SPEC.md` before every task.
- Use Node.js 20 and ECMAScript modules (ESM).
- Use zod for input and environment validation.
- Use pino for structured logging.
- Handle application errors through a centralized error handler.
- Never put secrets in code.
- Every feature ships with tests.
