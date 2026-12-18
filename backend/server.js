import { createServer } from 'node:http';
import pino from 'pino';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { attachRealtime } from './realtime/socket-server.js';
import { createRealtimeService } from './services/realtime-service.js';

const logger = pino();
const realtime = createRealtimeService();
const app = createApp({ realtime });
const server = createServer(app);

try {
  const sockets = await attachRealtime(server);
  realtime.attach(sockets.io);
  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'CampusCheck API listening');
  });
} catch (error) {
  logger.error({ err: error }, 'Unable to start CampusCheck API');
  process.exitCode = 1;
}
