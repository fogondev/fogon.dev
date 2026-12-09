# FOGO-185 — Landing page: FAQ section

- Scope: `.fogon/scope.md` S1, section 7 (FAQ); S5 (definition of done)
- Stack: `.fogon/adr/0001-stack.md` (**accepted**: Astro web + Fastify API). This feature uses only what ADR 0001 already allows.
- Contract: none. The feature adds no HTTP endpoint and changes none (`.fogon/contracts/waitlist.yaml` is untouched).
- ADR: none. Nothing here is hard to reverse.
- New production dependencies: none. New dev dependencies: none.
- Size estimate: about 110 lines of production code (one PR, one sub-issue is not needed).

## Problem

Visitors who reach the landing page have common questions (is it open source, what does it do, where does it run, can I use it) and nowhere to read the answers. S1 calls for a FAQ section. The human fixed the six questions and answers in the issue; only their formatting may change.

## Placement

S1 orders the sections 1 to 9 and puts the FAQ (7) after the devlog teaser (6) and before the closing CTA (8) and the footer (9). On `master` today the page has only the header (1) and the hero (2, `<section id="waitlist">` inside `<main>`); sections 3 to 6, 8 and 9 do not exist yet.

**Decision:** the FAQ is a new `<section>` inside `<main>`, placed **directly after the hero section**, as the last child of `<main>`. When sections 3–6 land later, they are inserted between the hero and the FAQ; when 8 and 9 land, they go after it. This matches both the scope order and the issue ("after the existing content and before the footer").

## Scope

- A new Astro component `web/src/components/Faq.astro` with the six questions and answers, rendered from a typed array inside the component (or a small `web/src/content/faq.ts` module; the Developer chooses, the markup below is what matters).
- `web/src/pages/index.astro`: render `<Faq />` after the hero.
- `web/src/styles/global.css`: styles for the section (plain CSS, existing tokens).
- `e2e/tests/landing.spec.ts`: new E2E tests (see Test plan).

## Non-goals

The other landing sections (3–6, 8), the footer, any API, database or contract change, JavaScript for the FAQ, analytics on which question is opened, deep links that open a question from the URL hash, "expand all", i18n, changes to the header or hero.

## Behavior

### Markup

```html
<section id="faq" class="faq" aria-labelledby="faq-title">
  <div class="container">
    <h2 id="faq-title">FAQ</h2>
    <div class="faq-list">
      <details class="faq-item">
        <summary>Is Fogón open source?</summary>
        <div class="faq-answer"><p>…answer…</p></div>
      </details>
      <!-- five more, same shape, in the order below -->
    </div>
  </div>
</section>
```

Rules:

- One `<h2>` with the exact text `FAQ` (it may be shown uppercase with CSS; the accessible name stays `FAQ`). The section is labelled by it, so it is exposed as a region named "FAQ".
- One native `<details>` per question, all closed by default (no `open` attribute). No `name` attribute: several questions may be open at once.
- The `<summary>` holds only the question text as plain text. No heading, link, button or other interactive element inside `<summary>`, so it keeps its native button role, its keyboard behavior (Tab to focus, Enter or Space to toggle) and its accessible name.
- The answer is in an element after the `<summary>`, inside the `<details>`. Closed `<details>` hide it natively, so it is not visible and not in the accessibility tree until opened.
- **No JavaScript.** No `<script>`, no client island, no event handlers. The section works the same with JavaScript disabled.
- **No inline styles or `<style>` blocks.** The existing CSP (`style-src 'self'`, `script-src 'self'`) and the existing E2E test that forbids inline styles and scripts must keep passing. Put the CSS in `global.css` (or in a component `<style>` only if Astro bundles it to an external stylesheet in this build; the existing CSP test is the judge).
- Answers are plain text, not links. In particular, `github.com/fogondev` in answer 1 and "Join the waitlist" in answer 6 are **not** links: the existing E2E test `AC2` finds the header links with `getByRole('link', { name: 'GitHub' })` and `getByRole('link', { name: 'Join the waitlist' })`, which match substrings case-insensitively, so a second matching link would break it. Linking them is out of scope.

### Content (exact, in this order)

Each question and answer is fixed by the human. Only formatting may change; the text below must appear verbatim (an em dash or curly quote substitution is not allowed; the `ó` in "Fogón" stays).

| # | Question (`<summary>`) | Answer |
| --- | --- | --- |
| 1 | Is Fogón open source? | Yes. The code is on GitHub (github.com/fogondev) under the MIT or Apache 2.0 license, your choice. |
| 2 | What does Fogón do? | It runs a brigade of AI agents, Chief of Staff, Architect, Developer, DevOps, QA and CISO, that turns a product definition into reviewed pull requests. A human always makes the final review and merge. |
| 3 | Which AI providers does it support? | Claude Code today. More providers come later. |
| 4 | Where does it run? | On your own machine. Each agent works in an isolated sandbox, and your code stays with you. |
| 5 | Is it free? | The local version is free and complete. |
| 6 | Can I use it today? | Not yet: Fogón is in early development. Join the waitlist to hear when it is ready. |

Note for the reader, not for the page: the hero subhead lists five agents and answer 2 lists six (with QA). That is the human's fixed content; do not change either here.

### Visual direction (S1)

Use the existing tokens in `global.css`; add no new colors.

- Section spacing: 80–120 px vertical padding (`calc(var(--space) * 20)` to `* 30`), content inside `.container` (max ~1200 px).
- `h2`: display font (`--font-display`), uppercase, tight line height, like the `h1` but smaller.
- Each `.faq-item` is a large rounded card: `--coal-900` background on the `--coal-950` page, `border-radius` 16–24 px, no box shadow, a gap of about 12–16 px between cards.
- `summary`: `--ash-100`, semibold (`Inter 600`), comfortable padding (about 20–24 px), `cursor: pointer`, full-width click target. Replace the default marker with a CSS indicator (for example a `+` that turns into `−`, via `summary::after` and `details[open] > summary::after`) in `--ember-500`, the one accent. Hide the native marker with `list-style: none` and `summary::-webkit-details-marker { display: none; }`.
- Answer: `--ash-400` muted text, same horizontal padding as the summary.
- Focus: the global `:focus-visible` ring (`--focus`) must be visible on the `<summary>`; do not remove the outline.
- Text contrast meets WCAG AA (4.5:1): `--ash-100` and `--ash-400` on `--coal-900` already do.
- No animation is required. If any transition is added, it must be disabled under `prefers-reduced-motion: reduce`.

## Data model

None. The content is static in the web build.

## Errors

None at runtime: the section is static markup with no input and no network call.

## Security

- **Inputs:** none. No form, no query or hash parsing, no user content.
- **Trust boundaries:** none crossed. The content is a literal in the repository, rendered by Astro, which escapes text by default. Do not use `set:html`.
- **Secrets:** none.
- **Headers:** the existing CSP and security headers from `web/src/middleware.ts` apply unchanged and must not be relaxed. The section adds no script and no inline style.
- **Dependencies:** none added.

## Acceptance criteria

Every criterion lists how it is tested. "E2E" means Playwright in `e2e/tests/landing.spec.ts` against `docker compose up`, the same setup as the existing tests. Test names start with the AC id (for example `test('FAQ AC2: …')`; the `FAQ` prefix avoids confusion with FOGO-14's `AC1`–`AC3` in the same file).

- **AC1 — Section and heading.** On `/`, there is a region named "FAQ" (`getByRole('region', { name: 'FAQ' })`) that contains a level-2 heading with the exact name "FAQ". It is inside `<main>` and comes after the hero `#waitlist` section in document order. *Test: E2E.*
- **AC2 — Six questions, exact text, in order.** The FAQ region contains exactly six `<summary>` elements, whose trimmed text equals, in order, the six questions in the Content table. *Test: E2E (`locator('#faq summary').allTextContents()` compared with the expected array).*
- **AC3 — Answers hidden by default.** On first load every `<details>` in the FAQ is closed, and none of the six answers is visible (`toBeHidden()` on each answer, located by its exact text). *Test: E2E.*
- **AC4 — Opening shows the answer, exact text.** Clicking a question opens it and its answer becomes visible with the exact text from the Content table. Checked for all six questions (one loop), and each opened `<details>` shows only its own answer (the next question's answer is still hidden right after opening a question). *Test: E2E.*
- **AC5 — Keyboard.** Each question can be reached with Tab and toggled with the keyboard: focusing a `<summary>` and pressing Enter opens it and shows its answer; pressing Space on it then closes it and hides the answer again. The summary has the `button` role with the question as its accessible name (`getByRole('button', { name: '<question>' })` resolves inside the FAQ region). Checked on at least the first and the last question. Tab reachability: with the hero's "Join the waitlist" submit button focused (and enabled, after the page script loads), pressing Tab once moves focus to the first FAQ question. Nothing focusable sits between the hero form and the FAQ today; if a later section is inserted between them, that section's PR updates this test. *Test: E2E.*
- **AC6 — Works without JavaScript.** In a browser context with `javaScriptEnabled: false`, the FAQ region renders and clicking a question shows its answer. *Test: E2E (same pattern as the existing `N3` test).*
- **AC7 — No new scripts or inline styles.** The existing test `serves a strict CSP and no inline scripts or styles` still passes unchanged, and the FAQ markup contains no `<script>`, no `style=` attribute and no `on*=` handler. *Test: the existing E2E test, plus a check in the FAQ test that `#faq` inner HTML does not match `/<script|\sstyle=|\son[a-z]+=/i`.*
- **AC8 — Existing behavior unchanged.** All existing E2E tests (FOGO-14 `AC1`, `AC2`, `AC3`, `AC13`, the focus test, `N3`, CSP) and web/API unit tests pass without edits to their assertions. *Test: CI.*
- **AC9 — Gates green.** Lint and format (ESLint + Prettier in `web/` and `e2e/`), `astro check`, unit tests, E2E, and the security workflow (semgrep, gitleaks, trivy) pass in CI on the PR. *Test: CI.*
- **AC10 — Visual direction.** The FAQ matches the S1 visual direction above: dark rounded cards (16–24 px radius) without shadows, the ember accent only on the open/close indicator, uppercase display heading, visible focus ring on the questions, readable on a 375 px wide viewport without horizontal scroll. *Test: manual check by the human at The Pass (screenshot at 1280 px and 375 px attached to the PR by the Developer); horizontal scroll at 375 px is also asserted in E2E (`document.documentElement.scrollWidth <= 375` with the viewport set to 375×800).*

## Test plan

| Level | What | Where |
| --- | --- | --- |
| E2E | AC1–AC7, AC10 (no horizontal scroll) | `e2e/tests/landing.spec.ts`, new tests prefixed `FAQ AC<n>` |
| E2E (existing) | AC7, AC8 | existing tests, unchanged |
| Unit | none | The change has no logic: static markup and CSS. Its behavior is native browser behavior, checked end to end above. |
| CI | AC8, AC9 | `.github/workflows/ci.yml`, `.github/workflows/security.yml` (no change to CI files is needed) |
| Manual | AC10 (look and feel) | the human, with the PR screenshots |

## Size

| Part | Production lines (estimate) |
| --- | --- |
| `Faq.astro` (content array + markup) | ~40 |
| `index.astro` (import + render) | ~3 |
| `global.css` (section, cards, summary, indicator, answer, reduced motion) | ~65 |
| **Total** | **~110** |

Tests (~80 lines of E2E) do not count. One PR, well under the ~800-line guideline; no sub-issues. No carried review findings apply to this feature.

## Handoff notes

- **Developer:** follow the Markup rules exactly; the tests target roles and exact text. Keep the content verbatim. Attach the two screenshots (AC10) to the PR.
- **DevOps:** no infrastructure change needed. CI and the security workflow already cover `web/` and `e2e/`.
- **CISO:** no new inputs, endpoints, dependencies or secrets; the only security-relevant constraints are "no `set:html`", "no scripts" and "CSP unchanged" (AC7).
