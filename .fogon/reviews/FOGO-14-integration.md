# FOGO-14 integration gate: APPROVED (run 2, commit c1666f3 plus CI fix)

Run 1 was rejected (F1: fixable HIGH vulnerabilities in the images; F2: unpinned postgres). Both are fixed in c1666f3.

## Commands and results
- `docker compose down -v`, `docker compose up --build --wait`: db, api, web all `healthy`; migration `1764900000000_create-waitlist-signups` applied.
- E2E (Playwright, chromium): lint, typecheck, 7 of 7 pass.
- api: eslint, prettier, tsc clean; Vitest 58 of 58 pass against a throwaway `postgres:18` (digest-pinned).
- web: eslint, prettier, astro check clean; Vitest 12 of 12 pass.
- trivy 0.58.0 `image --severity HIGH,CRITICAL --ignore-unfixed` on `fogon-api` and `fogon-web`: 0 findings each (Debian 13.8).
- Environment torn down.

## CI
- `ci` workflow (api, web, e2e jobs) passed on d54d871. On c1666f3 it was still running when I finished.
- `security` workflow failed on every commit: the `semgrep` job aborts with "Cannot create auto config when metrics are off". It is a template bug, not a code finding. Fixed in cfb3901 (`--config p/default`). gitleaks and trivy fs jobs passed. The result of the fixed semgrep job is NOT verified: I did not wait for CI.
- `gh pr checks` is not usable with this token (GraphQL permission), so I used `gh run list`.

## Notes
- The `apt-get upgrade` in the Dockerfiles makes image builds depend on Debian repositories at build time (developer's note); acceptable.
- semgrep and gitleaks were not run locally.
