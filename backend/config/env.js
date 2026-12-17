import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: resolve(projectRoot, '.env') });

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  QR_SECRET: z.string().min(32),
  QR_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3600).default(20),
  ALLOWED_EMAIL_DOMAIN: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FACULTY_EMAIL: z.string().email().optional(),
  FACULTY_PASSWORD: z.string().min(8).optional(),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const details = result.error.issues
    .map(({ path, message }) => `${path.join('.')}: ${message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = result.data;
