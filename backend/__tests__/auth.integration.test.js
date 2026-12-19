import request from 'supertest';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { redis } from '../db/redis.js';
import { createApp } from '../app.js';
import { registerIntegrationHooks } from './support/integration-hooks.js';

registerIntegrationHooks({ pool, redis });

describe('PostgreSQL authentication integration', () => {
  const app = createApp({ redisClient: redis });
  const password = 'Passw0rd!';
  const student = {
    name: 'Integration Auth Student',
    rollNo: 'integration-auth-1',
    branch: 'CSE',
    year: 3,
    email: `auth-${Date.now()}@${env.ALLOWED_EMAIL_DOMAIN.replace(/^@/, '')}`,
    password,
  };

  it('persists signup, authenticates login, and resolves the protected current user', async () => {
    const signup = await request(app).post('/auth/signup').send(student);
    expect(signup.status).toBe(201);
    expect(signup.body.user).not.toHaveProperty('passwordHash');

    const login = await request(app).post('/auth/login').send({
      email: student.email,
      password,
    });
    expect(login.status).toBe(200);

    const current = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(current.status).toBe(200);
    expect(current.body.user).toMatchObject({ id: signup.body.user.id, email: student.email });

    const stored = await pool.query('SELECT role, password_hash FROM users WHERE id = $1', [signup.body.user.id]);
    expect(stored.rows[0].role).toBe('student');
    expect(stored.rows[0].password_hash).not.toBe(password);
  });

  it('maps duplicate database emails to HTTP 409', async () => {
    expect((await request(app).post('/auth/signup').send(student)).status).toBe(201);
    const duplicate = await request(app).post('/auth/signup').send({ ...student, rollNo: 'integration-auth-2' });
    expect(duplicate.status).toBe(409);
  });
});
