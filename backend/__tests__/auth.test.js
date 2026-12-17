import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../app.js';
import { FakeRedis } from './support/fake-redis.js';

const password = 'Passw0rd!';

function student(overrides = {}) {
  return {
    name: 'Test Student',
    rollNo: '2205001',
    branch: 'CSE',
    year: 3,
    email: 'student1@kiit.ac.in',
    password,
    ...overrides,
  };
}

describe('authentication API', () => {
  let repository;
  let app;

  beforeEach(() => {
    const users = new Map();
    let nextId = 1;
    repository = {
      async createUser(input) {
        const duplicate = [...users.values()].some((user) => (
          user.email === input.email || (input.rollNo && user.rollNo === input.rollNo)
        ));
        if (duplicate) {
          const error = new Error('unique constraint');
          error.code = '23505';
          throw error;
        }
        const user = {
          ...input,
          id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        };
        users.set(user.id, user);
        return user;
      },
      async findByEmail(email) {
        return [...users.values()].find((user) => user.email === email) || null;
      },
      async findById(id) {
        return users.get(id) || null;
      },
    };
    app = createApp({ repository, redisClient: new FakeRedis() });
  });

  it('signs up a student and returns a user without the password hash and a JWT', async () => {
    const response = await request(app).post('/auth/signup').send(student());

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      name: 'Test Student',
      email: 'student1@kiit.ac.in',
      role: 'student',
      rollNo: '2205001',
      branch: 'CSE',
      year: 3,
    });
    expect(response.body.user).not.toHaveProperty('password_hash');
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(typeof response.body.token).toBe('string');
    const storedUser = await repository.findByEmail('student1@kiit.ac.in');
    expect(await bcrypt.compare(password, storedUser.passwordHash)).toBe(true);
  });

  it('rejects signup from a different email domain', async () => {
    const response = await request(app)
      .post('/auth/signup')
      .send(student({ email: 'student@example.com' }));

    expect(response.status).toBe(400);
  });

  it('returns 409 for a duplicate email', async () => {
    await request(app).post('/auth/signup').send(student());
    const response = await request(app).post('/auth/signup').send(student({ rollNo: '2205002' }));

    expect(response.status).toBe(409);
  });

  it('logs in and returns the user and a JWT', async () => {
    await request(app).post('/auth/signup').send(student());
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'student1@kiit.ac.in', password });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe('student1@kiit.ac.in');
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(typeof response.body.token).toBe('string');
  });

  it('returns 401 for a wrong password', async () => {
    await request(app).post('/auth/signup').send(student());
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'student1@kiit.ac.in', password: 'WrongPass!' });

    expect(response.status).toBe(401);
    expect(response.body.error).toBe('Invalid email or password');
  });

  it('rate limits login attempts by IP and email', async () => {
    const attempts = [];
    for (let index = 0; index < 11; index += 1) {
      attempts.push(await request(app)
        .post('/auth/login')
        .send({ email: 'unknown@kiit.ac.in', password }));
    }

    expect(attempts.slice(0, 10).every((response) => response.status === 401)).toBe(true);
    expect(attempts[10].status).toBe(429);
  });

  it('requires a token for /auth/me', async () => {
    const response = await request(app).get('/auth/me');

    expect(response.status).toBe(401);
  });
});
