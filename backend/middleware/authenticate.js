import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

export function authenticate(req, _res, next) {
  const authorization = req.get('authorization');
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return next(new AppError(401, 'Unauthorized'));
  }

  try {
    const payload = jwt.verify(match[1], env.JWT_SECRET);
    if (typeof payload !== 'object' || !payload.sub || !payload.role) {
      return next(new AppError(401, 'Unauthorized'));
    }
    req.user = { id: payload.sub, role: payload.role };
    return next();
  } catch {
    return next(new AppError(401, 'Unauthorized'));
  }
}
