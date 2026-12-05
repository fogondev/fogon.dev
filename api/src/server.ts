import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { runMigrations } from './migrate.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const applied = await runMigrations(config.databaseUrl);
  const app = await buildApp(config);
  app.log.info({ applied }, 'migrations applied');

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      void app.close().then(() => process.exit(0));
    });
  }

  await app.listen({ port: config.port, host: '0.0.0.0' });
}

main().catch((err: unknown) => {
  // Print the message only: it never contains DATABASE_URL.
  const message = err instanceof Error ? err.message : 'unknown error';
  console.error(`startup failed: ${message}`);
  process.exit(1);
});
