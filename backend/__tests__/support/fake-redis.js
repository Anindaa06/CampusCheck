export class FakeRedis {
  constructor({ clock = () => Date.now() } = {}) {
    this.clock = clock;
    this.values = new Map();
    this.expiries = new Map();
    this.sets = new Map();
  }

  async set(key, value, ...options) {
    this.values.set(key, String(value));
    const exIndex = options.findIndex((option) => String(option).toUpperCase() === 'EX');
    if (exIndex >= 0) {
      this.expiries.set(key, this.clock() + (Number(options[exIndex + 1]) * 1000));
    }
    return 'OK';
  }

  async get(key) {
    if (this.isExpired(key)) return null;
    return this.values.get(key) ?? null;
  }

  async exists(key) {
    if (this.isExpired(key)) return 0;
    return this.values.has(key) ? 1 : 0;
  }

  async del(...keys) {
    let deleted = 0;
    for (const key of keys) {
      if (this.values.delete(key)) deleted += 1;
      this.expiries.delete(key);
    }
    return deleted;
  }

  async srem(key, member) {
    const set = this.sets.get(key);
    if (!set) return 0;
    return set.delete(String(member)) ? 1 : 0;
  }

  async scard(key) {
    return this.sets.get(key)?.size || 0;
  }

  async eval(script, numberOfKeys, ...args) {
    const key = args[0];
    if (script.includes("redis.call('INCR'")) {
      this.isExpired(key);
      const current = Number(this.values.get(key) || 0) + 1;
      this.values.set(key, String(current));
      if (current === 1) {
        this.expiries.set(key, this.clock() + (Number(args[numberOfKeys]) * 1000));
      }
      return current;
    }

    if (script.includes("redis.call('SISMEMBER'")) {
      const set = this.sets.get(key) || new Set();
      const studentId = String(args[numberOfKeys]);
      const capacity = Number(args[numberOfKeys + 1]);
      if (set.has(studentId)) return [0, set.size];
      if (set.size >= capacity) return [-1, set.size];
      set.add(studentId);
      this.sets.set(key, set);
      return [1, set.size];
    }

    throw new Error('Unsupported Lua script in FakeRedis');
  }

  isExpired(key) {
    const expiresAt = this.expiries.get(key);
    if (expiresAt !== undefined && this.clock() >= expiresAt) {
      this.values.delete(key);
      this.expiries.delete(key);
      return true;
    }
    return false;
  }
}
