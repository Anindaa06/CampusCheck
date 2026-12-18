import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { eventRepository } from '../repositories/event-repository.js';

export async function attachRealtime(httpServer, {
  repository = eventRepository,
  adapterEnabled = true,
  pubClient: providedPubClient,
  subClient: providedSubClient,
} = {}) {
  const io = new Server(httpServer, {
    transports: ['websocket'],
  });
  let pubClient = providedPubClient;
  let subClient = providedSubClient;

  if (adapterEnabled) {
    pubClient ||= new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
    subClient ||= pubClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
  }

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || token.length === 0) {
      return next(new Error('Unauthorized'));
    }

    try {
      const payload = jwt.verify(token, env.JWT_SECRET);
      if (typeof payload !== 'object' || !payload.sub || !payload.role) {
        return next(new Error('Unauthorized'));
      }
      socket.data.user = { id: payload.sub, role: payload.role };
      return next();
    } catch {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('dashboard:join', async (payload, acknowledge) => {
      const reply = typeof acknowledge === 'function' ? acknowledge : () => {};
      const { eventId } = payload || {};
      if (socket.data.user.role !== 'faculty') {
        reply({ error: 'Forbidden' });
        return;
      }
      if (typeof eventId !== 'string' || eventId.length === 0) {
        reply({ error: 'Invalid event id' });
        return;
      }

      try {
        const event = await repository.findById(eventId);
        if (!event || event.faculty_id !== socket.data.user.id) {
          reply({ error: 'Event not found' });
          return;
        }

        const room = `event:${eventId}`;
        await socket.join(room);
        reply({ status: 'joined', room });
      } catch {
        reply({ error: 'Unable to join event room' });
      }
    });
  });

  return {
    io,
    pubClient,
    subClient,
    async close() {
      await new Promise((resolve) => io.close(resolve));
      if (pubClient) await pubClient.quit();
      if (subClient) await subClient.quit();
    },
  };
}
