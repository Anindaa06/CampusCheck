import { Readable } from 'node:stream';
import jwt from 'jsonwebtoken';
import { jest } from '@jest/globals';
import request from 'supertest';
import { env } from '../config/env.js';
import { createApp } from '../app.js';
import { FakeRedis } from './support/fake-redis.js';

const eventId = '50000000-0000-4000-8000-000000000001';
const facultyId = '50000000-0000-4000-8000-000000000002';
const otherFacultyToken = jwt.sign({ role: 'faculty' }, env.JWT_SECRET, {
  subject: '50000000-0000-4000-8000-000000000003',
  expiresIn: '1h',
});

const facultyToken = jwt.sign({ role: 'faculty' }, env.JWT_SECRET, {
  subject: facultyId,
  expiresIn: '1h',
});

describe('GET /events/:id/export.csv', () => {
  let app;
  let event;
  let streamAttendance;

  beforeEach(() => {
    event = { id: eventId, faculty_id: facultyId, status: 'ENDED' };
    streamAttendance = jest.fn(async () => ({
      stream: Readable.from([
        {
          name: 'Smith, "Jane"',
          roll_no: '2205001',
          branch: 'CSE',
          year: 3,
          email: 'jane@kiit.ac.in',
          registered: true,
          checked_in: true,
          check_in_time: new Date('2026-12-18T10:01:00.000Z'),
        },
        {
          name: '=1+1',
          roll_no: '2205002',
          branch: 'ECE',
          year: 2,
          email: 'walkin@kiit.ac.in',
          registered: false,
          checked_in: true,
          check_in_time: new Date('2026-12-18T10:02:00.000Z'),
        },
        {
          name: 'Registered Only',
          roll_no: '2205003',
          branch: 'CSE',
          year: 1,
          email: 'registered@kiit.ac.in',
          registered: true,
          checked_in: false,
          check_in_time: null,
        },
      ], { objectMode: true }),
    }));
    app = createApp({
      events: {
        async findById(id) {
          return id === eventId ? event : null;
        },
        streamAttendance,
      },
      redisClient: new FakeRedis(),
    });
  });

  it('streams escaped CSV for registered students and walk-ins', async () => {
    const response = await request(app)
      .get(`/events/${eventId}/export.csv`)
      .set('Authorization', `Bearer ${facultyToken}`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^text\/csv/);
    expect(response.headers['content-disposition']).toMatch(/^attachment;/);
    expect(response.text).toContain('name,roll_no,branch,year,email,registered,checked_in,check_in_time');
    expect(response.text).toContain('"Smith, ""Jane"""');
    expect(response.text).toContain("'=1+1");
    expect(response.text).toContain('Registered Only,2205003,CSE,1,registered@kiit.ac.in,true,false,');
    expect(response.text).toContain('walkin@kiit.ac.in,false,true,');
    expect(streamAttendance).toHaveBeenCalledWith(eventId);
  });

  it('returns 409 until the event is ENDED', async () => {
    event.status = 'LIVE';
    const response = await request(app)
      .get(`/events/${eventId}/export.csv`)
      .set('Authorization', `Bearer ${facultyToken}`);

    expect(response.status).toBe(409);
    expect(streamAttendance).not.toHaveBeenCalled();
  });

  it('does not export another faculty member’s event', async () => {
    const response = await request(app)
      .get(`/events/${eventId}/export.csv`)
      .set('Authorization', `Bearer ${otherFacultyToken}`);

    expect(response.status).toBe(404);
    expect(streamAttendance).not.toHaveBeenCalled();
  });
});
