# FOGO-14 integration gate: REJECTED

Branch `fogon/FOGO-14` at f0d6abb plus the new `.github/workflows/ci.yml`.

## Environment
- `docker compose down -v`, then `docker compose up --build --wait` (env file with `RATE_LIMIT_MAX=1000`): db, api and web all `healthy`. Migration `1764900000000_create-waitlist-signups` applied on startup.
- E2E (Playwright, chromium): lint, typecheck and 7 of 7 tests pass. The first run had 2 failures only because `docker compose exec` inside the tests had no `POSTGRES_PASSWORD` for interpolation (no `.env` in my run); with the variable exported, 7 of 7 pass.
- Environment torn down with `docker compose down -v`.

## CI
- The project only had `security.yml`. Added `.github/workflows/ci.yml`: api (lint, typecheck, tests against a Postgres service), web (lint, typecheck, tests, build) and e2e (compose up, Playwright, teardown). Actions pinned by SHA, `contents: read`, no secrets.
- `gh pr checks` could not read check status with this token (GraphQL: resource not accessible), so the PR checks are NOT verified green.

## Trivy (image scan, HIGH/CRITICAL, ignore-unfixed) on `fogon-api` and `fogon-web`: FAIL
Both images report the same fixable HIGH findings:
- Debian 12 packages (base image `node:24-slim@sha256:f3690d9d...` is stale): libpam-modules, libpam-modules-bin, libpam-runtime, libpam0g (CVE-2025-6020, fixed in 1.5.2-6+deb12u3), libzstd1 (fixed 1.5.4+dfsg2-5+deb12u1), zlib1g (fixed 1:1.2.13.dfsg-1+deb12u1).
- `tar` 7.5.22 bundled in the base image's npm (19 CVEs, CVE-2026-140230 onward, fixed in 8.0.0).
This was item N7 from the CISO review, and the same finding will fail a trivy image scan in CI.

## Not run
semgrep and gitleaks (run by CI in `security.yml`); API and web unit tests (the developer reported them green; CI now runs them).

## Findings
- F1 (blocking): `api/Dockerfile`, `web/Dockerfile` ship base-image HIGH vulnerabilities (see above). Fix: re-pin `node:24-slim` to a current digest and rebuild, and remove npm from the final stage or use an image without the vulnerable bundled tar. Re-run trivy until clean.
- F2 (non-blocking, needs the developer): `compose.yaml` still has `postgres:18` unpinned. DevOps cannot write `compose.yaml` under its policy (only `docker-compose*.yml`). Pin to `postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328` (`ci.yml` already uses it).
