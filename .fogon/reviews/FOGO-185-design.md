# FOGO-185 — Design review (CISO)

- Spec: `.fogon/specs/FOGO-185.md` at `9ec1bf1` on `fogon/FOGO-185`
- Contract: none (no endpoint added or changed). ADR: none new; ADR 0001 applies.
- Result: **approved**. No blocking findings; 3 non-blocking notes (D1–D3) that I will check at security_review.

## Threat model

| Item | Assessment |
| --- | --- |
| Assets | The landing page's integrity and its existing security headers (CSP, nosniff, referrer policy from `web/src/middleware.ts`). No data, no secrets. |
| Inputs | None. No form, no query or hash parsing, no user content. The six Q&As are repository literals. |
| Trust boundaries | None crossed. Content goes from the repo to Astro's server render, which escapes `{}` expressions by default. |
| Data stored | None. |
| Secrets | None. |
| New dependencies | None (production or dev). |
| Abuse cases | XSS via raw HTML rendering (`set:html`): forbidden by the spec. CSP weakening to fit inline styles or scripts: forbidden, CSP unchanged (AC7), and `astro.config.mjs` already sets `inlineStylesheets: 'never'` and `assetsInlineLimit: 0`, so a component `<style>` is emitted as an external file. Event-handler attributes: forbidden, checked by the AC7 regex on `#faq`. Enumeration, injection, rate abuse, authorization: not applicable (no endpoint). |
| Clickjacking / framing | Covered by the existing `frame-ancestors 'none'`. |

Each threat that applies has a stated handling in the spec (§Behavior Markup rules, §Security) and a matching acceptance criterion (AC6 no-JS, AC7 no scripts / inline styles / handlers, AC8 existing CSP test unchanged, AC9 security workflow green).

## Findings

### Blocking

None.

### Non-blocking

- **D1 — Render the content only through escaped expressions.** The spec forbids `set:html`; also avoid `<Fragment set:html>` and building markup strings in `faq.ts`. Render question and answer as `{item.q}` / `{item.a}` text. I will grep the diff for `set:html`, `innerHTML` and `<script` at security_review.
- **D2 — Keep the answers link-free.** Answers 1 and 6 mention `github.com/fogondev` and "Join the waitlist" as plain text (the spec's choice). If a later change turns them into links, external links need `rel="noopener noreferrer"` and must not add `target="_blank"` without it. Out of scope now; noted so it is not lost.
- **D3 — Factual product claims.** Answers 1 and 4 make claims (MIT or Apache 2.0; isolated sandbox, code stays local). The human fixed this content; answer 1 matches the `LICENSE-MIT` and `LICENSE-APACHE` files in `fogondev/fogon`. Not a security control; no change requested.

No earlier non-blocking findings from FOGO-14 (S1–S4, N5, N9) apply to this feature: it touches neither the API, the images, the fonts nor the waitlist data.

## Verdict

Approved. The feature is static, escaped markup with no inputs, no new dependencies and an unchanged CSP. The security-relevant constraints are stated and covered by AC6–AC9.
