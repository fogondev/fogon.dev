# FOGO-193 QA report (head 44acd3e2f5fbbefc373d95c7154bf3e3eb0f7e5b)

- AC1: passed. Diff shows the new item is the last element of `items` in `web/src/components/Faq.astro`, right after "Can I use it today?". Test: `web/test/faq.test.ts`.
- AC2: passed. Question is exactly `How do I follow progress?` (diff + vitest).
- AC3: passed. Answer is exactly `Read the devlog and star fogondev/fogon on GitHub; every release is announced there.`
- AC4: passed. Only the data array changed; the shared `items.map` markup renders it, no CSS or components added. `pnpm build` in `web/` completes without errors; the built server chunk contains the new question.
- AC5: passed. The diff touches no existing entry; vitest checks the original six keep their order. `pnpm vitest run`: 15/15 pass.

Not tested: the Playwright e2e suite (needs a browser and a running server); its FAQ test was updated to seven entries and is covered by the CI gate.
