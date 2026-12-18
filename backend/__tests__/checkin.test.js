import jwt from 'jsonwebtoken';
import request from 'supertest';
import { jest } from '@jest/globals';
import { env } from '../config/env.js';
import { createApp } from '../app.js';
import { createQrTokenService } from '../src/services/qrToken.js';
import { FakeRedis } from './support/fake-redis.js';

const eventId = '20000000-0000-4000-8000-000000000001';
const facultyId = '20000000-0000-4000-8000-000000000002';
const startsAt = new Date(Date.now() + (60 * 60 * 1000)).toISOString();

function tokenFor(id, role) {
  return jwt.sign({ role }, env.JWT_SECRET, { subject: id, expiresIn: '1h' });
}

const facultyToken = tokenFor(facultyId, 'faculty');

function studentToken(index) {
  const suffix = String(index).padStart(12, '0');
  return tokenFor(`20000000-0000-4000-8000-${suffix}`, 'student');
}

describe('QR check-in and registration', () => {
  let app;
  let event;
  let repository;
  let checkins;
  let redis;
  let qrTokens;
  let realtime;
  let clockState;

  beforeEach(() => {
    clockState = { now: Date.UTC(2027, 0, 1, 0, 0, 0) };
    const clock = () => clockState.now;
    redis = new FakeRedis({ clock });
    qrTokens = createQrTokenService({
      secret: env.QR_SECRET,
      windowSeconds: 20,
      clock,
    });
    event = {
      id: eventId,
      faculty_id: facultyId,
      name: 'Test Event',
      description: 'x',
      venue: 'Hall 1',
      starts_at: startsAt,
      capacity: 10,
      status: 'LIVE',
      created_at: new Date().toISOString(),
      ended_at: null,
      final_count: 0,
    };
    repository = {
      async findById(id) {
        return id === eventId ? event : null;
      },
      async transitionStatus(id, ownerId, fromStatus, toStatus) {
        if (id !== eventId || ownerId !== facultyId || event.status !== fromStatus) return null;
        event.status = toStatus;
        if (toStatus === 'ENDED') {
          event.ended_at = new Date(clock()).toISOString();
          event.final_count = checkins.rows.size;
        }
        return event;
      },
    };
    checkins = {
      rows: new Set(),
      registrations: new Set(),
      failInsert: false,
      async registerStudent(id, studentIdValue) {
        if (id !== eventId) return { status: 'missing' };
        if (event.status === 'ENDED') return { status: 'ended' };
        const key = `${id}:${studentIdValue}`;
        const existed = this.registrations.has(key);
        this.registrations.add(key);
        return { status: existed ? 'already_registered' : 'registered' };
      },
      async beginCheckin(id) {
        return {
          event: id === eventId ? event : null,
          async insert(studentIdValue) {
            if (checkins.failInsert) throw new Error('database insert failed');
            if (checkins.rows.has(studentIdValue)) return { inserted: false };
            checkins.rows.add(studentIdValue);
            return {
              inserted: true,
              student: { name: 'Test Student', rollNo: '2205001', branch: 'CSE', year: 3 },
              checkedInAt: new Date(clock()).toISOString(),
            };
          },
          async commit() {},
          async rollback() {},
        };
      },
    };
    realtime = {
      checkin: jest.fn(),
      eventEnded: jest.fn(),
    };
    app = createApp({
      events: repository,
      checkins,
      redisClient: redis,
      qrTokens,
      realtime,
    });
  });

  async function getQrToken() {
    const response = await request(app)
      .get(`/events/${eventId}/qr-token`)
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(response.status).toBe(200);
    return response.body.token;
  }

  async function scan(token, userToken = studentToken(1)) {
    return request(app)
      .post('/checkin')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ token });
  }

  it('issues a signed QR token and stores its Redis TTL key', async () => {
    const response = await request(app)
      .get(`/events/${eventId}/qr-token`)
      .set('Authorization', `Bearer ${facultyToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('token');
    expect(response.body.expiresInSeconds).toBeGreaterThan(0);
    const { window } = qrTokens.verify(response.body.token);
    expect(await redis.exists(`qr:${eventId}:${window}`)).toBe(1);
  });

  it('checks in a student and makes duplicate scans idempotent', async () => {
    const token = await getQrToken();
    const first = await scan(token);
    const duplicate = await scan(token);

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ status: 'checked_in', headcount: 1 });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body).toEqual({ status: 'already_checked_in' });
    expect(checkins.rows.size).toBe(1);
    expect(realtime.checkin).toHaveBeenCalledWith(
      eventId,
      expect.objectContaining({ student: expect.objectContaining({ name: 'Test Student' }) }),
      1,
    );
  });

  it('returns 410 when the QR Redis TTL expires while the token window is current', async () => {
    const token = await getQrToken();
    const { window } = qrTokens.verify(token);
    redis.expiries.set(`qr:${eventId}:${window}`, clockState.now + 1000);
    clockState.now += 1000;
    const response = await scan(token);

    expect(response.status).toBe(410);
  });

  it('accepts a token from the previous time window', async () => {
    const token = await getQrToken();
    clockState.now += 20_000;
    const response = await scan(token);

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('checked_in');
  });

  it('rejects a token from two windows ago', async () => {
    const token = await getQrToken();
    clockState.now += 40_000;
    const response = await scan(token);

    expect(response.status).toBe(410);
  });

  it('rejects check-ins after an event ends and persists the database check-in count', async () => {
    const token = await getQrToken();
    expect((await scan(token)).status).toBe(200);
    const ended = await request(app)
      .post(`/events/${eventId}/end`)
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(ended.status).toBe(200);
    expect(ended.body.final_count).toBe(1);
    expect(realtime.eventEnded).toHaveBeenCalledWith(eventId, 1);

    await redis.del(`event:${eventId}:status`);
    const response = await scan(token, studentToken(2));
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/not live/i);
  });

  it('enforces event capacity', async () => {
    event.capacity = 1;
    const token = await getQrToken();
    expect((await scan(token, studentToken(1))).status).toBe(200);
    const full = await scan(token, studentToken(2));

    expect(full.status).toBe(409);
    expect(full.body.error).toMatch(/capacity is full/i);
    expect(checkins.rows.size).toBe(1);
  });

  it('admits exactly capacity check-ins in a burst of 50 students', async () => {
    event.capacity = 10;
    const token = await getQrToken();
    const responses = await Promise.all(
      Array.from({ length: 50 }, (_, index) => scan(token, studentToken(index + 1))),
    );
    const checkedIn = responses.filter((response) => response.body.status === 'checked_in');
    const full = responses.filter((response) => response.status === 409);

    expect(checkedIn).toHaveLength(10);
    expect(full).toHaveLength(40);
    expect(checkins.rows.size).toBe(10);
  });

  it('removes a Redis reservation and returns 500 if the database insert fails', async () => {
    const token = await getQrToken();
    checkins.failInsert = true;
    const response = await scan(token);

    expect(response.status).toBe(500);
    expect(redis.sets.get(`event:${eventId}:checkedin`)?.size || 0).toBe(0);
  });

  it('registers idempotently and rejects registration for an ENDED event', async () => {
    const first = await request(app)
      .post(`/events/${eventId}/register`)
      .set('Authorization', `Bearer ${studentToken(1)}`);
    const duplicate = await request(app)
      .post(`/events/${eventId}/register`)
      .set('Authorization', `Bearer ${studentToken(1)}`);
    expect(first.status).toBe(200);
    expect(duplicate.status).toBe(200);
    expect(checkins.registrations.size).toBe(1);

    event.status = 'ENDED';
    const ended = await request(app)
      .post(`/events/${eventId}/register`)
      .set('Authorization', `Bearer ${studentToken(2)}`);
    expect(ended.status).toBe(409);
  });

  it('rate limits check-ins to 10 per user per minute', async () => {
    const token = await getQrToken();
    const responses = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      responses.push(await scan(token));
    }

    expect(responses[10].status).toBe(429);
  });
});
