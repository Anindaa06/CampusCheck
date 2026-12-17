import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { createAuthRouter } from './routes/auth.js';
import { createEventsRouter } from './routes/events.js';
import { userRepository } from './repositories/user-repository.js';
import { eventRepository } from './repositories/event-repository.js';

function createApp({ repository = userRepository, events = eventRepository } = {}) {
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

  app.use('/auth', createAuthRouter({ repository }));
  app.use('/events', createEventsRouter({ repository: events }));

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
