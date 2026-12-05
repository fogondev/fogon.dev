# FOGO-14 — Security review

- Gate: `security_review`
- Reviewer: CISO
- Date: 2026-12-05
- PR: https://github.com/fogondev/fogon.dev/pull/1 (head `52dd96d`)
- Threat model: `.fogon/reviews/FOGO-14-design.md`
- Result: **approved**. No blocking findings, and 4 non-blocking findings (S1–S4).

## Scanners

semgrep, gitleaks and trivy are not installed on the CISO runtime. Docker is outside this role's command policy, so I could not run them locally. I took the results from the PR's `security` workflow on the current head, run `47487315995`, which checked out the merge commit `43f50a1` = `52dd96d` merged into `master`. I read each job's log myself.

| Scanner | Where | Result |
| --- | --- | --- |
| semgrep (`--config p/default --error`) | CI run 47487315995 | 252 rules on 62 files: **0 findings** |
| gitleaks v8.30.1 (`git`, full history) | CI run 47487315995 | 11 commits scanned: **no leaks found** |
| trivy fs (vuln, secret, misconfig; HIGH/CRITICAL; ignore-unfixed) | CI run 47487315995 | **Clean** |
| trivy image on `fogon-api` and `fogon-web` (HIGH/CRITICAL, ignore-unfixed) | DevOps, run locally at integration on `c1666f3` | **0 findings** each. The commits since then touch only CI and reports, not the images. |

The DevOps change from `--config auto` to `--config p/default` in `security.yml` is acceptable. `auto` refuses to run with `--metrics off`, so the job never produced a result before. `p/default` is Semgrep's curated default ruleset.

## Manual review against the threat model

| Threat / control | Evidence | Status |
| --- | --- | --- |
| T1 Enumeration | One `INSERT … ON CONFLICT (email) DO NOTHING`, then the same `{status:"ok"}` on both paths (`api/src/app.ts`). The AC5 test checks the bodies are byte-identical. | OK |
| T2 SQL injection | Only parameterized queries (`$1, $2`), plus a fixed `SELECT 1`. | OK |
| T3 XSS | The client sets fixed strings with `textContent` and never shows server strings (`web/src/lib/waitlist.ts`, `web/src/scripts/waitlist-form.ts`). Astro escapes the `data-api-url` attribute. | OK |
| T4 Rate abuse | `bodyLimit: 1024`. `@fastify/rate-limit` runs on the `onRequest` hook for the POST route only, so it counts failed requests and skips preflight (tested). Schema length limits and DB `CHECK`s are in place. | OK |
| T5 XFF spoofing | `trustProxy: false`. The `keyGenerator` uses `request.socket.remoteAddress`, and the AC8 test sends varying XFF values. | OK |
| T6 CSRF / CORS | `@fastify/cors` takes exactly one origin, `POST` only, the `Content-Type` header only, and `credentials: false`. Non-JSON requests get 415 (AC7, AC9). | OK |
| T7 PII in logs (N1, N2) | A custom error handler logs only the contract code (4xx) or the SQLSTATE (5xx), never `err.message` or the `detail`. Tests: malformed JSON containing an email, a pg error whose message and detail contain the email, and the success, invalid and rate-limit paths (AC12). | OK |
| T7 Error bodies | Fixed `Error` schema bodies. The 500 test asserts no SQL, stack trace or email in the body. A contract-shaped 404 is added. | OK |
| T8 Secrets | `.env` is gitignored and in both `.dockerignore` files. `.env.example` holds placeholders. `${POSTGRES_PASSWORD:?}` fails fast. Startup prints only `err.message`, and the connection string is not printed. The CI-only Postgres password in `ci.yml` is a throwaway value for a service container. | OK |
| T9 Exposure (N4) | Ports are published on `127.0.0.1` only. The DB is not published. Both Node images run as `USER node`. | OK |
| N3 No-JS submit | The form is `method="post"` and the submit button ships `disabled` until the script attaches, so the email never ends up in a URL. | OK |
| T10 Headers | Middleware sets the spec's CSP (`script-src 'self'`, `style-src 'self'`, `frame-ancestors 'none'`, no `'unsafe-inline'`), `nosniff` and `Referrer-Policy`. `inlineStylesheets: 'never'` and `assetsInlineLimit: 0` keep scripts and styles out of the HTML. The API sets `nosniff`. | OK |
| N8 CSP drift | One `API_URL` module feeds both the fetch target and `connect-src`. | OK |
| T11/T12 Validation (N6) | trim + lowercase. Length checks (254 overall, 64 for the local part) run before the regex. | OK |
| T13 Supply chain (N7) | Production `dependencies` match the approved allowlist exactly: api 5, web 2. Fonts are devDependencies, bundled at build. Base images are pinned by digest. Dockerfiles use `npm ci --ignore-scripts` and install `--omit=dev` deps in the runtime stage, and npm/corepack/yarn are removed from the runtime images. CI actions are pinned by SHA, with `permissions: contents: read` and a `pull_request` trigger (not `pull_request_target`). | OK (image scan in CI missing, see S1) |

## Findings

### Blocking

None.

### Non-blocking

- **S1 — No trivy image scan in CI (AC15, N7).** `security.yml` runs only `trivy fs`, and `ci.yml` builds images but does not scan them. The images were scanned clean once, by hand, at integration. Nothing re-checks them when the base image or Debian packages change, and AC15 lists this as a CI check. **Fix (owner: DevOps):** add a job that builds both images and runs `trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1`. It isn't blocking because the shipped images were verified clean on the commit that built them. This is a regression gap, not a live vulnerability.
- **S2 — Unknown framework client errors map to 500.** `classify()` in `api/src/app.ts` turns any Fastify 4xx that is not listed (for example a malformed URL or an unsupported Content-Type charset) into `500 internal` and an error-level log. Nothing leaks: the body is still fixed and only the SQLSTATE-or-nothing is logged. But it mislabels client errors and adds noise to the logs. **Fix:** map `err.statusCode` values in the 4xx range to `invalid_request`.
- **S3 — `apt-get upgrade` in the runtime stage.** It clears Debian CVEs published after the pinned digest, but the builds are no longer reproducible and depend on the Debian mirrors at build time. Acceptable for Phase 1. Prefer re-pinning the base digest once a fixed image is published.
- **S4 — Font licence files (S1 scope, spec §Visual direction).** The spec asks for OFL licence files next to the self-hosted fonts. The fonts are bundled from `@fontsource/*` at build time, and no licence file ships in `dist`. This is licence hygiene, not security. Flagged so the human can decide.

Carried over from the design review: N5 (least-privilege DB role) and N9 (privacy notice, deletion, retention and bot protection before any public launch) remain open by design for Phase 1.

## Verdict

Approved. All design controls N1–N4, N6, N7 and N8 are implemented, and N1, N2 and N3 have tests. The CI scanner results on the current head are clean, the images were scanned clean at integration, and none of the 4 non-blocking findings blocks this local Phase 1 release.
