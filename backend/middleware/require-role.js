import { AppError } from '../errors/app-error.js';

export function requireRole(role) {
  return (req, _res, next) => {
    if (req.user?.role !== role) {
      return next(new AppError(403, 'Forbidden'));
    }
    return next();
  };
}
