export function registerIntegrationHooks({ pool, redis }) {
  beforeAll(async () => {
    const [{ rows }] = await Promise.all([
      pool.query('SELECT current_database() AS database_name'),
      redis.ping(),
    ]);
    if (!rows[0].database_name.toLowerCase().includes('test')) {
      throw new Error('Refusing to run integration tests outside a test database');
    }
  });

  afterEach(async () => {
    await pool.query('TRUNCATE TABLE checkins, registrations, events, users RESTART IDENTITY CASCADE');
    await redis.flushdb();
  });

  afterAll(async () => {
    await Promise.all([pool.end(), redis.quit()]);
  });
}
