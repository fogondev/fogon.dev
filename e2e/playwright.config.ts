import { defineConfig } from '@playwright/test';

// The stack is started separately with `docker compose up --wait`.
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.WEB_URL ?? 'http://localhost:4321',
    trace: 'retain-on-failure',
  },
});
