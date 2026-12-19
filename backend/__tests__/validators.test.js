import { signupSchema, loginSchema } from '../validators/auth.js';
import { createEventSchema, updateEventSchema } from '../validators/events.js';
import { checkinSchema } from '../validators/checkin.js';

describe('request validators', () => {
  it('accepts valid signup and login inputs', () => {
    const signup = {
      name: ' Test Student ', rollNo: '2205001', branch: 'CSE', year: 3,
      email: 's1@kiit.ac.in', password: 'Passw0rd!',
    };
    expect(signupSchema.parse(signup)).toMatchObject({ name: 'Test Student', rollNo: '2205001' });
    expect(loginSchema.safeParse({ email: signup.email, password: signup.password }).success).toBe(true);
  });

  it('rejects invalid signup fields and unexpected signup keys', () => {
    expect(signupSchema.safeParse({
      name: '', rollNo: '2205001', branch: 'CSE', year: 0,
      email: 'not-an-email', password: 'short', extra: true,
    }).success).toBe(false);
  });

  it('validates event creation and partial updates', () => {
    const event = {
      name: 'Campus Night', description: 'Music and food', venue: 'Hall 1',
      starts_at: '2027-01-10T10:00:00Z', capacity: 30,
    };
    expect(createEventSchema.safeParse(event).success).toBe(true);
    expect(createEventSchema.safeParse({ ...event, capacity: 0 }).success).toBe(false);
    expect(updateEventSchema.safeParse({ venue: 'Hall 2' }).success).toBe(true);
    expect(updateEventSchema.safeParse({}).success).toBe(false);
    expect(updateEventSchema.safeParse({ status: 'ENDED' }).success).toBe(false);
  });

  it('accepts a check-in token and rejects empty or additional fields', () => {
    expect(checkinSchema.safeParse({ token: 'event.window.signature' }).success).toBe(true);
    expect(checkinSchema.safeParse({ token: '' }).success).toBe(false);
    expect(checkinSchema.safeParse({ token: 'token', other: true }).success).toBe(false);
  });
});
