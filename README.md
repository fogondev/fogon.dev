# fogon.dev

Landing page, waitlist and devlog of [Fogón](https://github.com/fogondev/fogon), the open source software kitchen.

This site is built by Fogón's own agent brigade (Chief of Staff, Architect, Developer, DevOps, CISO) as the Phase 1 test project. Every change arrives as a pull request that went through the design, integration and security gates.

- Scope and definition of done: [`.fogon/scope.md`](.fogon/scope.md)
- Specs, ADRs, contracts and gate reports: [`.fogon/`](.fogon/)

Stack: [ADR 0001](.fogon/adr/0001-stack.md) (Fastify API, Astro web, Postgres).

The download page (`/download`) reads `web/src/release.ts`; update that file at each release.

## Run locally

```sh
cp .env.example .env     # set POSTGRES_PASSWORD (use URL-safe characters)
docker compose up --build --wait
```

- Web: http://localhost:4321, API: http://localhost:8080 (both published on 127.0.0.1 only).
- Migrations run when the API starts. `PUBLIC_API_URL` is baked into the web image at build time.

## Checks

```sh
# api (integration tests need a Postgres: set DATABASE_URL)
npm --prefix api ci && npm --prefix api run lint && npm --prefix api run typecheck && npm --prefix api test
# web
npm --prefix web ci && npm --prefix web run lint && npm --prefix web run typecheck && npm --prefix web test
# e2e (stack must be up; first run: npx playwright install chromium)
npm --prefix e2e ci && npm --prefix e2e run lint && npm --prefix e2e test
```
Cutover to the Fogon orchestrator verified on 2026-12-11.
