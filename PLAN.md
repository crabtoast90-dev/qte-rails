# Plan

Each item can be pasted alone into a fresh builder session. Every session reads `CLAUDE.md` first, follows the merge rule, adds steps to `npm run check` for what it builds, and reruns `npm run sim` if it touches the sim or the data file.

**Shared files** (named per item): the attack and press data `src/fight/data.js`; the sim core `src/fight/sim.js`; the fight view `src/view/fight-view.js` + `src/view/presses.js`; and `src/main.js`, `index.html`, `src/style.css`, `scripts/check.mjs`, `scripts/sim.mjs`. A lane that touches shared files gets a fresh-eyes reviewer agent (one that did not build it) reading the diff, the screenshots and BALANCE.md before merge; so does any lane whose check failed once. Lanes B and C can run in parallel; the second to merge rebases and reruns the check.

## Lane A: the feel slice plus the shared core (setup session)
- [x] **A1. Setup and feel slice.** Starter from the game kit, sim core (turns, the six attacks, press grading, skeletons, gauntlet rules for the report), first BALANCE.md, one playable fight (Ren and Vesper vs 2 skeletons) with the cut-in, shrinking-ring prompt, graded presses with hit-stop, flash, sound and vibration; Pages deploy. Files: all of the above (creates every shared file).
  *Done when:* the check passes on the live URL and Brian has played the slice on his phone.

- [x] **A2. Pacing and ceremony (from Brian's playtest: "too fast, no moment to breathe").** Before B1 and C2. Give each attack a wind-up beat before the first ring (hero steps forward, a held pose, the target is marked), a finisher beat after the last press (follow-through, the damage total, a short slow-mo on a perfect finish), and longer gaps between turns, so presses come in bursts with rest between them. Make a perfect press feel great, not just good (bigger hit-stop on the last press, a stronger finisher sound). Offer Brian 2-3 pacing options with the sim's new fight length and presses-per-minute for each before building. The downtime *between fights* (new context and variance) belongs to B1. Files: SHARED `src/fight/data.js` (timing), `src/fight/sim.js` (time model), `src/view/fight-view.js`, `src/view/feel.js`, `scripts/check.mjs`; rerun `npm run sim` (fight-length and gauntlet-length targets may need Brian's new numbers).
  *Done when:* Brian replays the slice and says it breathes; the check's on-screen length still matches the sim. (Merged 2026-11-27 with three paces, `?pace=brisk|steady|calm`; waiting on Brian's verdict and his call on the fight-length targets.)

## Lane B: the 30-fight gauntlet
- [ ] **B1. Gauntlet run.** After A2. Between fights: a real breather that brings new context and variance (Brian's playtest), e.g. a short scene of the heroes walking on, the next line-up revealed, a changing condition; pitch options first. Chain fights 1-30 from `GAME.gauntlet` on screen: health carries over, 25% heal screen between fights, bigger skeleton on 10/20/30, a wipe restarts the last checkpoint (rules already in `runGauntlet` in the sim: reuse them, don't re-write them). A between-fights card shows fight number, heal and a "Next fight" tap. `?fight=N` already starts at a fight. Files: new `src/view/gauntlet-view.js`; SHARED `src/view/fight-view.js` (an `onEnd` hook instead of the result banner), `src/main.js`, `index.html`, `src/style.css`, `scripts/check.mjs`.
  *Done when:* the check plays fights 1-3 and a forced wipe at fight 10 (`?fight=10&tune=...`) on laptop and phone, the run matches `runGauntlet`-style replay in Node, and screenshots show the heal card and the checkpoint restart.
- [ ] **B2. Fun taps and the results screen.** After B1. After fights 5, 15 and 30 a one-tap 1-5 fun score (saved in `localStorage`); the results screen after fight 30 shows wipes, press grades per attack (perfect / good / miss per attack, from the sim's events) and the three fun scores. Files: `src/view/gauntlet-view.js`, new `src/view/results-view.js`; SHARED `index.html`, `src/style.css`, `scripts/check.mjs`.
  *Done when:* the check taps a score at fights 5, 15 and 30 (using `?fight=` and `?tune` to get there fast) and the results screenshot shows all three scores and a grade table matching the Node replay.

## Lane C: auto mode plus tuning
- [ ] **C1. Auto mode.** After A1. A switch on the between-fights card (and the start screen) that lands every press as good and never perfect, through the same press path as a player (offsets inside the good window), so the sim's `auto` bot is what you see. Files: new `src/view/auto.js`; SHARED `src/view/presses.js`, `src/main.js`, `index.html`, `scripts/check.mjs`.
  *Done when:* the check plays one fight in auto with no input, every press is graded good, and the fight matches Node's `auto` bot replay.
- [ ] **C2. Tuning.** After C1. Bring every BALANCE.md target to PASS (the first report fails one: the skilled bot is too safe). Fix timing or structure before stats (ideas: enemy damage variance, a stronger checkpoint skeleton, fewer heals). Offer Brian three candidate sets that each hit every target; apply his pick. Files: SHARED `src/fight/data.js`, maybe `src/fight/sim.js`, `scripts/sim.mjs`.
  *Done when:* `npm run sim` shows all targets PASS and DECISIONS.md logs the chosen set.
- [ ] **C3. Phone calibration (only if a phone feels off).** Switch on approach C from DECISIONS.md: a tap-with-the-flash test (lift practice-rpg's `calibrate()`), stored per device. Files: SHARED `src/view/presses.js`, `src/main.js`, `index.html`.
  *Done when:* the check runs the calibration with scripted taps and the stored offset changes the grading by that amount.

## Ship
- [ ] **E1. Playtest fixes.** After Brian's gauntlet playtest. Each note becomes a line here first.
- [ ] **E2. Release.** Last. Live-site check, README and CREDITS complete, LOG.md up to date, final `npm run sim`, unused models removed from `public/`.
