import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const backendRequire = createRequire(path.resolve(scriptDirectory, '../backend/package.json'));
const { io } = backendRequire('socket.io-client');
const [baseUrl, eventId, facultyJwt] = process.argv.slice(2);

if (!baseUrl || !eventId || !facultyJwt) {
  process.stderr.write('Usage: node scripts/ws-listen.js <baseUrl> <eventId> <facultyJwt>\n');
  process.exit(1);
}

const socket = io(baseUrl, {
  auth: { token: facultyJwt },
  transports: ['websocket'],
  reconnection: false,
});

for (const eventName of ['headcount:update', 'checkin:new', 'event:ended']) {
  socket.on(eventName, (payload) => {
    process.stdout.write(`${JSON.stringify({ type: eventName, ...payload })}\n`);
  });
}

socket.on('connect', () => {
  socket.emit('dashboard:join', { eventId }, (result) => {
    if (result?.error) {
      process.stderr.write(`${result.error}\n`);
      socket.disconnect();
      process.exitCode = 1;
    }
  });
});

socket.on('connect_error', (error) => {
  process.stderr.write(`${error.message}\n`);
  socket.disconnect();
  process.exitCode = 1;
});

process.on('SIGINT', () => {
  socket.disconnect();
  process.exit(0);
});
