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

const faqItems = [
  {
    q: 'Is Fogón open source?',
    a: 'Yes. The code is on GitHub (github.com/fogondev) under the MIT or Apache 2.0 license, your choice.',
  },
  {
    q: 'What does Fogón do?',
    a: 'It runs a brigade of AI agents, Chief of Staff, Architect, Developer, DevOps, QA and CISO, that turns a product definition into reviewed pull requests. A human always makes the final review and merge.',
  },
  { q: 'Which AI providers does it support?', a: 'Claude Code today. More providers come later.' },
  {
    q: 'Where does it run?',
    a: 'On your own machine. Each agent works in an isolated sandbox, and your code stays with you.',
  },
  { q: 'Is it free?', a: 'The local version is free and complete.' },
  {
    q: 'Can I use it today?',
    a: 'Not yet: Fogón is in early development. Join the waitlist to hear when it is ready.',
  },
  {
    q: 'How do I follow progress?',
    a: 'Read the devlog and star fogondev/fogon on GitHub; every release is announced there.',
  },
] as const;

test('FAQ AC1: a FAQ region with an h2 sits in main after the hero', async ({ page }) => {
  await page.goto('/');
  const faq = page.getByRole('region', { name: 'FAQ' });
  await expect(faq.getByRole('heading', { level: 2, name: 'FAQ', exact: true })).toBeVisible();
  await expect(page.locator('main > #faq')).toHaveCount(1);
  const after = await page.evaluate(() => {
    const hero = document.querySelector('#waitlist');
    const faqEl = document.querySelector('#faq');
    return !!hero && !!faqEl && !!(hero.compareDocumentPosition(faqEl) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(after).toBe(true);
});

test('FAQ AC2: seven questions, exact text, in order', async ({ page }) => {
  await page.goto('/');
  const texts = await page.locator('#faq summary').allTextContents();
  expect(texts.map((t) => t.trim())).toEqual(faqItems.map((i) => i.q));
});

test('FAQ AC3: all answers are hidden by default', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#faq details[open]')).toHaveCount(0);
  for (const item of faqItems) await expect(page.getByText(item.a, { exact: true })).toBeHidden();
});

test('FAQ AC4: opening a question shows its own answer', async ({ page }) => {
  await page.goto('/');
  for (const [i, item] of faqItems.entries()) {
    await page.locator('#faq summary').nth(i).click();
    await expect(page.getByText(item.a, { exact: true })).toBeVisible();
    const next = faqItems[i + 1];
    if (next) await expect(page.getByText(next.a, { exact: true })).toBeHidden();
  }
});

test('FAQ AC5: keyboard toggles and Tab reaches the first question', async ({ page }) => {
  await page.goto('/');
  const faq = page.getByRole('region', { name: 'FAQ' });
  const submit = page.getByRole('button', { name: 'Join the waitlist' });
  await expect(submit).toBeEnabled();
  await submit.focus();
  await page.keyboard.press('Tab');
  // Playwright has no implicit ARIA role for <summary>, so locate it by element and text.
  await expect(faq.locator('summary', { hasText: faqItems[0].q })).toBeFocused();
  for (const item of [faqItems[0], faqItems[5]]) {
    await faq.locator('summary', { hasText: item.q }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(item.a, { exact: true })).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.getByText(item.a, { exact: true })).toBeHidden();
  }
});

test('FAQ AC6: works without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'FAQ' })).toBeVisible();
  await page.locator('#faq summary').first().click();
  await expect(page.getByText(faqItems[0].a, { exact: true })).toBeVisible();
  await context.close();
});

test('FAQ AC7: the FAQ markup has no scripts, inline styles or handlers', async ({ page }) => {
  await page.goto('/');
  const html = await page.locator('#faq').innerHTML();
  expect(html).not.toMatch(/<script|\sstyle=|\son[a-z]+=/i);
});

test('FAQ AC10: no horizontal scroll at 375px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(375);
});
