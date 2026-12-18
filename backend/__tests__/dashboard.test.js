import jwt from 'jsonwebtoken';
import request from 'supertest';
import { env } from '../config/env.js';
import { createApp } from '../app.js';
import { FakeRedis } from './support/fake-redis.js';

const eventId = '30000000-0000-4000-8000-000000000001';
const facultyId = '30000000-0000-4000-8000-000000000002';
const otherFacultyId = '30000000-0000-4000-8000-000000000003';
const studentId = '30000000-0000-4000-8000-000000000004';

function tokenFor(id, role) {
  return jwt.sign({ role }, env.JWT_SECRET, { subject: id, expiresIn: '1h' });
}

describe('GET /events/:id/dashboard', () => {
  let app;
  let redis;
  const event = {
    id: eventId,
    faculty_id: facultyId,
    name: 'Live Test',
    status: 'LIVE',
    capacity: 3,
  };
  const checkedIn = [{
    student: { name: 'Test Student', rollNo: '2205001', branch: 'CSE', year: 3 },
    checkedInAt: '2027-01-10T10:01:00.000Z',
  }];
  const registeredNotArrived = [{
    name: 'Registered Student',
    rollNo: '2205002',
    branch: 'ECE',
    year: 2,
    registeredAt: '2027-01-10T09:00:00.000Z',
  }];
  const checkinRate = [{ minute: '2027-01-10T10:01:00.000Z', count: 1 }];

  beforeEach(() => {
    redis = new FakeRedis();
    redis.sets.set(`event:${eventId}:checkedin`, new Set(['student-1', 'student-2']));
    const repository = {
      async findById(id) {
        return id === eventId ? event : null;
      },
      async getDashboardData(id) {
        if (id !== eventId) return null;
        return { event, checkedIn, registeredNotArrived, checkinRate };
      },
    };
    app = createApp({ events: repository, redisClient: redis });
  });

  it('returns the owner dashboard from PostgreSQL data and Redis headcount', async () => {
    const response = await request(app)
      .get(`/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${tokenFor(facultyId, 'faculty')}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      event,
      headcount: 2,
      checkedIn,
      registeredNotArrived,
      checkinRate,
    });
  });

  it('rejects students and hides the dashboard from other faculty', async () => {
    const studentResponse = await request(app)
      .get(`/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${tokenFor(studentId, 'student')}`);
    const otherFacultyResponse = await request(app)
      .get(`/events/${eventId}/dashboard`)
      .set('Authorization', `Bearer ${tokenFor(otherFacultyId, 'faculty')}`);

    expect(studentResponse.status).toBe(403);
    expect(otherFacultyResponse.status).toBe(404);
  });
});
