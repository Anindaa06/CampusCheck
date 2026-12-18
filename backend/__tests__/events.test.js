import jwt from 'jsonwebtoken';
import request from 'supertest';
import { env } from '../config/env.js';
import { createApp } from '../app.js';
import { FakeRedis } from './support/fake-redis.js';

const facultyId = '00000000-0000-4000-8000-000000000001';
const otherFacultyId = '00000000-0000-4000-8000-000000000002';
const studentId = '00000000-0000-4000-8000-000000000003';
const futureStartsAt = new Date(Date.now() + (30 * 24 * 60 * 60 * 1000)).toISOString();

function tokenFor(id, role) {
  return jwt.sign({ role }, env.JWT_SECRET, { subject: id, expiresIn: '1h' });
}

const facultyToken = tokenFor(facultyId, 'faculty');
const otherFacultyToken = tokenFor(otherFacultyId, 'faculty');
const studentToken = tokenFor(studentId, 'student');

function eventInput(overrides = {}) {
  return {
    name: 'Test Live',
    description: 'x',
    venue: 'Hall 1',
    starts_at: futureStartsAt,
    capacity: 3,
    ...overrides,
  };
}

describe('event CRUD and state transitions', () => {
  let repository;
  let app;

  beforeEach(() => {
    const events = new Map();
    let nextId = 1;
    repository = {
      async createEvent(input) {
        const event = {
          id: `10000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
          faculty_id: input.facultyId,
          name: input.name,
          description: input.description,
          venue: input.venue,
          starts_at: input.starts_at,
          capacity: input.capacity,
          status: 'DRAFT',
          created_at: '2026-12-17T00:00:00.000Z',
          ended_at: null,
          final_count: 0,
        };
        events.set(event.id, event);
        return event;
      },
      async listForFaculty(id) {
        return [...events.values()].filter((event) => event.faculty_id === id);
      },
      async listForStudents() {
        return [...events.values()].filter((event) => (
          event.status !== 'DRAFT'
          && event.status !== 'ENDED'
          && (event.status === 'LIVE' || new Date(event.starts_at) > new Date())
        )).sort((left, right) => (
          Number(right.status === 'LIVE') - Number(left.status === 'LIVE')
          || new Date(left.starts_at) - new Date(right.starts_at)
          || new Date(left.created_at) - new Date(right.created_at)
        ));
      },
      async findById(id) {
        return events.get(id) || null;
      },
      async updateEditableEvent(id, ownerId, updates) {
        const event = events.get(id);
        if (!event || event.faculty_id !== ownerId || !['DRAFT', 'LIVE'].includes(event.status)) {
          return null;
        }
        Object.assign(event, updates);
        return event;
      },
      async transitionStatus(id, ownerId, fromStatus, toStatus) {
        const event = events.get(id);
        if (!event || event.faculty_id !== ownerId || event.status !== fromStatus) return null;
        event.status = toStatus;
        if (toStatus === 'ENDED') event.ended_at = '2026-12-17T00:01:00.000Z';
        return event;
      },
    };
    app = createApp({ events: repository, redisClient: new FakeRedis() });
  });

  async function createAsFaculty(overrides = {}) {
    const response = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send(eventInput(overrides));
    return response.body;
  }

  it('creates events as DRAFT with validated fields', async () => {
    const response = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send(eventInput());

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ name: 'Test Live', status: 'DRAFT', capacity: 3 });
  });

  it('rejects invalid event input such as zero capacity', async () => {
    const response = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send(eventInput({ capacity: 0 }));

    expect(response.status).toBe(400);
  });

  it('lists only owned events for faculty and all LIVE events for students', async () => {
    const ownDraft = await createAsFaculty();
    const otherDraft = await repository.createEvent({
      ...eventInput({ name: 'Other Faculty Draft' }),
      facultyId: otherFacultyId,
    });
    const ownLive = await createAsFaculty({ name: 'Upcoming Live' });
    await request(app)
      .post(`/events/${ownLive.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const pastLive = await createAsFaculty({
      name: 'Past Live',
      starts_at: '2020-01-10T10:00:00Z',
    });
    await request(app)
      .post(`/events/${pastLive.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);

    const facultyList = await request(app)
      .get('/events')
      .set('Authorization', `Bearer ${facultyToken}`);
    const studentList = await request(app)
      .get('/events')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(facultyList.status).toBe(200);
    expect(facultyList.body.map((event) => event.id)).toEqual([ownDraft.id, ownLive.id, pastLive.id]);
    expect(facultyList.body.map((event) => event.id)).not.toContain(otherDraft.id);
    expect(studentList.status).toBe(200);
    expect(studentList.body.map((event) => event.id)).toEqual([pastLive.id, ownLive.id]);
  });

  it('allows faculty owners to view events and students to view non-DRAFT events only', async () => {
    const draft = await createAsFaculty();
    const live = await createAsFaculty({ name: 'Visible Live' });
    await request(app)
      .post(`/events/${live.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);

    expect((await request(app).get(`/events/${draft.id}`).set('Authorization', `Bearer ${facultyToken}`)).status).toBe(200);
    expect((await request(app).get(`/events/${live.id}`).set('Authorization', `Bearer ${studentToken}`)).status).toBe(200);
    expect((await request(app).get(`/events/${draft.id}`).set('Authorization', `Bearer ${studentToken}`)).status).toBe(404);
    expect((await request(app).get(`/events/${draft.id}`).set('Authorization', `Bearer ${otherFacultyToken}`)).status).toBe(404);
  });

  it('allows edits in DRAFT and LIVE, rejects status changes and edits after ENDED', async () => {
    const draft = await createAsFaculty();
    const draftPatch = await request(app)
      .patch(`/events/${draft.id}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ venue: 'Room 2' });
    expect(draftPatch.status).toBe(200);
    expect(draftPatch.body.venue).toBe('Room 2');

    await request(app)
      .post(`/events/${draft.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const livePatch = await request(app)
      .patch(`/events/${draft.id}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ capacity: 12 });
    expect(livePatch.status).toBe(200);
    expect(livePatch.body.capacity).toBe(12);

    const statusPatch = await request(app)
      .patch(`/events/${draft.id}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ status: 'ENDED' });
    expect(statusPatch.status).toBe(400);

    await request(app)
      .post(`/events/${draft.id}/end`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const endedPatch = await request(app)
      .patch(`/events/${draft.id}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ name: 'Too late' });
    expect(endedPatch.status).toBe(409);
    expect(endedPatch.body.error).toMatch(/ended/i);
  });

  it('transitions DRAFT to LIVE to ENDED and sets ended_at', async () => {
    const draft = await createAsFaculty();
    const started = await request(app)
      .post(`/events/${draft.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(started.status).toBe(200);
    expect(started.body.status).toBe('LIVE');

    const ended = await request(app)
      .post(`/events/${draft.id}/end`)
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(ended.status).toBe(200);
    expect(ended.body.status).toBe('ENDED');
    expect(ended.body.ended_at).toBeTruthy();
  });

  it('returns 409 with clear messages for every invalid state transition', async () => {
    const draft = await createAsFaculty();
    const endDraft = await request(app)
      .post(`/events/${draft.id}/end`)
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(endDraft.status).toBe(409);
    expect(endDraft.body.error).toMatch(/must be LIVE/i);

    await request(app)
      .post(`/events/${draft.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const startLive = await request(app)
      .post(`/events/${draft.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(startLive.status).toBe(409);
    expect(startLive.body.error).toMatch(/must be DRAFT/i);

    await request(app)
      .post(`/events/${draft.id}/end`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const endEnded = await request(app)
      .post(`/events/${draft.id}/end`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const startEnded = await request(app)
      .post(`/events/${draft.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(endEnded.status).toBe(409);
    expect(startEnded.status).toBe(409);
  });

  it('returns 403 when students call faculty-only endpoints', async () => {
    const draft = await createAsFaculty();
    const create = await request(app)
      .post('/events')
      .set('Authorization', `Bearer ${studentToken}`)
      .send(eventInput());
    const patch = await request(app)
      .patch(`/events/${draft.id}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ name: 'Student edit' });
    const start = await request(app)
      .post(`/events/${draft.id}/start`)
      .set('Authorization', `Bearer ${studentToken}`);
    const end = await request(app)
      .post(`/events/${draft.id}/end`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect([create.status, patch.status, start.status, end.status]).toEqual([403, 403, 403, 403]);
  });

  it('hides another faculty member’s events for reads and mutations', async () => {
    const event = await repository.createEvent({ ...eventInput(), facultyId: otherFacultyId });
    const get = await request(app)
      .get(`/events/${event.id}`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const patch = await request(app)
      .patch(`/events/${event.id}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ name: 'Not yours' });
    const start = await request(app)
      .post(`/events/${event.id}/start`)
      .set('Authorization', `Bearer ${facultyToken}`);
    const end = await request(app)
      .post(`/events/${event.id}/end`)
      .set('Authorization', `Bearer ${facultyToken}`);

    expect([get.status, patch.status, start.status, end.status]).toEqual([404, 404, 404, 404]);
  });
});
