import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must be set to run the integration tests');

describe('migrations', () => {
  let pool: pg.Pool;

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  });

  afterAll(async () => {
    await pool.end();
  });

  it('AC14: applies on an empty database and is a no-op the second time', async () => {
    await pool.query('DROP TABLE IF EXISTS waitlist_signups, pgmigrations');
    const first = await runMigrations(databaseUrl);
    expect(first).toHaveLength(1);
    const table = await pool.query("SELECT to_regclass('public.waitlist_signups') AS t");
    expect(table.rows[0].t).toBe('waitlist_signups');
    const second = await runMigrations(databaseUrl);
    expect(second).toEqual([]);
  });

  it('enforces lowercase email and source format in the database', async () => {
    await runMigrations(databaseUrl);
    await pool.query('TRUNCATE waitlist_signups');
    await expect(pool.query("INSERT INTO waitlist_signups (email) VALUES ('A@x.io')")).rejects.toThrow();
    await expect(
      pool.query("INSERT INTO waitlist_signups (email, source) VALUES ('a@x.io', 'Bad Source')"),
    ).rejects.toThrow();
  });
});
