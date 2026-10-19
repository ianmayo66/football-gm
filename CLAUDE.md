# Football GM Game

A browser-based football GM game (Madden franchise feel, Basketball GM depth). Everything runs client-side; leagues are stored in the browser.

## Where the instructions are

- `specs/` holds the build specs. **The specs are the source of truth.** Start every task by reading `specs/00-README.md`, then the spec files for the milestone you're working on.
- If a spec is unclear, contradicts another spec, or is missing something you need, stop and ask instead of guessing. Note the question in `specs/QUESTIONS.md`.
- Specs not yet written are listed in `specs/00-README.md`. Don't build those systems early; leave clean stubs.

## How to work

1. Build one milestone at a time, in the order in `specs/00-README.md`.
2. Before writing code for a milestone, write a short plan and wait for approval.
3. Every rule marked **TEST:** in a spec gets a unit test. Run the full test suite before saying a milestone is done.
4. Commit after each working step with a clear message.
5. At the end of a milestone, summarize in plain language what was built, what the tests show, and anything that didn't match the spec.

## Codebase rules (also in specs/00-README.md)

- TypeScript strict mode. React + Vite for UI. Game logic in a Web Worker. IndexedDB for storage. Vitest for tests.
- `src/core/` is pure game logic and never imports UI, worker or storage code.
- Every tunable number lives in `src/config/config.ts`, with a comment naming its spec section.
- All randomness goes through the seeded RNG. Never use `Math.random()`.
- Ratings are integers 0–99. Money is whole dollars.

## Design principles

- **Same-OVR players must develop differently** (Ian, 2026-10-19). Two 76 OVR rookies should not grow alike. Growth depends on how each player does in the sim: production, playing time, dev tier, training camps, and later the coach (spec 09). Every development or XP balance report shows this with its development variance table. See spec 04.
- **The league's talent landscape stays stable.** After 10 years, the league should look much like season 1.

## About the owner

The project owner designs the game but doesn't write code. Explain decisions in plain language, avoid jargon, and show results (test output, balance reports, screenshots) rather than describing code.
