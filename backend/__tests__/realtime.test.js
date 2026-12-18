import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { io as connectSocket } from 'socket.io-client';
import { env } from '../config/env.js';
import { createRealtimeService } from '../services/realtime-service.js';
import { attachRealtime } from '../realtime/socket-server.js';

const eventId = '40000000-0000-4000-8000-000000000001';
const facultyId = '40000000-0000-4000-8000-000000000002';
const otherFacultyId = '40000000-0000-4000-8000-000000000004';
const studentId = '40000000-0000-4000-8000-000000000003';

function tokenFor(id, role) {
  return jwt.sign({ role }, env.JWT_SECRET, { subject: id, expiresIn: '1h' });
}

describe('Socket.IO dashboard authentication', () => {
  let server;
  let sockets;
  let client;

  afterEach(async () => {
    if (client) client.disconnect();
    if (sockets) await sockets.close();
    client = null;
    sockets = null;
  });

  async function connectAs(token) {
    server = createServer();
    sockets = await attachRealtime(server, {
      adapterEnabled: false,
      repository: {
        async findById(id) {
          if (id !== eventId) return null;
          return { id: eventId, faculty_id: facultyId, status: 'LIVE' };
        },
      },
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    client = connectSocket(`http://127.0.0.1:${port}`, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    await new Promise((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
  }

  it('does not allow a student to join a dashboard room', async () => {
    await connectAs(tokenFor(studentId, 'student'));
    const result = await new Promise((resolve) => {
      client.emit('dashboard:join', { eventId }, resolve);
    });

    expect(result).toEqual({ error: 'Forbidden' });
  });

  it('does not allow a non-owner faculty member to join', async () => {
    await connectAs(tokenFor(otherFacultyId, 'faculty'));
    const result = await new Promise((resolve) => {
      client.emit('dashboard:join', { eventId }, resolve);
    });

    expect(result).toEqual({ error: 'Event not found' });
  });

  it('allows an authenticated faculty owner to join the event room', async () => {
    await connectAs(tokenFor(facultyId, 'faculty'));
    const result = await new Promise((resolve) => {
      client.emit('dashboard:join', { eventId }, resolve);
    });

    expect(result).toEqual({ status: 'joined', room: `event:${eventId}` });
  });
});

describe('realtime event service', () => {
  it('emits the required event names and payloads to the event room', () => {
    const emitted = [];
    const realtime = createRealtimeService({
      to(room) {
        return {
          emit(name, payload) {
            emitted.push({ room, name, payload });
          },
        };
      },
    });
    const student = { name: 'Test Student', rollNo: '2205001', branch: 'CSE', year: 3 };
    const checkedInAt = '2027-01-10T10:01:00.000Z';

    realtime.checkin(eventId, { student, checkedInAt }, 1);
    realtime.eventEnded(eventId, 1);

    expect(emitted).toEqual([
      { room: `event:${eventId}`, name: 'headcount:update', payload: { eventId, headcount: 1 } },
      { room: `event:${eventId}`, name: 'checkin:new', payload: { student, checkedInAt } },
      { room: `event:${eventId}`, name: 'event:ended', payload: { eventId, finalCount: 1 } },
    ]);
  });
});
