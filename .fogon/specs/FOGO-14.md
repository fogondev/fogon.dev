# FOGO-14 — Waitlist signup

- Scope: `.fogon/scope.md` S1 (header and hero only), S2, S4, S5
- Stack: `.fogon/adr/0001-stack.md` (**proposed**, awaiting the human's choice)
- Contract: `.fogon/contracts/waitlist.yaml` (v1.0.0)
- Status: **on hold until ADR 0001 is accepted.** The CISO approved the design (`.fogon/reviews/FOGO-14-design.md`) and the findings still apply. The web-tier details below are written for ADR option B (Astro). If another option is chosen, the sections marked _(stack-dependent)_ are rewritten before handoff.

## Problem

A visitor who lands on fogon.dev has no way to hear when Fogón launches. We need the first screen of the landing page with a waitlist form, an API that stores the email once, and a local deployment that runs it all with `docker compose up`. This is also the first feature, so it lays down the repo layout, the services and the database that later features (devlog, other landing sections) build on.

## Scope

- Repo layout from ADR 0001: `api/`, `web/`, `e2e/`, `compose.yaml`, `.env.example`.
- **Web:** landing page at `/` with the header and the hero (S1 items 1 and 2), including a reusable waitlist form component.
- **API:** `POST /api/waitlist` and `GET /healthz` exactly as in the contract.
- **Database:** `waitlist_signups` table and the migration runner.
- **Local deployment:** `compose.yaml` with `db`, `api`, `web`, healthchecks, migrations on API startup.
- Tests for all of the above (see Test plan).

## Non-goals

Other landing sections (brigade thread, Why Fogón, recipe, devlog, FAQ, closing CTA, footer), devlog API and pages, accounts, admin panel, analytics, sending email (no confirmation, no double opt-in), unsubscribe, production deploy, reverse proxy, i18n, CI workflow files (DevOps owns those, see Handoff notes). The header "Devlog" link points to `/devlog`, which may 404 until the devlog feature lands.

## Behavior

### Web — landing (`/`)

_(stack-dependent)_ The page is rendered on the server by the web framework from ADR 0001. It can be read without JavaScript, but the form needs JavaScript in Phase 1 (see Form below).

**Header**
- Logo: a flame mark plus the word "Fogón", linking to `/`. The mark is an original SVG made for this project.
- Links: "Devlog" → `/devlog`; "GitHub" → `https://github.com/fogondev` (opens in the same tab, `rel="noopener"` if `target` is ever added).
- Button "Join the waitlist": an anchor to `#waitlist` that scrolls to the hero form and moves focus to its email input.

**Hero** (`<section id="waitlist">`)
- `<h1>`: "Fogón".
- Tagline (one line): "An open source software kitchen."
- Subhead (one or two sentences): "A brigade of AI agents — Chief of Staff, Architect, Developer, DevOps and CISO — that turns an issue into a reviewed pull request. Join the waitlist to hear when it opens."
- The waitlist form with `source="hero"`.

Copy may be polished by the Developer as long as the meaning and the h1 stay the same; E2E tests target roles and the h1, not exact subhead text.

**Waitlist form component** (`WaitlistForm`, prop `source: "hero" | "footer"`, required)
- One `<input type="email" name="email" autocomplete="email" required maxlength="320">` with a visible `<label>` ("Email"), and a submit button "Join the waitlist".
- On submit the client script: prevents default, disables the button, sends `POST {PUBLIC_API_URL}/api/waitlist` with `Content-Type: application/json` and body `{ "email": <input value>, "source": <prop> }`, then:
  - `200` → replaces the form with the success message "You're on the list. We'll email you when Fogón opens." in an element with `role="status"`.
  - `400` with `error: invalid_email` or `invalid_request` → shows "Please enter a valid email address." next to the input, sets `aria-invalid="true"`, links it with `aria-describedby`, keeps the typed value, re-enables the button.
  - `429` → shows "Too many attempts. Please try again in a minute." and re-enables the button.
  - Any other status or a network error → shows "Something went wrong. Please try again." and re-enables the button.
- The browser's native `type=email` check may block obviously invalid input before the request; the server check is the authority.
- Several forms can exist on one page (hero now, footer later); element ids must be unique per instance.
- The client never inserts server-provided strings as HTML (use `textContent`); messages are fixed strings in the component.

**Visual direction** (S1, applied to header and hero only)
- Dark base, one saturated accent, depth from contrast not shadows, pill buttons, rounded cards 16–24 px, 4 px spacing base, max content width ~1200 px.
- Starting tokens (CSS custom properties, the Developer may tune values while keeping the roles):
  `--coal-950 #0d0b0a` (page), `--coal-900 #171311` (surfaces), `--ash-100 #f4eee9` (text), `--ash-400 #a89c94` (muted text), `--ember-500 #ff6a1a` (primary accent, buttons), `--flame-600 #e0301e` (hover/active, errors), `--focus #ffb37a` (focus ring).
- Body text on background and button text on accent must meet WCAG AA contrast (4.5:1).
- Display headlines bold, uppercase, tight line height.
- Fonts: open-licensed (SIL OFL) and self-hosted from `web/public/fonts/` — e.g. "Archivo Black" or "Anton" for display, "Inter" for text. No requests to third-party font CDNs. License files ship next to the font files.
- Not allowed: openbot.run code or assets, Discord fonts, colors (Blurple) or illustrations.

### API — `POST /api/waitlist`

Contract: `.fogon/contracts/waitlist.yaml`. Processing order:

1. **CORS.** Allowed origin is exactly `WEB_ORIGIN` (default `http://localhost:4321`); allowed method `POST`, allowed header `Content-Type`; no credentials. Requests with another `Origin` get no CORS headers (the browser blocks them). Preflight `OPTIONS` is answered with 204 and is not counted by the rate limit.
2. **Rate limit.** Keyed by the TCP peer address (`request.socket.remoteAddress`); `X-Forwarded-For` is ignored (`trustProxy: false`, see ADR 0001). Default 5 requests per 60 s per IP, set by `RATE_LIMIT_MAX` and `RATE_LIMIT_WINDOW_MS`. Applies to `POST /api/waitlist` only; counts every POST, successful or not. Over the limit → `429` with `Retry-After` and `{ "error": "rate_limited", ... }`.
3. **Content type and size.** Not `application/json` → `415`. Body over 1 KiB (`bodyLimit: 1024`) → `413`. Malformed JSON → `400 invalid_request`.
4. **Shape.** JSON schema from the contract: object, `email` required string (1–320 chars), optional `source` in `[hero, footer]` defaulting to `hero`, no other properties. Violation → `400 invalid_request`.
5. **Normalize.** `email = email.trim().toLowerCase()`.
6. **Validate.** Normalized email must be ≤ 254 characters and match
   `^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$`
   (the WHATWG HTML email rule, lowercase, plus at least one dot in the domain), and the local part must be ≤ 64 characters. Failure → `400 invalid_email`. The validator is a pure function (`normalizeEmail`, `isValidEmail`) with unit tests.
7. **Store.** `INSERT INTO waitlist_signups (email, source) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING` — parameterized, never string-built. An existing row is not updated (its first `source` and `created_at` are kept).
8. **Respond** `200 { "status": "ok" }` whether a row was inserted or not. The response time must not depend on whether the email existed beyond normal query variance (one query on both paths, no extra branch).
9. **Errors.** Any unexpected error (including database down) → `500 { "error": "internal", ... }`, without stack traces or SQL in the body.

### API — `GET /healthz`

Runs `SELECT 1`; `200 { "status": "ok" }` or `503 { "status": "unavailable" }`. Not rate limited, no CORS headers needed. Used by the compose healthcheck.

### Logging

Fastify's JSON logger at `info`. Log method, route, status and duration. **Never log the email, the request body or the full `DATABASE_URL`.** Client IP may be logged for rate-limit events only.

### Configuration (API environment)

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | none (required) | `postgres://…`; the API exits with a clear error if missing |
| `PORT` | `8080` | |
| `WEB_ORIGIN` | `http://localhost:4321` | Exact CORS origin |
| `RATE_LIMIT_MAX` | `5` | Requests per window per IP |
| `RATE_LIMIT_WINDOW_MS` | `60000` | |

Web _(stack-dependent)_: `PUBLIC_API_URL` (default `http://localhost:8080`), plus `PORT` and `HOST` for the web server (`4321`, `0.0.0.0` inside the container).

### New production dependencies (approval requested with ADR 0001)

These are runtime dependencies only. Development tools (TypeScript, ESLint, Prettier, Vitest, Playwright, type packages) are excluded.

**Shared by every option (API and database):**

| Package | Why |
| --- | --- |
| `fastify` | HTTP framework for the API, with built-in JSON-schema validation and body limits |
| `@fastify/rate-limit` | Per-IP rate limit on `POST /api/waitlist` (S2) |
| `@fastify/cors` | Exact-origin CORS (options A with a cross-origin call, and B) |
| `pg` | PostgreSQL driver with parameterized queries |
| `node-pg-migrate` | SQL migrations, run at API startup (S4) |

**Web tier, depending on the option chosen:**

| Option | Packages | Why |
| --- | --- | --- |
| A: Next.js + Fastify | `next`, `react`, `react-dom` | Web framework and its React runtime |
| B: Astro + Fastify | `astro`, `@astrojs/node` | Web framework and its Node server adapter |
| C: Next.js full stack | `next`, `react`, `react-dom`, `zod`, `rate-limiter-flexible` (replace the Fastify packages) | Framework, plus validation and rate limiting that route handlers lack |

Base images: `node:24` slim and `postgres:18`, pinned by digest (CISO N7).

## Data model

Migration `api/migrations/<timestamp>_create-waitlist-signups.sql` (node-pg-migrate SQL format):

```sql
CREATE TABLE waitlist_signups (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text        NOT NULL,
  source      text        NOT NULL DEFAULT 'hero',
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT waitlist_signups_email_key UNIQUE (email),
  CONSTRAINT waitlist_signups_email_lower CHECK (email = lower(email)),
  CONSTRAINT waitlist_signups_email_len CHECK (char_length(email) <= 254),
  CONSTRAINT waitlist_signups_source_fmt CHECK (source ~ '^[a-z][a-z0-9_-]{0,31}$')
);
```

- Uniqueness relies on normalization in the API plus the lowercase check in the DB, so `A@x.io` and `a@x.io` cannot both exist.
- `source` is free-format in the DB (bounded by the check) so adding `footer` or another section needs only a contract change, not a migration; the API enum is the allowlist.
- Migrations run in the API container at startup (`node-pg-migrate up` programmatically) before the server listens; if they fail the process exits non-zero and compose restarts it. Migrations are forward-only and idempotent through node-pg-migrate's `pgmigrations` table.

## Local deployment (`compose.yaml`)

| Service | Image | Port | Healthcheck | Depends on |
| --- | --- | --- | --- | --- |
| `db` | `postgres:18` (pinned by digest by DevOps) | not published to host | `pg_isready -U $POSTGRES_USER -d $POSTGRES_DB` | — |
| `api` | built from `api/Dockerfile` | `8080:8080` | HTTP `GET /healthz` returns 200 | `db: service_healthy` |
| `web` | built from `web/Dockerfile` | `4321:4321` | HTTP `GET /` returns 200 | `api: service_healthy` |

- Credentials come from `.env` (gitignored). `.env.example` is committed with placeholder values only; compose uses `${POSTGRES_PASSWORD:?}` so it fails fast when unset. No secret is baked into an image or committed.
- `db` data in a named volume. `db` is reachable only on the compose network.
- `api` and `web` run as a non-root user, `restart: unless-stopped`.
- Healthchecks must not need tools absent from the image (use `node -e` with `fetch` or a tiny script, not `curl` if the image lacks it).

## Acceptance criteria

Each line maps to at least one test (U = unit, I = integration, E = E2E).

1. AC1 (E) After `docker compose up` with a valid `.env`, all three services report `healthy` and `GET http://localhost:4321/` returns 200.
2. AC2 (E) The landing page shows a header with links named "Devlog" (`/devlog`) and "GitHub" (`https://github.com/fogondev`), a "Join the waitlist" link to `#waitlist`, an `h1` "Fogón" and an email field labelled "Email".
3. AC3 (E) Submitting a new valid email shows the success message in a `role="status"` element, and exactly one row with that normalized email and `source = 'hero'` exists in `waitlist_signups`.
4. AC4 (I) `POST /api/waitlist {"email":"  Ada@Example.COM "}` returns 200 `{"status":"ok"}` and stores `ada@example.com` with `source = 'hero'`, a UUID `id` and a non-null `created_at`.
5. AC5 (I) Posting the same email twice (any casing/whitespace) returns byte-identical 200 bodies both times, and the table holds exactly one row for it whose `source` is the first one sent.
6. AC6 (U, I) Invalid emails — `""`, `"   "`, `"ada"`, `"ada@"`, `"@example.com"`, `"ada@example"`, `"ada@@example.com"`, `"ada example@x.io"`, `"ada@-x.io"`, a 65-char local part, a 255-char address — return 400 `invalid_email` (or `invalid_request` for the empty string, rejected by `minLength`) and store nothing.
7. AC7 (I) Body with an unknown property, missing `email`, non-string `email`, or `source: "admin"` returns 400 `invalid_request`; non-JSON content type returns 415; a body over 1 KiB returns 413. Nothing is stored.
8. AC8 (I) With `RATE_LIMIT_MAX=5`, the 6th POST within the window from one IP returns 429 with a `Retry-After` header and `error: rate_limited`; a request after the window succeeds. Requests with different `X-Forwarded-For` values from the same peer share one bucket.
9. AC9 (I) A request with `Origin: http://localhost:4321` gets `Access-Control-Allow-Origin: http://localhost:4321`; a request with `Origin: https://evil.example` gets no `Access-Control-Allow-Origin` header.
10. AC10 (I) `GET /healthz` returns 200 `{"status":"ok"}` with the database up and 503 `{"status":"unavailable"}` when the pool cannot connect.
11. AC11 (I) When the insert fails unexpectedly, the API returns 500 `{"error":"internal",...}` and the body contains no SQL, stack trace or email.
12. AC12 (I) Captured API logs for a successful and a failed signup do not contain the submitted email.
13. AC13 (E) Submitting an invalid email that passes the browser check (e.g. `ada@example`) shows "Please enter a valid email address." and the input has `aria-invalid="true"`.
14. AC14 (I) Migrations apply on an empty database at startup, and starting the API a second time applies nothing and succeeds.
15. AC15 (CI) ESLint and Prettier pass for `api/`, `web/` and `e2e/`; Vitest and Playwright suites pass; gitleaks, semgrep and trivy (fs and both images) report no HIGH/CRITICAL findings.

## Error cases

| Case | Result |
| --- | --- |
| Invalid email after normalization | 400 `invalid_email`, nothing stored |
| Bad shape / unknown fields / bad `source` / malformed JSON | 400 `invalid_request` |
| Wrong content type | 415 `unsupported_media_type` |
| Body > 1 KiB | 413 `payload_too_large` |
| Rate limit exceeded | 429 `rate_limited` + `Retry-After` |
| Duplicate email | 200 `{status: ok}`, no new row (not an error) |
| Database unavailable during signup | 500 `internal`; `/healthz` 503; compose marks api unhealthy |
| Missing `DATABASE_URL` / migration failure | API exits non-zero at startup with a clear log line (no secret printed) |
| Network error in browser | Generic retry message, form stays usable |

## Security notes (for the CISO threat model)

- **Inputs:** `email` and `source` in the JSON body; `Content-Type`; `Origin`; the TCP peer address. No path or query parameters. No cookies, no auth.
- **Trust boundaries:** browser → API (public, untrusted); API → Postgres (compose network only, DB port not published); web server → browser (static copy plus one client script).
- **Secrets:** `POSTGRES_PASSWORD` / `DATABASE_URL` only, from `.env` (gitignored) via compose; `.env.example` holds placeholders. No API keys.
- **Personal data:** emails are PII. Stored only in Postgres; never logged, never returned. No enumeration: identical 200 for new and existing emails, single-query path on both.
- **Abuse:** per-IP rate limit (in-memory, resets on restart, one instance — accepted for local Phase 1); 1 KiB body limit; length limits in schema and DB. No CAPTCHA in Phase 1 (non-goal; revisit before a public deploy).
- **Injection:** parameterized SQL only; client renders messages with `textContent`.
- **CORS:** exact single origin, no credentials.
- **Web headers:** the Astro server sets `Content-Security-Policy` with `default-src 'self'; connect-src 'self' <PUBLIC_API_URL>; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`, plus `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. The API sets `X-Content-Type-Options: nosniff`. (Inline scripts are bundled by Astro into files so `script-src 'self'` holds; if Astro inlines a small script, use a hash, not `'unsafe-inline'`.)
- **Containers:** non-root, no secrets in images, DB not published to the host.
- **Known accepted risks for Phase 1:** no bot protection beyond rate limit; rate-limit state not shared or persisted; HTTP only (local).

## Test plan

- **Unit (Vitest, `api/`):** `normalizeEmail`, `isValidEmail` with the AC6 table plus valid cases (`a@b.co`, `first.last+tag@sub.example.org`, uppercase input); config parsing (defaults, missing `DATABASE_URL`).
- **Unit (Vitest, `web/`):** form client logic — maps each response status to the right message and ARIA state (fetch mocked).
- **Integration (Vitest, `api/`):** Fastify app built with `buildApp(config)` and exercised with `app.inject()` against a real Postgres (`DATABASE_URL` from env; CI provides a Postgres service container). Each test runs migrations once and truncates `waitlist_signups` between tests. Covers AC4–AC12, AC14. Rate-limit tests set a small window via config. DB-failure tests point the pool at a closed port or stub the query.
- **E2E (Playwright, `e2e/`):** runs against `docker compose up --wait`; covers AC1–AC3 and AC13. AC3 verifies the row through `docker compose exec db psql` (or a test-only DB connection from the runner), using a unique email per run. The rate limit must not break E2E: E2E uses `RATE_LIMIT_MAX` large enough or unique runs.
- **Static/CI (DevOps):** ESLint + Prettier, `tsc --noEmit`, gitleaks, semgrep, trivy fs + image scans (AC15).

## Handoff notes

- The CISO design findings N1–N4 and N6–N7 (`.fogon/reviews/FOGO-14-design.md`) are implementation requirements for whichever stack is chosen.

- One developer task in one repo: web, API and compose are verified end to end by the same E2E, so this is not split into sub-issues (follows the step instructions and the "slice by behavior" rule).
- DevOps adds the lint/test/E2E CI jobs next to `.github/workflows/security.yml` during `integration`.
