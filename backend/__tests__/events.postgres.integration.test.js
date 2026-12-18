import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { FakeRedis } from './support/fake-redis.js';

const testDatabaseUrl = process.env.DATABASE_URL_TEST;

if (!testDatabaseUrl) {
  describe.skip('PostgreSQL event transition integration', () => {
    it('requires DATABASE_URL_TEST pointing to a migrated test database', () => {});
  });
} else {
  const testDatabaseName = new URL(testDatabaseUrl).pathname.replace(/^\//, '').toLowerCase();
  if (!testDatabaseName.includes('test')) {
    throw new Error('DATABASE_URL_TEST must point to a database whose name contains "test"');
  }

  process.env.DATABASE_URL = testDatabaseUrl;
  const { env } = await import('../config/env.js');
  const { pool } = await import('../db/pool.js');
  const { createApp } = await import('../app.js');

  describe('PostgreSQL event transition integration', () => {
    const facultyId = randomUUID();
    const facultyEmail = `event-transition-${facultyId}@integration.test`;
    const facultyToken = jwt.sign({ role: 'faculty' }, env.JWT_SECRET, {
      subject: facultyId,
      expiresIn: '1h',
    });
    const app = createApp({ redisClient: new FakeRedis() });
    let eventId;

    beforeAll(async () => {
      const { rows } = await pool.query('SELECT current_database() AS database_name');
      if (!rows[0].database_name.toLowerCase().includes('test')) {
        throw new Error('Refusing to run event transition integration tests outside a test database');
      }

      await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role)
         VALUES ($1, 'Integration Faculty', $2, 'integration-test-hash', 'faculty')`,
        [facultyId, facultyEmail],
      );
    });

    beforeEach(async () => {
      const { rows } = await pool.query(
        `INSERT INTO events (faculty_id, name, description, venue, starts_at, capacity)
         VALUES ($1, 'Transition Test', 'integration', 'Test Hall', now() + interval '1 day', 10)
         RETURNING id`,
        [facultyId],
      );
      eventId = rows[0].id;
    });

    afterEach(async () => {
      if (eventId) await pool.query('DELETE FROM events WHERE id = $1', [eventId]);
      eventId = null;
    });

    afterAll(async () => {
      await pool.query('DELETE FROM users WHERE id = $1', [facultyId]);
      await pool.end();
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
  });
}
