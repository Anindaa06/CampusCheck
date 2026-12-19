import dotenv from 'dotenv';
import pg from 'pg';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const { Client } = pg;
const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const backendDirectory = resolve(scriptDirectory, '..');
const repositoryRoot = resolve(backendDirectory, '..');
dotenv.config({ path: resolve(repositoryRoot, '.env') });

const testDatabaseUrl = process.env.DATABASE_URL_TEST;
if (!testDatabaseUrl) {
  throw new Error('DATABASE_URL_TEST must be set in the environment or root .env file.');
}

const testUrl = new URL(testDatabaseUrl);
const databaseName = decodeURIComponent(testUrl.pathname.replace(/^\//, ''));
if (!databaseName.toLowerCase().endsWith('_test')) {
  throw new Error('Refusing to create or migrate a database whose name does not end with "_test".');
}

const adminUrl = new URL(testDatabaseUrl);
adminUrl.pathname = '/postgres';
const client = new Client({ connectionString: adminUrl.toString() });

try {
  await client.connect();
  const { rowCount } = await client.query(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    [databaseName],
  );
  if (rowCount === 0) {
    const quotedName = `"${databaseName.replaceAll('"', '""')}"`;
    await client.query(`CREATE DATABASE ${quotedName}`);
    console.info(`Created PostgreSQL test database ${databaseName}.`);
  } else {
    console.info(`PostgreSQL test database ${databaseName} already exists.`);
  }
} finally {
  await client.end();
}

const migration = spawnSync(process.execPath, [resolve(scriptDirectory, 'migrate.js')], {
  cwd: backendDirectory,
  env: { ...process.env, DATABASE_URL: testDatabaseUrl },
  stdio: 'inherit',
});

if (migration.error) throw migration.error;
if (migration.status !== 0) process.exitCode = migration.status ?? 1;
