import bcrypt from 'bcryptjs';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { authenticate } from '../middleware/authenticate.js';
import { createRedisRateLimit, loginRateLimitKey } from '../middleware/redis-rate-limit.js';

const signupSchema = z.object({
  name: z.string().trim().min(1).max(100),
  rollNo: z.string().trim().min(1).max(50),
  branch: z.string().trim().min(1).max(50),
  year: z.number().int().min(1).max(10),
  email: z.string().trim().email().max(320),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(128),
});

const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  rollNo: user.rollNo,
  branch: user.branch,
  year: user.year,
  createdAt: user.createdAt,
});

function createToken(user) {
  return jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: '1h',
  });
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function createAuthRouter({ repository, redis }) {
  const router = Router();

  router.post('/signup', asyncRoute(async (req, res) => {
    const input = signupSchema.parse(req.body);
    const domain = env.ALLOWED_EMAIL_DOMAIN.replace(/^@/, '').toLowerCase();
    const email = input.email.toLowerCase();
    if (!email.endsWith(`@${domain}`)) {
      throw new AppError(400, 'Email domain is not allowed');
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    let user;
    try {
      user = await repository.createUser({
        name: input.name,
        email,
        passwordHash,
        role: 'student',
        rollNo: input.rollNo,
        branch: input.branch,
        year: input.year,
      });
    } catch (error) {
      if (error.code === '23505') {
        throw new AppError(409, 'Email or roll number already exists');
      }
      throw error;
    }

    res.status(201).json({ user: publicUser(user), token: createToken(user) });
  }));

  router.post('/login', createRedisRateLimit({
    redis,
    limit: 10,
    windowSeconds: 15 * 60,
    key: loginRateLimitKey,
  }), asyncRoute(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const user = await repository.findByEmail(input.email.toLowerCase());
    const passwordMatches = user
      ? await bcrypt.compare(input.password, user.passwordHash)
      : false;

    if (!user || !passwordMatches) {
      throw new AppError(401, 'Invalid email or password');
    }

    res.status(200).json({ user: publicUser(user), token: createToken(user) });
  }));

  router.get('/me', authenticate, asyncRoute(async (req, res) => {
    const user = await repository.findById(req.user.id);
    if (!user) {
      throw new AppError(401, 'Unauthorized');
    }
    res.status(200).json({ user: publicUser(user) });
  }));

  return router;
}
