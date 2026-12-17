import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/app-error.js';

export function createQrTokenService({
  secret = env.QR_SECRET,
  windowSeconds = env.QR_WINDOW_SECONDS,
  clock = () => Date.now(),
} = {}) {
  const unixSeconds = () => Math.floor(clock() / 1000);
  const getWindow = () => Math.floor(unixSeconds() / windowSeconds);
  const sign = (eventId, window) => createHmac('sha256', secret)
    .update(`${eventId}.${window}`)
    .digest('hex');

  return {
    generate(eventId) {
      const now = unixSeconds();
      const window = Math.floor(now / windowSeconds);
      return {
        token: `${eventId}.${window}.${sign(eventId, window)}`,
        window,
        expiresInSeconds: windowSeconds - (now % windowSeconds),
      };
    },

    verify(token) {
      if (typeof token !== 'string') {
        throw new AppError(400, 'Invalid QR token');
      }

      const parts = token.split('.');
      if (parts.length !== 3 || !parts[0] || !/^(0|[1-9]\d*)$/.test(parts[1])) {
        throw new AppError(400, 'Invalid QR token');
      }

      const [eventId, rawWindow, signature] = parts;
      const window = Number(rawWindow);
      const expected = sign(eventId, window);
      const expectedBuffer = Buffer.from(expected, 'hex');
      const signatureBuffer = /^[a-f0-9]{64}$/i.test(signature)
        ? Buffer.from(signature, 'hex')
        : Buffer.alloc(0);
      if (
        signatureBuffer.length !== expectedBuffer.length
        || !timingSafeEqual(signatureBuffer, expectedBuffer)
      ) {
        throw new AppError(400, 'Invalid QR token signature');
      }

      const currentWindow = getWindow();
      if (window > currentWindow) {
        throw new AppError(400, 'QR token window is not valid');
      }
      if (window < currentWindow - 1) {
        throw new AppError(410, 'QR token has expired');
      }

      return { eventId, window };
    },
  };
}

export const qrTokenService = createQrTokenService();
