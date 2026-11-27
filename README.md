# Strike Rails

**Play: https://crabtoast90-dev.github.io/qte-rails/** (tap anywhere on a phone, Space on a laptop; `?debug` shows FPS, `?seed=N` changes the dice, `?fight=N` plays gauntlet fight N's line-up, `?tune=heroes.ren.power:40` tries a number by name)

An on-rails party fight where timed presses are the only input. Prototype question: are they still fun on fight 30?

How it was built and why: `PLAN.md` (what shipped), `DECISIONS.md` (every call), `BALANCE.md` (the sim's report), `LOG.md` (sessions, time and scores), `RESEARCH.md` (sources).

## For developers
- Run locally: `npm install`, then `npm run dev`.
- Self-check: `npm run check` (builds, plays the fight headless on laptop and phone, screenshots to `check-output/`). `npm run check -- --url=https://crabtoast90-dev.github.io/qte-rails/` checks the live site.
- Balance report: `npm run sim` (rewrites `BALANCE.md`). All numbers are in `src/fight/data.js`.
- Code: `src/fight/sim.js` is the pure, seeded sim; `src/view/` only shows what it decided.
- Session time: `npm run log-time` (see `CLAUDE.md`).
