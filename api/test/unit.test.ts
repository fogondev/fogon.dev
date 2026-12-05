import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { isValidEmail, normalizeEmail } from '../src/email.js';

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Ada@Example.COM \n')).toBe('ada@example.com');
  });
});

describe('isValidEmail', () => {
  it.each(['a@b.co', 'first.last+tag@sub.example.org', "o'brien@example.io", 'a@x-y.io'])(
    'accepts %s',
    (email) => {
      expect(isValidEmail(email)).toBe(true);
    },
  );

  it('accepts a 64-char local part and rejects 65', () => {
    expect(isValidEmail(`${'a'.repeat(64)}@example.com`)).toBe(true);
    expect(isValidEmail(`${'a'.repeat(65)}@example.com`)).toBe(false);
  });

  it('rejects a 255-char address and accepts a 254-char one', () => {
    const make = (lastLabel: number) =>
      `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(lastLabel)}.co`;
    expect(make(58)).toHaveLength(254);
    expect(isValidEmail(make(58))).toBe(true);
    expect(make(59)).toHaveLength(255);
    expect(isValidEmail(make(59))).toBe(false);
  });

  it.each([
    '',
    '   ',
    'ada',
    'ada@',
    '@example.com',
    'ada@example',
    'ada@@example.com',
    'ada example@x.io',
    'ada@-x.io',
    'ada@x-.io',
    'ada@x..io',
    'ada@.io',
    'ada@x.io.',
  ])('rejects %j', (email) => {
    expect(isValidEmail(email)).toBe(false);
  });
});

describe('loadConfig', () => {
  it('applies defaults', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://x' });
    expect(c).toEqual({
      databaseUrl: 'postgres://x',
      port: 8080,
      webOrigin: 'http://localhost:4321',
      rateLimitMax: 5,
      rateLimitWindowMs: 60000,
    });
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL is required');
  });

  it('reads overrides and rejects bad numbers', () => {
    const c = loadConfig({
      DATABASE_URL: 'postgres://x',
      PORT: '9000',
      WEB_ORIGIN: 'https://fogon.dev',
      RATE_LIMIT_MAX: '10',
      RATE_LIMIT_WINDOW_MS: '1000',
    });
    expect(c.port).toBe(9000);
    expect(c.webOrigin).toBe('https://fogon.dev');
    expect(c.rateLimitMax).toBe(10);
    expect(() => loadConfig({ DATABASE_URL: 'x', RATE_LIMIT_MAX: '0' })).toThrow('RATE_LIMIT_MAX');
  });
});
