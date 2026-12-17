import app from './app.js';
import { env } from './config/env.js';

app.listen(env.PORT, () => {
  // pino-http handles request logging; this confirms the listener is ready.
  process.stdout.write(`CampusCheck API listening on port ${env.PORT}\n`);
});
