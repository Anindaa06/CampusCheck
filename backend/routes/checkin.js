import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/app-error.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/require-role.js';
import { checkinRateLimitKey, createRedisRateLimit } from '../middleware/redis-rate-limit.js';

export const CHECKIN_LUA = `
  local key = KEYS[1]
  local studentId = ARGV[1]
  local capacity = tonumber(ARGV[2])
  if redis.call('SISMEMBER', key, studentId) == 1 then
    return {0, redis.call('SCARD', key)}
  end
  local count = redis.call('SCARD', key)
  if count >= capacity then
    return {-1, count}
  end
  redis.call('SADD', key, studentId)
  return {1, count + 1}
`;

const checkinSchema = z.object({ token: z.string().min(1) }).strict();

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

async function removeReservedStudent(redis, setKey, studentId, req) {
  try {
    await redis.srem(setKey, studentId);
  } catch (error) {
    req.log?.error({ err: error }, 'Unable to roll back Redis check-in reservation');
  }
}

export function createCheckinRouter({ repository, redis, qrTokens, realtime }) {
  const router = Router();

  router.post('/', authenticate, requireRole('student'), createRedisRateLimit({
    redis,
    limit: 10,
    windowSeconds: 60,
    key: checkinRateLimitKey,
  }), asyncRoute(async (req, res) => {
    const { token } = checkinSchema.parse(req.body);
    const { eventId, window } = qrTokens.verify(token);
    const qrKey = `qr:${eventId}:${window}`;
    if (Number(await redis.exists(qrKey)) === 0) {
      throw new AppError(410, 'QR token has expired');
    }

    const statusKey = `event:${eventId}:status`;
    if (await redis.get(statusKey) === 'ENDED') {
      throw new AppError(409, 'Event is not live.');
    }

    const transaction = await repository.beginCheckin(eventId);
    let transactionClosed = false;
    try {
      if (!transaction.event) {
        await transaction.rollback();
        transactionClosed = true;
        throw new AppError(404, 'Event not found');
      }

      await redis.set(statusKey, transaction.event.status, 'EX', 60);
      if (transaction.event.status !== 'LIVE') {
        await transaction.rollback();
        transactionClosed = true;
        throw new AppError(409, 'Event is not live.');
      }

      const setKey = `event:${eventId}:checkedin`;
      const [resultCode, headcount] = await redis.eval(
        CHECKIN_LUA,
        1,
        setKey,
        req.user.id,
        transaction.event.capacity,
      );

      if (Number(resultCode) === 0) {
        await transaction.rollback();
        transactionClosed = true;
        return res.status(200).json({ status: 'already_checked_in' });
      }
      if (Number(resultCode) === -1) {
        await transaction.rollback();
        transactionClosed = true;
        throw new AppError(409, 'Event capacity is full');
      }
      if (Number(resultCode) !== 1) {
        await transaction.rollback();
        transactionClosed = true;
        throw new AppError(500, 'Unable to reserve a check-in slot');
      }

      try {
        const insertion = await transaction.insert(req.user.id);
        await transaction.commit();
        transactionClosed = true;
        if (!insertion.inserted) {
          return res.status(200).json({ status: 'already_checked_in' });
        }
        try {
          realtime.checkin(eventId, insertion, Number(headcount));
        } catch (error) {
          req.log?.error({ err: error, eventId }, 'Unable to emit check-in update');
        }
        return res.status(200).json({ status: 'checked_in', headcount: Number(headcount) });
      } catch {
        await transaction.rollback().catch((rollbackError) => {
          req.log?.error({ err: rollbackError }, 'Unable to roll back database check-in');
        });
        transactionClosed = true;
        await removeReservedStudent(redis, setKey, req.user.id, req);
        throw new AppError(500, 'Check-in could not be saved');
      }
    } catch (error) {
      if (!transactionClosed) {
        await transaction.rollback().catch((rollbackError) => {
          req.log?.error({ err: rollbackError }, 'Unable to release database check-in lock');
        });
      }
      throw error;
    }
  }));

  return router;
}
