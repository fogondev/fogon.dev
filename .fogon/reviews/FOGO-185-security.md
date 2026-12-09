# FOGO-185 — Security review (CISO)

- PR: fogondev/fogon.dev#2, head `3ea7952` (`38e1252` code + DevOps integration report; the report commit touches only `.fogon/reviews/`)
- Threat model: `.fogon/reviews/FOGO-185-design.md`
- Result: **approved**. No blocking findings, 1 non-blocking finding (S1).

## Scanners (CI, `security` workflow)

| Scanner | Run | Head | Outcome |
| --- | --- | --- | --- |
| gitleaks | 48234543829 | `3ea7952` | success — "no leaks found" |
| semgrep (`p/default`) | 48234543829 | `3ea7952` | success — 252 rules on 67 files, 0 findings |
| trivy fs (HIGH, CRITICAL) | 48234543829 | `3ea7952` | success — clean, no findings |

The previous head `38e1252` had the same green result (security run 48234127099, ci run 48234126966). The `ci` run on `3ea7952` (48234543857) was still in progress when I wrote this. That commit changes no code, so integration's green `ci` on `38e1252` still holds for the code.

## Criteria table

The integration verdict maps all ten ACs: AC1–AC7 and AC10 to named tests, and AC8–AC9 to CI with reasons. None is missing. Each named test exists in `e2e/tests/landing.spec.ts` at the head and exercises its criterion. The only additions to `e2e/tests/landing.spec.ts` are new tests (+97/−0), so the existing assertions, including the strict CSP test, are unchanged (AC7, AC8). No test writes to file descriptors or prints fake results.

## Manual review against the threat model

- **D1 (escaping):** `Faq.astro` renders `{item.q}` and `{item.a}` as Astro expressions, which are escaped. It uses no `set:html`, `innerHTML` or markup strings. **Resolved.**
- **D2 (links):** the answers are plain text, with no `<a>`. **Holds.**
- **CSP / inline code:** there is no `<script>`, no `style=` and no `on*=` attribute, and no component `<style>`. The CSS lives in `global.css`. `web/src/middleware.ts` and `astro.config.mjs` are unchanged.
- **Inputs, endpoints, secrets, dependencies:** none added. No `package.json` or lockfile changes.
- **Error messages, unsafe defaults:** not applicable (static markup).

## Findings

### Blocking

None.

### Non-blocking

- **S1 — AC5 does not assert the button role.** The spec's AC5 asks that `getByRole('button', { name: <question> })` resolve inside the FAQ region. The test locates `summary` by element and text instead. The Developer notes that Playwright gives `<summary>` no implicit role. Keyboard toggling and Tab reachability are still tested, and the markup follows the spec (plain text in `<summary>`). This is an accessibility-test gap, not a security issue. **Fix (optional):** assert the accessible name through `page.accessibility` or an aria snapshot, or have the Architect amend AC5.

## Verdict

Approved. The change is static, escaped markup with an unchanged CSP. The scanners are clean on the head under review, and every acceptance criterion is mapped to an existing test or CI gate.
