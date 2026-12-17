import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import './config/env.js';

const app = express();

app.use(helmet());
app.use(cors());
app.use(pinoHttp());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use((err, req, res, _next) => {
  req.log?.error({ err }, 'Unhandled request error');
  res.status(err.statusCode || 500).json({
    error: err.statusCode && err.statusCode < 500 ? err.message : 'Internal server error',
  });
});

export { app };
export default app;
