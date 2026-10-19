# Football GM

A browser-based football GM game. See `CLAUDE.md` and `specs/00-README.md`.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm test` | Run all unit tests |
| `npm run test:slow` | Run the slow tests (1,000 schedules) |
| `npm run typecheck` | Check types |
| `npm run report:ovr [seed]` | Build a 32-team test league and print its OVR distribution against the spec targets |
| `npm run calibrate [seed]` | Re-fit the OVR calibration numbers (paste the output into `src/config/config.ts`) |
| `npm run season [seed]` | Sim one season with stand-in results; print standings, playoffs and the draft order |
| `npm run dev` | Start the (placeholder) web page |
