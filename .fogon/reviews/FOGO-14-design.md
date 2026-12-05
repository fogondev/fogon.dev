# FOGO-14 — Design review (threat model)

- Gate: `design_review`
- Reviewer: CISO
- Date: 2026-12-05
- Inputs: `.fogon/specs/FOGO-14.md`, `.fogon/adr/0001-stack.md`, `.fogon/contracts/waitlist.yaml` (v1.0.0), `.fogon/scope.md` (commit `f5737fc`)
- Result: **approved**. No blocking findings. 9 non-blocking findings. I will check N1–N3 again at `security_review`.

## Assets

| Asset | Sensitivity |
| --- | --- |
| Waitlist emails (`waitlist_signups`) | PII. Confidential: their main value is that nobody can list them or confirm a single one. |
| `POSTGRES_PASSWORD` / `DATABASE_URL` | Secret. Full read and write on the PII store. |
| Integrity of the waitlist (no junk or flood rows) | Medium |
| Availability of the signup form | Low (local only in Phase 1) |
| Brand and licence hygiene of the web assets (fonts, logo) | Legal, low |

## Trust boundaries and entry points

1. **Browser → API (untrusted).** `POST /api/waitlist`: JSON body (`email`, `source`), `Content-Type`, `Origin`, TCP peer address. `GET /healthz`. `OPTIONS` preflight. No auth, no cookies, no path or query parameters.
2. **Browser → web (untrusted).** `GET /` plus static assets. The page renders only fixed copy, with no user input reflected.
3. **API → Postgres (compose network only).** Parameterized SQL. The DB port is not published.
4. **Operator → compose (`.env`).** Secrets come from a gitignored `.env`. `.gitignore` contains `.env` (checked).

## Threats and how the spec handles them

| # | Threat (STRIDE) | Handling in the spec | Verdict |
| --- | --- | --- | --- |
| T1 | **Enumeration** of registered emails (I) | Identical `200 {"status":"ok"}` for new and existing emails, a single `INSERT … ON CONFLICT DO NOTHING` on both paths, byte-identical bodies (AC5). There is no read endpoint. | Handled |
| T2 | **SQL injection** (T) | Parameterized query only (step 7). Shape is enforced by JSON schema with `additionalProperties: false`. | Handled |
| T3 | **XSS / HTML injection** through response messages (T) | The client uses `textContent` with fixed strings, and the API never echoes input. CSP is `script-src 'self'`, with no `'unsafe-inline'` (a hash if Astro inlines). | Handled |
| T4 | **Rate abuse / flooding** (D, T) | Per-IP limit of 5 requests per 60 s on every POST (AC8). Body limit is 1 KiB (413), with length limits in the schema and in DB `CHECK`s. No CAPTCHA, accepted for Phase 1. | Handled for local |
| T5 | **Rate-limit bypass** via `X-Forwarded-For` (S) | `trustProxy: false`, keyed on the socket address, with a test for this (AC8). The ADR requires a new ADR before any proxy is added. | Handled |
| T6 | **CSRF / cross-site abuse** (T) | No cookies or credentials. The CORS allowlist holds exactly one origin (AC9). A non-JSON content type returns 415, so a cross-site `text/plain` "simple request" or an HTML form post is refused (AC7). | Handled |
| T7 | **PII in logs or error bodies** (I) | The spec bans logging the email, the body and the full `DATABASE_URL`. The `Error` schema is fixed, and 500 responses carry no SQL or stack (AC11, AC12). | Handled in the spec. Two concrete leak paths are listed in N1 and N2. |
| T8 | **Secrets leakage** (I) | `.env` is gitignored, `.env.example` holds placeholders, `${POSTGRES_PASSWORD:?}` fails fast, no secrets are baked into images, gitleaks runs in CI. | Handled |
| T9 | **Container / DB exposure** (E, I) | Non-root `api` and `web`. The DB port is not published, and the DB is reachable only on the compose network. | Handled. Hardening in N4 and N5. |
| T10 | **Clickjacking / content sniffing** (T) | `frame-ancestors 'none'`, `nosniff`, a strict referrer policy. | Handled |
| T11 | **Email-format confusion / normalization collisions** (T) | Trim + lowercase. The regex is ASCII-only, so it rejects IDN and homoglyphs. A DB `CHECK (email = lower(email))` plus `UNIQUE` holds. Length limits are 254 overall and 64 for the local part. | Handled |
| T12 | **ReDoS** on the email regex (D) | The pattern uses bounded quantifiers on dot-separated labels, and the input is capped at 320 by the schema and 254 before matching. | Handled (see N6 on ordering) |
| T13 | **Supply chain** (T) | Lockfiles, Postgres pinned by digest (DevOps), trivy fs. New runtime deps must be declared in the PR (ADR). | Handled. Hardening in N7. |
| T14 | **Third-party data exposure** (I) | Fonts are self-hosted, there are no CDNs and no analytics. | Handled |
| T15 | **Signing up someone else's email** (repudiation / privacy) | No email is sent in Phase 1, so this cannot be used to spam a victim. No double opt-in, deletion path or privacy notice. These are out of scope for local Phase 1. | Accepted for Phase 1. See N9. |

Accepted risks stated by the Architect: no bot protection beyond the rate limit, in-memory rate-limit state, and HTTP only. I agree with all three for a local-only Phase 1. They must be revisited before any public deploy.

## Security-relevant acceptance criteria

Present: AC5 (no enumeration), AC6 and AC7 (validation, 413, 415), AC8 (rate limit plus XFF spoofing), AC9 (CORS), AC11 (no internals in 500), AC12 (no email in logs) and AC15 (scanners). The ACs cover the threat model. N1 and N2 ask the Developer to make two of the AC12 cases explicit.

## Findings

### Blocking

None.

### Non-blocking

- **N1 — PII in logs via the JSON parse error (spec §Logging, AC12).** In current Node, the `JSON.parse` error message contains a fragment of the input (for example `Unexpected token … "{"email":"ada@x.io",…" is not valid JSON`). Fastify's default error path logs 4xx errors at `info` with `err.message`. A malformed body that contains an email would therefore log the email, which breaks the spec's own rule. **Fix:** the custom error handler maps parser errors to the fixed `invalid_request` body and logs only the error code (`FST_ERR_CTP_INVALID_JSON_BODY` or similar), never `err.message`. Add an AC12 case: `{"email":"ada@x.io",` (malformed JSON) produces no email in the captured logs.
- **N2 — PII in logs via Postgres error details (spec §API step 9, AC11/AC12).** A pg error (for example a `CHECK` violation) carries `detail: "Failing row contains (…, ada@x.io, …)"`. Pino's `err` serializer logs enumerable fields, so `detail`, `where` and query parameters would reach the log. **Fix:** on 500, log only `err.code` (the SQLSTATE) and a fixed message, or redact `detail`, `where`, `parameters` and `query`. Extend AC12 to the 500 path (AC11's stubbed insert failure).
- **N3 — The email can end up in the URL before hydration (spec §Waitlist form).** The form needs JS. If the visitor submits before the client script loads, or the script fails to load, the browser does a native GET submit, and the email lands in the page URL and browser history. **Fix:** render the form with `method="post"` (with no `action`, so the post goes to the same origin and still passes CSP `form-action 'self'`), or keep the submit button `disabled` until the script attaches. Either way the email never appears in a query string.
- **N4 — Published ports bind to every host interface (spec §Local deployment).** `8080:8080` and `4321:4321` listen on `0.0.0.0`, so anyone on the same network (café Wi-Fi) can reach a PII-collecting HTTP endpoint. **Fix:** publish as `127.0.0.1:8080:8080` and `127.0.0.1:4321:4321` for this local-only phase.
- **N5 — Least privilege on the database.** The API connects as `POSTGRES_USER`, the owner and superuser, for both migrations and runtime. A future injection would then hold full DB rights. **Fix:** acceptable for Phase 1. Before a public deploy, or in the devlog feature, use a runtime role with only `INSERT` on `waitlist_signups` and `SELECT 1`, separate from the migration role.
- **N6 — Check order for validation.** Run the `≤ 254` length check before the regex match, as the spec's wording already implies, so the regex never sees unbounded input. (The schema cap of 320 already makes this safe, so this is defence in depth.)
- **N7 — Supply chain hygiene.** Pin the Node base images by digest, as for Postgres. Use `npm ci` in the Dockerfiles. Set `--ignore-scripts` where the build allows it. Add trivy `image` scans for both images in CI (required by AC15; the current `security.yml` only runs `fs`).
- **N8 — `PUBLIC_API_URL` is a build-time value in Astro.** `PUBLIC_*` variables are inlined when the page is built. The CSP `connect-src` must use the same value as the bundled client, or the form breaks (or someone "fixes" it by loosening the CSP). **Fix:** take both from one source at build time, or render the API URL server-side into a `data-` attribute and build the CSP from the same runtime config. Do not widen `connect-src` to `*`.
- **N9 — Privacy before going public (for the human, not this feature).** Before fogon.dev collects real emails publicly, it needs a privacy notice near the form, a deletion/unsubscribe path, a retention rule, and bot protection (CAPTCHA or proof-of-work). The rate limit must also key correctly behind the production proxy (ADR 0001 already notes this). Track this outside Phase 1.

## Re-review after the ADR 0001 rework (commit `b969f2a`)

The Architect reworked ADR 0001 into a proposal with three options, as Andrew asked (D39). Andrew then chose option B, and the ADR was accepted. I compared the spec, contract and ADR between `65a57d2` and `b969f2a`. What changed:

- **Stack:** unchanged from the design reviewed above. Astro web and Fastify API stay cross-origin with exact-origin CORS. The rate limit keys on the peer address with `trustProxy: false`, and the CSP is still `script-src 'self'` with no nonce and no `'unsafe-inline'`. The threat model above applies without changes.
- **Production dependency allowlist (new):** `astro`, `@astrojs/node`, `fastify`, `@fastify/rate-limit`, `@fastify/cors`, `pg`, `node-pg-migrate`. Any other runtime dependency needs the human's approval. This strengthens T13 (supply chain). At `security_review` I will check that each `package.json` `dependencies` block holds only these packages; everything else must be under `devDependencies`. A dev tool must not slip into the runtime image. The final image installs production dependencies only (`npm ci --omit=dev`).
- **Base images** are pinned by digest (N7), and N1–N4, N6 and N7 are now implementation requirements in the spec's Handoff notes. That covers what this review asked for.
- **Contract** `waitlist.yaml` is unchanged (v1.0.0).

Result of the re-review: **approved**, still with no blocking findings. N1–N9 stand as written.

## Notes for `security_review`

I will specifically check:

- the error handler and logger for N1 and N2, with a test;
- the form's no-JS behaviour (N3);
- the CSP header as actually served, with no `'unsafe-inline'`;
- the CORS config (exact origin, no credentials);
- the rate limit (`@fastify/rate-limit`, `onRequest` hook, `trustProxy: false`);
- the parameterized SQL;
- `.env.example` (placeholders only);
- the Dockerfiles (non-root, no secrets, pinned bases);
- scanner results, including trivy on both images.
