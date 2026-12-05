import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyServerOptions } from 'fastify';
import pg from 'pg';
import type { Config } from './config.js';
import { isValidEmail, normalizeEmail } from './email.js';

type ErrorCode =
  | 'invalid_request'
  | 'invalid_email'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'rate_limited'
  | 'not_found'
  | 'internal';

const MESSAGES: Record<ErrorCode, string> = {
  invalid_request: 'Request body is invalid.',
  invalid_email: 'Please enter a valid email address.',
  payload_too_large: 'Request body is too large.',
  unsupported_media_type: 'Content-Type must be application/json.',
  rate_limited: 'Too many requests. Please try again later.',
  not_found: 'Not found.',
  internal: 'Something went wrong. Please try again later.',
};

function errorBody(code: ErrorCode): { error: ErrorCode; message: string } {
  return { error: code, message: MESSAGES[code] };
}

const waitlistBodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['email'],
  properties: {
    email: { type: 'string', minLength: 1, maxLength: 320 },
    source: { type: 'string', enum: ['hero', 'footer'], default: 'hero' },
  },
} as const;

interface WaitlistBody {
  email: string;
  source: 'hero' | 'footer';
}

export interface BuildAppOptions {
  /** Existing pool; if omitted one is created from `config.databaseUrl` and closed with the app. */
  pool?: pg.Pool;
  logger?: FastifyServerOptions['logger'];
}

/** Maps any error to the contract error code. Never inspects or logs the request body. */
function classify(err: FastifyError): { status: number; code: ErrorCode } {
  switch (err.code) {
    case 'FST_ERR_CTP_INVALID_MEDIA_TYPE':
      return { status: 415, code: 'unsupported_media_type' };
    case 'FST_ERR_CTP_BODY_TOO_LARGE':
      return { status: 413, code: 'payload_too_large' };
    case 'FST_ERR_CTP_INVALID_JSON_BODY':
    case 'FST_ERR_CTP_EMPTY_JSON_BODY':
    case 'FST_ERR_CTP_INVALID_CONTENT_LENGTH':
      return { status: 400, code: 'invalid_request' };
    default:
  }
  if (err.validation) return { status: 400, code: 'invalid_request' };
  if (err.statusCode === 429) return { status: 429, code: 'rate_limited' };
  return { status: 500, code: 'internal' };
}

export async function buildApp(config: Config, options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const ownsPool = !options.pool;
  const pool =
    options.pool ??
    new pg.Pool({ connectionString: config.databaseUrl, max: 5, connectionTimeoutMillis: 2000 });
  // An idle client error must not crash the process; /healthz reports the outage.
  if (ownsPool) pool.on('error', () => {});

  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: 1024,
    trustProxy: false,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false, useDefaults: true } },
  });

  if (ownsPool) app.addHook('onClose', async () => pool.end());

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
  });

  await app.register(cors, {
    origin: [config.webOrigin],
    methods: ['POST'],
    allowedHeaders: ['Content-Type'],
    credentials: false,
  });

  await app.register(rateLimit, {
    global: false,
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindowMs,
    // Key on the TCP peer only; X-Forwarded-For is never trusted.
    keyGenerator: (request) => request.socket.remoteAddress ?? 'unknown',
    errorResponseBuilder: () => Object.assign(new Error(MESSAGES.rate_limited), { statusCode: 429 }),
  });

  app.setErrorHandler((err: FastifyError, request, reply) => {
    const { status, code } = classify(err);
    if (status === 500) {
      // Only the SQLSTATE (when present) is logged: pg error details can contain the row, i.e. the email.
      const sqlstate = typeof err.code === 'string' && /^[0-9A-Z]{5}$/.test(err.code) ? err.code : undefined;
      request.log.error({ sqlstate }, 'request failed');
    } else {
      request.log.warn({ code }, 'request rejected');
    }
    return reply.status(status).send(errorBody(code));
  });

  app.setNotFoundHandler((_request, reply) => reply.status(404).send(errorBody('not_found')));

  app.get('/healthz', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      return reply.status(503).send({ status: 'unavailable' });
    }
  });

  app.post<{ Body: WaitlistBody }>(
    '/api/waitlist',
    {
      schema: { body: waitlistBodySchema },
      config: { rateLimit: { max: config.rateLimitMax, timeWindow: config.rateLimitWindowMs } },
    },
    async (request, reply) => {
      const email = normalizeEmail(request.body.email);
      if (!isValidEmail(email)) {
        return reply.status(400).send(errorBody('invalid_email'));
      }
      await pool.query(
        'INSERT INTO waitlist_signups (email, source) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING',
        [email, request.body.source],
      );
      return { status: 'ok' };
    },
  );

  return app;
}
