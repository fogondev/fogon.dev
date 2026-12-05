import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const dbUser = process.env.POSTGRES_USER ?? 'fogon';
const dbName = process.env.POSTGRES_DB ?? 'fogon';

function compose(args: string[]): string {
  return execFileSync('docker', ['compose', ...args], { cwd: repoRoot, encoding: 'utf8' });
}

function queryDb(sql: string): string {
  return compose(['exec', '-T', 'db', 'psql', '-U', dbUser, '-d', dbName, '-tA', '-c', sql]).trim();
}

test('AC1: all services are healthy and / returns 200', async ({ request }) => {
  const lines = compose(['ps', '--format', 'json'])
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as { Service: string; Health: string });
  expect(lines.map((l) => l.Service).sort()).toEqual(['api', 'db', 'web']);
  for (const svc of lines) expect(svc.Health, svc.Service).toBe('healthy');
  expect((await request.get('/')).status()).toBe(200);
});

test('AC2: header, hero and form are present', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Devlog' })).toHaveAttribute('href', '/devlog');
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/fogondev',
  );
  await expect(page.getByRole('link', { name: 'Join the waitlist' })).toHaveAttribute('href', '#waitlist');
  await expect(page.getByRole('heading', { level: 1, name: 'Fogón' })).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('"Join the waitlist" link focuses the email input', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Join the waitlist' })).toBeEnabled();
  await page.getByRole('link', { name: 'Join the waitlist' }).click();
  await expect(page.getByLabel('Email')).toBeFocused();
});

test('AC3: a new email shows the success message and is stored once, normalized', async ({ page }) => {
  const unique = randomUUID();
  const typed = `  E2E-${unique}@Example.COM `;
  const stored = `e2e-${unique}@example.com`;
  await page.goto('/');
  await page.getByLabel('Email').fill(typed.trim());
  await page.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(page.getByRole('status')).toContainText("You're on the list");
  expect(queryDb(`SELECT count(*) FROM waitlist_signups WHERE email = '${stored}' AND source = 'hero'`)).toBe(
    '1',
  );
});

test('AC13: an address that passes the browser check but fails the server shows the error', async ({
  page,
}) => {
  await page.goto('/');
  const input = page.getByLabel('Email');
  await input.fill('ada@example');
  await page.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(page.getByText('Please enter a valid email address.')).toBeVisible();
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toHaveValue('ada@example');
  await expect(page.getByRole('button', { name: 'Join the waitlist' })).toBeEnabled();
});

test('serves a strict CSP and no inline scripts or styles', async ({ request }) => {
  const res = await request.get('/');
  const csp = res.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain('connect-src');
  expect(csp).not.toContain('unsafe-inline');
  const html = await res.text();
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
  expect(html).not.toMatch(/<style[\s>]/i);
  expect(html).not.toMatch(/\sstyle="/i);
});

test('N3: the form posts (not GETs) when submitted without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('form[data-waitlist]')).toHaveAttribute('method', 'post');
  await expect(page.getByRole('button', { name: 'Join the waitlist' })).toBeDisabled();
  await context.close();
});
