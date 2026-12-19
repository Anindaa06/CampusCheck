import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { redis } from '../db/redis.js';
import { createApp } from '../app.js';
import { registerIntegrationHooks } from './support/integration-hooks.js';

const testDatabaseUrl = process.env.DATABASE_URL_TEST;
if (!testDatabaseUrl) throw new Error('DATABASE_URL_TEST is required for integration tests.');
registerIntegrationHooks({ pool, redis });

describe('PostgreSQL event transition integration', () => {
  const facultyId = randomUUID();
  const facultyEmail = `event-transition-${facultyId}@integration.test`;
  const studentId = randomUUID();
  const studentEmail = `event-list-${studentId}@integration.test`;
  const registeredStudentId = randomUUID();
  const registeredStudentEmail = `registered-${registeredStudentId}@integration.test`;
  const facultyToken = jwt.sign({ role: 'faculty' }, env.JWT_SECRET, {
    subject: facultyId,
    expiresIn: '1h',
  });
  const studentToken = jwt.sign({ role: 'student' }, env.JWT_SECRET, {
    subject: studentId,
    expiresIn: '1h',
  });
  const app = createApp({ redisClient: redis });
  let eventId;

  beforeEach(async () => {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, 'Integration Faculty', $2, 'integration-test-hash', 'faculty'),
              ($3, 'Integration Student', $4, 'integration-test-hash', 'student'),
              ($5, 'Registered Student', $6, 'integration-test-hash', 'student')`,
      [facultyId, facultyEmail, studentId, studentEmail, registeredStudentId, registeredStudentEmail],
    );

    const { rows } = await pool.query(
      `INSERT INTO events (faculty_id, name, description, venue, starts_at, capacity)
       VALUES ($1, 'Transition Test', 'integration', 'Test Hall', now() + interval '1 day', 10)
       RETURNING id`,
      [facultyId],
    );
    eventId = rows[0].id;
  });

    const postTransition = (action) => request(app)
      .post(`/events/${eventId}/${action}`)
      .set('Authorization', `Bearer ${facultyToken}`);

    it('transitions DRAFT to LIVE in PostgreSQL', async () => {
      const response = await postTransition('start');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('LIVE');
      const { rows } = await pool.query('SELECT status FROM events WHERE id = $1', [eventId]);
      expect(rows[0].status).toBe('LIVE');
    });

    it('transitions LIVE to ENDED and sets ended_at in PostgreSQL', async () => {
      expect((await postTransition('start')).status).toBe(200);
      const response = await postTransition('end');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ENDED');
      expect(response.body.ended_at).toBeTruthy();
      const { rows } = await pool.query(
        'SELECT status, ended_at FROM events WHERE id = $1',
        [eventId],
      );
      expect(rows[0].status).toBe('ENDED');
      expect(rows[0].ended_at).toBeInstanceOf(Date);
    });

    it('returns 409 for DRAFT to ENDED', async () => {
      const response = await postTransition('end');

      expect(response.status).toBe(409);
      expect(response.body.error).toMatch(/must be LIVE/i);
    });

    it('returns 409 when starting an already LIVE event', async () => {
      expect((await postTransition('start')).status).toBe(200);
      const response = await postTransition('start');

      expect(response.status).toBe(409);
      expect(response.body.error).toMatch(/must be DRAFT/i);
    });

    it('lists past LIVE and upcoming events for students, excluding DRAFT and ENDED', async () => {
      await pool.query(
        `UPDATE events SET status = 'LIVE', starts_at = now() - interval '1 day'
         WHERE id = $1`,
        [eventId],
      );
      const { rows } = await pool.query(
        `INSERT INTO events (faculty_id, name, description, venue, starts_at, capacity, status)
         VALUES
           ($1, 'Draft Hidden', 'integration', 'Test Hall', now() + interval '2 days', 10, 'DRAFT'),
           ($1, 'Ended Hidden', 'integration', 'Test Hall', now() - interval '2 hours', 10, 'ENDED'),
           ($1, 'Upcoming Live', 'integration', 'Test Hall', now() + interval '1 day', 10, 'LIVE')
         RETURNING id, name`,
        [facultyId],
      );
      const additionalEventIds = rows.map((row) => row.id);

      const response = await request(app)
        .get('/events')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(response.status).toBe(200);
      const fixtureEvents = response.body.filter((event) => (
        event.id === eventId || additionalEventIds.includes(event.id)
      ));
      expect(fixtureEvents.map((event) => event.name)).toEqual(['Transition Test', 'Upcoming Live']);
      expect(fixtureEvents.map((event) => event.status)).toEqual(['LIVE', 'LIVE']);
    });

  it('creates, lists, reads, and updates real PostgreSQL events', async () => {
    const created = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        name: 'Repository CRUD', description: 'db integration', venue: 'Hall 2',
        starts_at: '2027-01-10T10:00:00Z', capacity: 12,
      });
    expect(created.status).toBe(201);

    const facultyList = await request(app)
      .get('/events')
      .set('Authorization', `Bearer ${facultyToken}`);
    const details = await request(app)
      .get(`/events/${created.body.id}`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const updated = await request(app)
      .patch(`/events/${created.body.id}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ venue: 'Hall 3' });

    expect(facultyList.body.map((event) => event.id)).toContain(created.body.id);
    expect(details.body.name).toBe('Repository CRUD');
    expect(updated.body.venue).toBe('Hall 3');
  });

  it('builds dashboard lists and check-in rate from PostgreSQL', async () => {
    await pool.query('INSERT INTO checkins (event_id, student_id) VALUES ($1, $2)', [eventId, studentId]);
    await pool.query('INSERT INTO registrations (event_id, student_id) VALUES ($1, $2)', [eventId, registeredStudentId]);
    await redis.sadd(`event:${eventId}:checkedin`, studentId);

    const response = await request(app)
      .get(`/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${facultyToken}`);

    expect(response.status).toBe(200);
    expect(response.body.headcount).toBe(1);
    expect(response.body.checkedIn).toHaveLength(1);
    expect(response.body.registeredNotArrived).toHaveLength(1);
    expect(response.body.checkinRate).toHaveLength(1);
  });

  it('streams CSV rows from PostgreSQL after the event ends', async () => {
    await pool.query('INSERT INTO registrations (event_id, student_id) VALUES ($1, $2)', [eventId, studentId]);
    await pool.query('INSERT INTO checkins (event_id, student_id) VALUES ($1, $2)', [eventId, registeredStudentId]);
    await postTransition('start');
    await postTransition('end');

    const response = await request(app)
      .get(`/events/${eventId}/export.csv`)
      .set('Authorization', `Bearer ${facultyToken}`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/csv/);
    expect(response.text).toContain('name,roll_no,branch,year,email,registered,checked_in,check_in_time');
    expect(response.text).toContain('Integration Student');
    expect(response.text).toContain('Registered Student');
  });
});
