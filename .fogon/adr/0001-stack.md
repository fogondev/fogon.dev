# 0001 — Stack for fogon.dev

- Status: **accepted**. Option B chosen by Andrew on 2026-12-05 (D39, FOGO-14).
- Date: 2026-12-05 (proposed and accepted)
- Author: Architect
- Decider: Andrew

## Context

fogon.dev is the Phase 1 test project. It has a landing page with a waitlist form (S1, S2), a dynamic devlog (S3) and a one-command local deployment (S4). The constraints from `.fogon/scope.md` are:

- Docker and Postgres.
- An HTTP API and a web frontend, both started by `docker compose up` as `web`, `api` and `db`.
- Migrations run on startup, and every service has a healthcheck.
- S5 requires linters, unit, integration and E2E tests, and clean semgrep, gitleaks and trivy results.

The forces for this project:

- **SEO and first paint.** The landing and devlog pages are public content and must be server-rendered, with good Core Web Vitals.
- **Dynamic devlog.** Posts are published through the API with no rebuild, so the web tier must render on the server at request time, or revalidate.
- **Little interactivity.** Phase 1 has two forms (hero and footer) and nothing else client-side.
- **Few moving parts.** Every framework adds dependencies for trivy, CI jobs and attack surface for the CISO.
- **Agent familiarity and ecosystem.** Agents write more idiomatic code, and find more answers, for mainstream tools.
- **Strict CSP.** The CISO-approved design serves `script-src 'self'` with no `'unsafe-inline'` (spec §Security notes).

Every option below shares these parts:

- Node 24 LTS and TypeScript (strict), with npm.
- PostgreSQL 18 with `pg` and `node-pg-migrate`. Migrations run at API startup.
- A separate **Fastify 5** API service that implements `.fogon/contracts/waitlist.yaml`.
- Vitest, Playwright, ESLint and Prettier.
- Multi-stage Dockerfiles that run as a non-root user.

They differ in the **web** tier and in how the browser reaches the API.

## Options

### Option A — Next.js (latest stable, App Router) web + Fastify API

- **Web:** Next.js in `output: "standalone"` mode, with React Server Components. The pages are server-rendered, and the waitlist form is one client component.
- **Browser → API:** a Next.js `rewrites()` rule proxies `/api/*` to the `api` service. Calls are same-origin, so CORS is not needed.

Pros:

- **SEO:** full SSR, SSG and ISR. Metadata, sitemap and Open Graph image APIs are built in, and ISR suits the devlog.
- **Ecosystem and familiarity:** the largest React meta-framework, so agents and future contributors know it best. Andrew prefers it.
- **Same-origin API via rewrites:** this removes the CORS configuration and keeps `connect-src 'self'`.

Cons:

- **Ships React to the browser on every page.** The hydration runtime is about 100 KB or more gzipped, for a page that needs one form. Core Web Vitals will be good, but not as lean as option B.
- **Strict CSP is harder.** Next.js emits inline bootstrap scripts. Keeping `script-src` without `'unsafe-inline'` needs a per-request nonce set in middleware, and that forces dynamic rendering of every page, so static or ISR pages lose their caching. Otherwise the CSP has to be relaxed, which the CISO must accept.
- **Larger dependency and attack surface.** `next`, `react` and `react-dom` bring a big tree, and Next.js has had severe advisories recently. Examples are the middleware authorization bypass (CVE-2025-29927) and the React Server Components remote code execution (CVE-2025-55182, December 2025). Expect more trivy churn and faster upgrade pressure.
- **The proxy changes the rate-limit design.** With rewrites, the API sees the `web` container as the client. Per-IP rate limiting then needs `trustProxy` set to exactly the `web` container, plus Next.js forwarding `X-Forwarded-For`. This is more configuration, and it is a spoofing risk if done loosely. The alternative is to keep calls cross-origin with CORS, as in option B.

### Option B — Astro (latest stable, Node adapter, server output) web + Fastify API

This was the original draft of this ADR.

- **Web:** Astro renders the pages on the server and ships no JavaScript by default. The form script is a small bundled module.
- **Browser → API:** cross-origin. `PUBLIC_API_URL` points to the API, which allows only `WEB_ORIGIN`. The rate limit keys on the TCP peer address.

Pros:

- **Best fit for a content site.** HTML first, almost no JavaScript, and the best Core Web Vitals of the three. SEO is equivalent to Next.js, with full SSR and built-in sitemap and RSS integrations.
- **The strict CSP works as written.** Scripts are external module files, so `script-src 'self'` needs no nonce.
- **Smallest dependency tree** of the three options. This means fewer trivy findings and less upgrade pressure.
- **Simple rate limiting.** There is no proxy, so the API sees the browser's address directly.

Cons:

- **Smaller ecosystem** than Next.js, and less familiar to most contributors. Agents know it well, but less deeply.
- **CORS has to be configured and tested** (spec AC9).
- **If the site later grows app-like features** (accounts, dashboards), the islands model is less natural than React everywhere. Phase 1 explicitly has none of these.

### Option C — Next.js full stack (pages and `/api` route handlers in one app)

- **Single Next.js application:** the route handlers implement the contract and talk to Postgres directly. There is no Fastify.

Pros:

- **One framework and one image.** This is the fewest services and toolchains.
- **Same-origin by construction.**

Cons:

- **Conflicts with the scope.** S4 lists `web`, `api` and `db` as separate services. S3's authoring API is used by curl and agents, not by the web app, and sits behind its own token, so it is cleaner on its own service.
- **No built-in body limits, JSON-schema validation or rate limiting for route handlers.** These have to be written by hand or added as dependencies, such as `zod` and `rate-limiter-flexible`, so there is more custom security code to review.
- **Couples the public pages and the database-writing API into one process.** A Next.js vulnerability then reaches the database credentials directly.
- **It has every con of option A** as well.

## Comparison

| | A: Next.js + Fastify | B: Astro + Fastify | C: Next.js full stack |
| --- | --- | --- | --- |
| SEO (SSR, metadata, sitemap) | Excellent | Excellent | Excellent |
| JS shipped to visitors | React runtime | Near zero | React runtime |
| Strict CSP (`script-src 'self'`) | Needs nonces and forces dynamic pages | Works as written | Needs nonces and forces dynamic pages |
| Ecosystem and familiarity | Largest | Medium | Largest |
| Production dependency surface | Large | Small | Large, plus hand-built API safeguards |
| Matches scope S3 and S4 (separate API) | Yes | Yes | Partly |
| Rate-limit and IP design | Needs trusted-proxy configuration (or CORS) | Direct peer address | Must be built by hand |
| Cost to maintain | Higher (fast-moving, frequent advisories) | Low | Higher |

## Recommendation

**I recommend option B (Astro + Fastify).** Option A is a sound choice too.

For SEO the two are equal, because both render on the server. The difference is in what Phase 1 actually needs:

- B serves a content page with one form without shipping React.
- B keeps the CISO-approved strict CSP and the simple peer-address rate limit unchanged.
- B has the smallest surface for trivy and the CISO.

Next.js's strengths are the ecosystem, familiarity and React-everywhere. Those pay off when the site becomes an application, which is out of scope for Phase 1. They come with a recent record of severe advisories.

**If you prefer A**, I would implement it this way:

- Next.js serves the pages and proxies `/api/*` to Fastify through rewrites.
- The API trusts exactly the `web` container for `X-Forwarded-For`.
- The CSP uses per-request nonces from middleware, and the landing page renders dynamically.

I would update the spec and contract to match, and the CISO would re-check the CSP and rate-limit sections.

I advise against C, because it conflicts with S4 and puts more hand-written security code on the critical path.

## Decision

**Option B: Astro web + Fastify API.** Andrew chose it on 2026-12-05.

| Concern | Choice |
| --- | --- |
| Runtime | Node.js 24 LTS, TypeScript (strict), ES modules |
| Package manager | npm, with one `package-lock.json` per service (`api/`, `web/`) and no workspace tooling |
| API | Fastify 5. Requests are validated with Fastify's JSON schema. Rate limiting uses `@fastify/rate-limit` and CORS uses `@fastify/cors` |
| Database | PostgreSQL 18 with the `pg` driver. SQL migrations use `node-pg-migrate` and the API applies them at startup, before it listens |
| Web | Astro (latest stable) with `@astrojs/node` in standalone mode and server output. Plain CSS, with open-licensed fonts served from the site itself |
| Browser → API | Cross-origin. The page posts to `PUBLIC_API_URL`, and the API allows only `WEB_ORIGIN`. There is no reverse proxy, and the rate limit keys on the TCP peer address |
| Tests | Vitest for unit and integration tests, with integration tests against a real Postgres. Playwright for E2E against `docker compose up` |
| Lint and format | ESLint (typescript-eslint and the Astro plugin) and Prettier |
| Containers | Multi-stage Dockerfiles that run as a non-root user on a slim Node 24 image pinned by digest. `compose.yaml` defines `db`, `api` and `web` with healthchecks |
| Layout | `api/`, `web/`, `e2e/`, `compose.yaml`, `.env.example` |

**Approved production dependencies:** `astro`, `@astrojs/node`, `fastify`, `@fastify/rate-limit`, `@fastify/cors`, `pg`, `node-pg-migrate`. Any other runtime dependency needs the human's approval before it is added. Ask through the Chief of Staff. Development-only tools don't need approval.

## Consequences

- The strict CSP (`script-src 'self'`, no `'unsafe-inline'`) and the rate limit keyed on the peer address apply as the CISO approved them.
- The API owns CORS (spec AC9). If a reverse proxy is added later (production deploy, Phase 2 or later), the API must trust exactly that proxy (`TRUST_PROXY`), and that change needs its own ADR.
- Rate-limit state is kept in memory for each process and resets on restart. This is accepted for a single local instance.
- If the site later becomes app-like (accounts, dashboards), revisit the web framework in a new ADR.
- Node 24, TypeScript, Fastify, `pg`, `node-pg-migrate` and Postgres 18 make up the API and database side. The developer and DevOps command policies already include `node`, `npm` and `npx`.
- Changing the web framework after the devlog is built means rewriting the `web` service, so the choice is hard to reverse.
- Library versions are pinned in the lockfiles by the Developer. Base images are pinned by digest (CISO N7).
