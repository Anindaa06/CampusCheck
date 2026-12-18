import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { createAuthRouter } from './routes/auth.js';
import { createEventsRouter } from './routes/events.js';
import { createCheckinRouter } from './routes/checkin.js';
import { userRepository } from './repositories/user-repository.js';
import { eventRepository } from './repositories/event-repository.js';
import { checkinRepository } from './repositories/checkin-repository.js';
import { redis as defaultRedis } from './db/redis.js';
import { qrTokenService as defaultQrTokenService } from './src/services/qrToken.js';
import { createRealtimeService } from './services/realtime-service.js';

function createApp({
  repository = userRepository,
  events = eventRepository,
  checkins = checkinRepository,
  redisClient = defaultRedis,
  qrTokens = defaultQrTokenService,
  realtime = createRealtimeService(),
} = {}) {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(pinoHttp({
    level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
    redact: { paths: ['req.headers.authorization'], remove: true },
  }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/auth', createAuthRouter({ repository, redis: redisClient }));
  app.use('/events', createEventsRouter({
    repository: events,
    registrations: checkins,
    redis: redisClient,
    qrTokens,
    realtime,
  }));
  app.use('/checkin', createCheckinRouter({
    repository: checkins,
    redis: redisClient,
    qrTokens,
    realtime,
  }));

  app.use((err, req, res, _next) => {
    req.log?.error({ err }, 'Unhandled request error');
    const isValidationError = err.name === 'ZodError';
    const statusCode = err.statusCode || (isValidationError ? 400 : 500);
    res.status(statusCode).json({
      error: statusCode < 500
        ? (isValidationError ? 'Invalid request body' : err.message)
        : 'Internal server error',
    });
  });

  return app;
}

const app = createApp();

export { app, createApp };
export default app;
