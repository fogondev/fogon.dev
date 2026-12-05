# 0001 — Stack for fogon.dev

- Status: proposed (FOGO-14, pending CISO design review)
- Date: 2026-12-05
- Author: Architect

## Context

fogon.dev is the Phase 1 test project: a landing page with a waitlist form (S1, S2), a dynamic devlog (S3) and a one-command local deployment (S4). Constraints from `.fogon/scope.md`: Docker, Postgres, an HTTP API plus a web frontend, `docker compose up` starting web, API and Postgres, migrations on startup, healthchecks on every service. Definition of done (S5) requires linters, unit, integration and E2E tests, and semgrep, gitleaks and trivy clean in CI.

The product is small and is built by agents, so the main forces are:

- **Few moving parts.** Every language and framework adds linters, CI jobs, a dependency tree for trivy and a surface for the CISO.
- **Content-heavy pages with good first paint and SEO** (landing, devlog list and detail), with little client-side interactivity (two forms).
- **The devlog is dynamic** (posts published through the API, no rebuild), so the web tier must be able to render server-side later.
- **Mature, well-documented tools**, so agents produce idiomatic code and scanners understand it.

## Options considered

1. **One language, TypeScript end to end: Fastify API + Astro web (SSR, Node adapter).**
   - + One toolchain (Node, npm, ESLint, Prettier, Vitest) for both services; shared knowledge across roles.
   - + Astro ships zero JS by default and supports server rendering for the devlog later; forms can be progressive islands.
   - + Fastify has built-in JSON-schema validation, body limits and a maintained rate-limit plugin.
   - − Node dependency trees are large; trivy findings are more likely than with Go.
2. **Go API (net/http + pgx) + Astro web.**
   - + Small static binary, tiny distroless image, few dependencies.
   - − Two languages, two lint/test toolchains, two dependency ecosystems for the same tiny product.
3. **Next.js full stack (pages and API routes in one app).**
   - + One service, one deploy.
   - − The scope asks for a separate HTTP API and web frontend (and the devlog authoring API is used by curl and agents, not by the web app); mixing them blurs the trust boundary and the contract.
   - − Heavier framework and runtime than the pages need.
4. **Python (FastAPI) API + Astro web.** Same two-toolchain cost as option 2 with no compensating gain here.

## Decision

Option 1.

| Concern | Choice |
| --- | --- |
| Runtime | Node.js 24 LTS, TypeScript (strict), ES modules |
| Package manager | npm, one `package-lock.json` per service (`api/`, `web/`), no workspace tooling |
| API | Fastify 5; request validation with Fastify's JSON schema (Ajv); `@fastify/rate-limit` |
| Database | PostgreSQL 18 (official image); driver `pg`; SQL migrations with `node-pg-migrate`, applied by the API at startup before it listens |
| Web | Astro (current major) with `@astrojs/node` in standalone mode, server output; plain CSS (no CSS framework); fonts self-hosted from open-licensed families (see spec) |
| Browser → API | Cross-origin: the web page posts to the API URL given by `PUBLIC_API_URL`; the API allows only the origin in `WEB_ORIGIN` (CORS). No reverse proxy in Phase 1 |
| Tests | Vitest (unit and integration, both services); integration tests run against a real Postgres; Playwright for E2E against `docker compose up` |
| Lint/format | ESLint (typescript-eslint, astro plugin) + Prettier; DevOps may add hadolint for Dockerfiles |
| Containers | Multi-stage Dockerfiles, final stage on a slim Node 24 image running as a non-root user; `compose.yaml` at the repo root with `db`, `api`, `web` and healthchecks |
| Layout | `api/` (Fastify service, `migrations/`), `web/` (Astro site), `e2e/` (Playwright), `compose.yaml`, `.env.example` |

Specific library versions are pinned by the Developer in the lockfiles; adding a runtime dependency beyond this table is noted in the PR description so the CISO sees it.

## Consequences

- One toolchain for DevOps to wire into CI (lint, Vitest, Playwright) next to the existing `security.yml`.
- Two Node containers plus Postgres; images are larger than a Go binary would be. Acceptable for local-only Phase 1.
- Cross-origin calls mean the API owns CORS and the per-IP rate limit sees the browser's real address directly (no proxy). If a reverse proxy is added later (production deploy, Phase 2+), the API must be configured to trust exactly that proxy (`TRUST_PROXY`), otherwise rate limiting either keys on the proxy or becomes spoofable through `X-Forwarded-For`. That change needs its own ADR.
- In-memory rate-limit state is per API process and resets on restart. Fine for one local instance; a shared store (e.g. Postgres or Redis) is a later decision.
- Changing the language or framework later means rewriting a service, so this ADR is hard to reverse; changing library versions is not.
