import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: resolve(repositoryRoot, '.env') });

const databaseUrl = process.env.DATABASE_URL_TEST;
const redisUrl = process.env.REDIS_URL_TEST;

if (!databaseUrl) {
  throw new Error('DATABASE_URL_TEST is required for integration tests.');
}
if (!redisUrl) {
  throw new Error('REDIS_URL_TEST is required for integration tests.');
}

const databaseName = new URL(databaseUrl).pathname.replace(/^\//, '').toLowerCase();
const redisDatabase = new URL(redisUrl).pathname.replace(/^\//, '');
if (!databaseName.endsWith('_test')) {
  throw new Error('DATABASE_URL_TEST must target a database whose name ends with "_test".');
}
if (!/^\d+$/.test(redisDatabase) || redisDatabase === '0') {
  throw new Error('REDIS_URL_TEST must target a non-default Redis database index.');
}

process.env.DATABASE_URL = databaseUrl;
process.env.REDIS_URL = redisUrl;
process.env.NODE_ENV = 'test';
