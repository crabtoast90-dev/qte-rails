# Strike Rails (qte-rails)

When the user asks for ideas, options, or a plan, give them that and stop.

## The game
An on-rails party fight: Ren (wind swordsman) and Vesper (crossbow hunter) fight 2-3 skeletons. Targeting, turn order and attack choice are automatic; the player's only input is timed presses (tap anywhere / Space) graded perfect, good or miss, prompted by a ring shrinking onto the hit point. The prototype answers one question: **are timed presses still fun on fight 30 when they are the only input?** Gauntlet of 30 fights, checkpoints at 10/20/30, auto mode, fun taps after fights 5/15/30, a results screen. No dodging, upgrades, story or extra heroes (those go in `IDEAS.md`).
- Kits are modeled on Yasuo and Vayne (League of Legends); the docs may cite them, the screen never shows League names, art or sounds.

The user (Brian) is a game designer, not a programmer: report in plain language, no code. He makes design, feel and look calls; you make every technical call. Log his calls in `DECISIONS.md`; log yours there too, marked *(my call)*.

## How it's built
- **Sim first.** `src/fight/sim.js` is pure and seeded (no three.js, DOM, `Math.random` or clock). Presses enter as ms offsets from each perfect moment. The view (`src/view/`, `src/main.js`) only measures presses and shows events.
- **All numbers** in `src/fight/data.js`, changeable by name. `npm run sim` rewrites `BALANCE.md` against the targets there; quote its headline. Tuning answer = three candidate sets that hit every target; fix timing or structure before stats.
- **Shared files:** `src/fight/data.js` (attack and press data), `src/fight/sim.js` (sim core), `src/view/fight-view.js` + `src/view/presses.js` (fight view), plus `src/main.js`, `index.html`, `src/style.css`, `scripts/check.mjs`, `scripts/sim.mjs`.
- Press timing on phones follows `DECISIONS.md` ("MAJOR: press timing"): event timestamps, one-frame display correction, sound and vibration as feedback only.
- Models only from the game kit's `assets/` (practice-rpg `game-kit/`), credited in `CREDITS.md` the same day; never fetch art mid-session. VFX and sounds are made in code.
- Hooks: `?test` (manual clock; `__game.advance(ms)`, `__game.pressAt(ms)`), `?seed=N`, `?fight=N`, `?mode=fight`, `?tune=heroes.ren.power:40`, `?debug`; `__game.state()` / `stateText()`.

## Self-check and merge
`npm run check` builds, plays the fight headless on laptop (real Space) and phone (real taps), saves screenshots to `check-output/`, and fails on console errors, presses graded unlike the aim, a fight different from Node, or an on-screen length off the sim's by >4%. `npm run check -- --url=https://crabtoast90-dev.github.io/qte-rails/` checks the live site. Open the screenshots and say in one line what you see before merging.
Work on your own branch; check passes, screenshots opened, rebase, recheck if main moved, merge one branch at a time. A lane that touches shared files (or whose check failed once) gets a fresh-eyes reviewer agent on the diff, screenshots and BALANCE.md before merge. Every push to `main` deploys to https://crabtoast90-dev.github.io/qte-rails/.
Kit upkeep: if this project teaches something new or improves the starter, update `game-kit/` in practice-rpg and merge it to its main.

## End of every session
Ask for fresh fun and look scores (1-5), "Did a perfect press feel great?" and "Anything annoy you this session?". Write the `LOG.md` row (time columns `-`), commit, then as the very last step run `npm run log-time -- --row="<session name>" --session=<session id>` and commit `timelog/` and `LOG.md`.
