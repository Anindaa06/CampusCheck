import { createHash } from 'node:crypto';
import { AppError } from '../errors/app-error.js';

const incrementWindowScript = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
  end
  return count
`;

export function createRedisRateLimit({ redis, limit, windowSeconds, key, message = 'Too many requests' }) {
  return async (req, _res, next) => {
    try {
      const redisKey = key(req);
      const count = Number(await redis.eval(
        incrementWindowScript,
        1,
        redisKey,
        windowSeconds,
      ));
      if (count > limit) {
        return next(new AppError(429, message));
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function loginRateLimitKey(req) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const emailHash = createHash('sha256').update(email).digest('hex');
  return `ratelimit:login:${req.ip}:${emailHash}`;
}

export function checkinRateLimitKey(req) {
  return `ratelimit:checkin:${req.user.id}`;
}
