import bcrypt from 'bcryptjs';
import pino from 'pino';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';

const logger = pino();

try {
  if (!env.FACULTY_EMAIL || !env.FACULTY_PASSWORD) {
    throw new Error('FACULTY_EMAIL and FACULTY_PASSWORD must be set');
  }

  const passwordHash = await bcrypt.hash(env.FACULTY_PASSWORD, 12);
  await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ('CampusCheck Faculty', $1, $2, 'faculty')
     ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash, role = 'faculty'`,
    [env.FACULTY_EMAIL.toLowerCase(), passwordHash],
  );
  logger.info({ email: env.FACULTY_EMAIL.toLowerCase() }, 'Faculty account seeded');
} catch (error) {
  logger.error({ err: error }, 'Faculty seed failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
