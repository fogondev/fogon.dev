export interface Config {
  databaseUrl: string;
  port: number;
  webOrigin: string;
  rateLimitMax: number;
  rateLimitWindowMs: number;
}

function positiveInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }
  return {
    databaseUrl,
    port: positiveInt(env, 'PORT', 8080),
    webOrigin: env.WEB_ORIGIN || 'http://localhost:4321',
    rateLimitMax: positiveInt(env, 'RATE_LIMIT_MAX', 5),
    rateLimitWindowMs: positiveInt(env, 'RATE_LIMIT_WINDOW_MS', 60000),
  };
}
