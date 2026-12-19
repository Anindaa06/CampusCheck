import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { redis } from '../db/redis.js';
import { createApp } from '../app.js';
import { createRealtimeService } from '../services/realtime-service.js';
import { createQrTokenService } from '../src/services/qrToken.js';
import { registerIntegrationHooks } from './support/integration-hooks.js';

registerIntegrationHooks({ pool, redis });

describe('PostgreSQL and Redis check-in integration', () => {
  const clockState = { now: Date.UTC(2027, 0, 1, 0, 0, 0) };
  let facultyId;
  let facultyToken;
  let eventId;
  let studentIds;
  let app;
  let qrTokens;

  beforeEach(async () => {
    clockState.now = Date.UTC(2027, 0, 1, 0, 0, 0);
    facultyId = randomUUID();
    studentIds = Array.from({ length: 50 }, () => randomUUID());
    facultyToken = jwt.sign({ role: 'faculty' }, env.JWT_SECRET, {
      subject: facultyId,
      expiresIn: '1h',
    });

    const accounts = [
      {
        id: facultyId,
        name: 'Integration Faculty',
        email: `faculty-${facultyId}@integration.test`,
        role: 'faculty',
        rollNo: null,
        branch: null,
        year: null,
      },
      ...studentIds.map((id, index) => ({
        id,
        name: `Integration Student ${index + 1}`,
        email: `student-${id}@integration.test`,
        role: 'student',
        rollNo: `integration-${id}`,
        branch: 'CSE',
        year: 3,
      })),
    ];
    const values = [];
    const placeholders = accounts.map((account, index) => {
      const offset = index * 8;
      values.push(
        account.id,
        account.name,
        account.email,
        'integration-test-hash',
        account.role,
        account.rollNo,
        account.branch,
        account.year,
      );
      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8})`;
    });
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role, roll_no, branch, year)
       VALUES ${placeholders.join(', ')}`,
      values,
    );

    const eventResult = await pool.query(
      `INSERT INTO events (faculty_id, name, description, venue, starts_at, capacity, status)
       VALUES ($1, 'Check-in Integration Event', 'integration', 'Test Hall', now() + interval '1 hour', 10, 'LIVE')
       RETURNING id`,
      [facultyId],
    );
    eventId = eventResult.rows[0].id;
    qrTokens = createQrTokenService({
      secret: env.QR_SECRET,
      windowSeconds: 20,
      clock: () => clockState.now,
    });
    app = createApp({ redisClient: redis, qrTokens, realtime: createRealtimeService() });
  });

  function tokenForStudent(index) {
    return jwt.sign({ role: 'student' }, env.JWT_SECRET, {
      subject: studentIds[index],
      expiresIn: '1h',
    });
  }

  async function getQrToken() {
    const response = await request(app)
      .get(`/events/${eventId}/qr-token`)
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(response.status).toBe(200);
    return response.body.token;
  }

  function scan(token, studentIndex = 0) {
    return request(app)
      .post('/checkin')
      .set('Authorization', `Bearer ${tokenForStudent(studentIndex)}`)
      .send({ token });
  }

  async function checkinCount() {
    const result = await pool.query('SELECT count(*)::integer AS count FROM checkins WHERE event_id = $1', [eventId]);
    return result.rows[0].count;
  }

  it('persists check-ins in PostgreSQL and makes duplicate scans idempotent', async () => {
    const token = await getQrToken();
    const first = await scan(token);
    const duplicate = await scan(token);

    expect(first.status).toBe(200);
    expect(first.body.status).toBe('checked_in');
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.status).toBe('already_checked_in');
    expect(await checkinCount()).toBe(1);
    expect(await redis.scard(`event:${eventId}:checkedin`)).toBe(1);
  });

  it('accepts a QR token from the previous window', async () => {
    const token = await getQrToken();
    clockState.now += 20_000;

    const response = await scan(token);

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('checked_in');
    expect(await checkinCount()).toBe(1);
  });

  it('rejects a token two windows old using the injected QR clock', async () => {
    const token = await getQrToken();
    clockState.now += 40_000;

    const response = await scan(token);

    expect(response.status).toBe(410);
    expect(await checkinCount()).toBe(0);
  });

  it('rejects a token after its Redis validation key is removed', async () => {
    const token = await getQrToken();
    const { window } = qrTokens.verify(token);
    await redis.del(`qr:${eventId}:${window}`);

    const response = await scan(token);

    expect(response.status).toBe(410);
    expect(await checkinCount()).toBe(0);
  });

  it('registers students idempotently and rejects registration for missing or ended events', async () => {
    const first = await request(app)
      .post(`/events/${eventId}/register`)
      .set('Authorization', `Bearer ${tokenForStudent(0)}`);
    const duplicate = await request(app)
      .post(`/events/${eventId}/register`)
      .set('Authorization', `Bearer ${tokenForStudent(0)}`);
    const registered = await pool.query('SELECT count(*)::integer AS count FROM registrations WHERE event_id = $1', [eventId]);

    expect(first.status).toBe(200);
    expect(duplicate.status).toBe(200);
    expect(registered.rows[0].count).toBe(1);

    const missing = await request(app)
      .post(`/events/${randomUUID()}/register`)
      .set('Authorization', `Bearer ${tokenForStudent(1)}`);
    await pool.query("UPDATE events SET status = 'ENDED' WHERE id = $1", [eventId]);
    const ended = await request(app)
      .post(`/events/${eventId}/register`)
      .set('Authorization', `Bearer ${tokenForStudent(1)}`);

    expect(missing.status).toBe(404);
    expect(ended.status).toBe(409);
  });

  it('rejects check-ins after the event is ended in PostgreSQL and Redis', async () => {
    const token = await getQrToken();
    const ended = await request(app)
      .post(`/events/${eventId}/end`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const response = await scan(token);

    expect(ended.status).toBe(200);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/not live/i);
    const event = await pool.query('SELECT status FROM events WHERE id = $1', [eventId]);
    expect(event.rows[0].status).toBe('ENDED');
  });

  it('enforces capacity under 50 simultaneous scans and persists exactly 10 check-ins', async () => {
    const token = await getQrToken();
    const responses = await Promise.all(studentIds.map((_id, index) => scan(token, index)));
    const admitted = responses.filter((response) => response.body.status === 'checked_in');
    const full = responses.filter((response) => response.status === 409);

    expect(admitted).toHaveLength(10);
    expect(full).toHaveLength(40);
    expect(await checkinCount()).toBe(10);
    expect(await redis.scard(`event:${eventId}:checkedin`)).toBe(10);
  });
});
