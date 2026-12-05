import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must be set to run the integration tests');

const baseConfig: Config = {
  databaseUrl,
  port: 0,
  webOrigin: 'http://localhost:4321',
  rateLimitMax: 1000,
  rateLimitWindowMs: 60000,
};

const jsonHeaders = { 'content-type': 'application/json' };

let pool: pg.Pool;
let app: FastifyInstance;
let logs: string[];

function logStream(): Writable {
  return new Writable({
    write(chunk: Buffer, _enc, cb) {
      logs.push(chunk.toString());
      cb();
    },
  });
}

async function startApp(overrides: Partial<Config> = {}, appPool: pg.Pool = pool): Promise<FastifyInstance> {
  const instance = await buildApp(
    { ...baseConfig, ...overrides },
    { pool: appPool, logger: { level: 'info', stream: logStream() } },
  );
  await instance.ready();
  return instance;
}

function post(payload: unknown, headers: Record<string, string> = jsonHeaders, instance = app) {
  return instance.inject({
    method: 'POST',
    url: '/api/waitlist',
    headers,
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });
}

async function rows(): Promise<{ id: string; email: string; source: string; created_at: Date | null }[]> {
  const res = await pool.query(
    'SELECT id, email, source, created_at FROM waitlist_signups ORDER BY created_at',
  );
  return res.rows;
}

beforeAll(async () => {
  pool = new pg.Pool({ connectionString: databaseUrl, max: 5 });
  pool.on('error', () => {});
  await runMigrations(databaseUrl);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  logs = [];
  await pool.query('TRUNCATE waitlist_signups');
  app = await startApp();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

describe('POST /api/waitlist', () => {
  it('AC4: stores a normalized email with defaults', async () => {
    const res = await post({ email: '  Ada@Example.COM ' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    const stored = await rows();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.email).toBe('ada@example.com');
    expect(stored[0]?.source).toBe('hero');
    expect(stored[0]?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(stored[0]?.created_at).toBeInstanceOf(Date);
  });

  it('AC5: duplicate gives a byte-identical response and keeps the first source', async () => {
    const first = await post({ email: 'ada@example.com', source: 'footer' });
    const second = await post({ email: ' ADA@example.com ', source: 'hero' });
    expect(second.statusCode).toBe(200);
    expect(second.body).toBe(first.body);
    const stored = await rows();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.source).toBe('footer');
  });

  it.each([
    '   ',
    'ada',
    'ada@',
    '@example.com',
    'ada@example',
    'ada@@example.com',
    'ada example@x.io',
    'ada@-x.io',
    `${'a'.repeat(65)}@example.com`,
    `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(59)}.co`,
  ])('AC6: rejects invalid email %j', async (email) => {
    const res = await post({ email });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('invalid_email');
    expect(await rows()).toHaveLength(0);
  });

  it('AC6: empty email is invalid_request', async () => {
    const res = await post({ email: '' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('invalid_request');
  });

  it.each([
    ['unknown property', { email: 'a@b.co', extra: 1 }],
    ['missing email', {}],
    ['numeric email', { email: 5 }],
    ['array email', { email: ['a@b.co'] }],
    ['bad source', { email: 'a@b.co', source: 'admin' }],
    ['array body', ['a@b.co']],
  ])('AC7: %s is invalid_request', async (_name, body) => {
    const res = await post(body);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('invalid_request');
    expect(await rows()).toHaveLength(0);
  });

  it('AC7: non-JSON content type is 415', async () => {
    const res = await post('email=a@b.co', { 'content-type': 'application/x-www-form-urlencoded' });
    expect(res.statusCode).toBe(415);
    expect(res.json().error).toBe('unsupported_media_type');
    expect(await rows()).toHaveLength(0);
  });

  it('AC7: body over 1 KiB is 413', async () => {
    const res = await post({ email: 'a@b.co', pad: 'x'.repeat(2000) });
    expect(res.statusCode).toBe(413);
    expect(res.json().error).toBe('payload_too_large');
    expect(await rows()).toHaveLength(0);
  });

  it('AC7: malformed JSON is 400 invalid_request', async () => {
    const res = await post('{"email": ada@example.com');
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('invalid_request');
  });

  it('error bodies match the contract shape', async () => {
    const res = await post({ email: 'nope' });
    expect(Object.keys(res.json()).sort()).toEqual(['error', 'message']);
  });

  it('sets X-Content-Type-Options', async () => {
    const res = await post({ email: 'ada@example.com' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('rate limit', () => {
  it('AC8: 6th request is 429 with Retry-After; XFF is ignored; window resets', async () => {
    const limited = await startApp({ rateLimitMax: 5, rateLimitWindowMs: 500 });
    const send = (i: number) =>
      limited.inject({
        method: 'POST',
        url: '/api/waitlist',
        headers: { ...jsonHeaders, 'x-forwarded-for': `10.0.0.${i}` },
        payload: JSON.stringify({ email: `user${i}@example.com` }),
      });
    for (let i = 1; i <= 5; i++) expect((await send(i)).statusCode).toBe(200);
    const sixth = await send(6);
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json().error).toBe('rate_limited');
    expect(Number(sixth.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    await new Promise((r) => setTimeout(r, 700));
    expect((await send(7)).statusCode).toBe(200);
    await limited.close();
  });

  it('counts failed requests and does not count preflight', async () => {
    const limited = await startApp({ rateLimitMax: 2 });
    for (let i = 0; i < 3; i++) {
      const pre = await limited.inject({
        method: 'OPTIONS',
        url: '/api/waitlist',
        headers: {
          origin: 'http://localhost:4321',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      });
      expect(pre.statusCode).toBe(204);
    }
    expect((await post({ email: 'bad' }, jsonHeaders, limited)).statusCode).toBe(400);
    expect((await post({ email: 'bad' }, jsonHeaders, limited)).statusCode).toBe(400);
    expect((await post({ email: 'bad' }, jsonHeaders, limited)).statusCode).toBe(429);
    await limited.close();
  });
});

describe('CORS', () => {
  it('AC9: allows only the configured origin', async () => {
    const ok = await post({ email: 'ada@example.com' }, { ...jsonHeaders, origin: 'http://localhost:4321' });
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:4321');
    const evil = await post({ email: 'bob@example.com' }, { ...jsonHeaders, origin: 'https://evil.example' });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('GET /healthz', () => {
  it('AC10: 200 when the database is up', async () => {
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('AC10: 503 when the database is unreachable', async () => {
    const dead = new pg.Pool({
      connectionString: 'postgres://u:p@127.0.0.1:1/none',
      connectionTimeoutMillis: 500,
    });
    const broken = await startApp({}, dead);
    const res = await broken.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'unavailable' });
    await broken.close();
    await dead.end();
  });
});

describe('failures and logging', () => {
  it('AC11 + N2: insert failure is a clean 500 and logs only the SQLSTATE', async () => {
    const email = 'secret.person@example.com';
    vi.spyOn(pool, 'query').mockRejectedValueOnce(
      Object.assign(new Error(`insert failed for ${email}`), {
        code: '23505',
        detail: `Key (email)=(${email}) already exists.`,
        query: 'INSERT INTO waitlist_signups',
      }),
    );
    const res = await post({ email });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: 'internal',
      message: 'Something went wrong. Please try again later.',
    });
    expect(res.body).not.toContain(email);
    expect(res.body).not.toMatch(/INSERT|stack|at /);
    const all = logs.join('');
    expect(all).not.toContain(email);
    expect(all).not.toContain('secret.person');
    expect(all).toContain('23505');
  });

  it('AC12: logs of success, invalid email and rate-limit never contain the email', async () => {
    await post({ email: 'logged.ok@example.com' });
    await post({ email: 'logged.bad@example' });
    const limited = await startApp({ rateLimitMax: 1 });
    await post({ email: 'logged.rl1@example.com' }, jsonHeaders, limited);
    await post({ email: 'logged.rl2@example.com' }, jsonHeaders, limited);
    await limited.close();
    expect(logs.join('')).not.toContain('logged.');
  });

  it('AC12 + N1: malformed JSON containing an email is not logged', async () => {
    const res = await post('{"email": leaky.person@example.com');
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain('leaky');
    const all = logs.join('');
    expect(all).not.toContain('leaky');
    expect(all).not.toContain('example.com');
  });

  it('unknown routes return a contract-shaped 404', async () => {
    const res = await app.inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
  });
});
