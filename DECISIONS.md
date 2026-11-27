# Decisions

One dated line per decision. Lines marked *(my call)* are technical or naming calls Claude made; the user can overturn any of them.

## Brief (Brian's calls, 2026-11-27)
- 2026-11-27: The game: an on-rails party fight where timed presses are the only input. It tests one question: are timed presses still fun on fight 30 when they are all you do?
- 2026-11-27: Two heroes (Ren, Gale Blade; Vesper, Night Hunter) vs 2-3 skeletons. Targeting, turn order and attack choice are automatic. Each hero cycles three attacks in a fixed order.
- 2026-11-27: Presses graded perfect (within 70 ms), good (within 150 ms) or miss. A miss ends the attack; damage already landed stays. Good is about 70% of perfect. Prompt: a ring shrinking onto the hit point, readable with sound off. Tap anywhere (phone) or Space (laptop).
- 2026-11-27: Gauntlet of 30 fights, health carries over, 25% heal between fights, fights 10/20/30 add a bigger skeleton and are checkpoints, a wipe restarts from the last checkpoint. Auto mode = every press good. Fun taps after fights 5, 15, 30.
- 2026-11-27: Feel target: the perfect press (hit-stop, flash, sound, vibration). Polish goes to press timing, cut-in and the hit, not the arena.
- 2026-11-27: Kits modeled on Yasuo and Vayne (League of Legends); names and models on screen are original.
- 2026-11-27: Stack and workflow from the game kit's starter (three.js pinned, Vite, Pages on push to main, `npm run check`, `npm run sim` → BALANCE.md, `npm run log-time`).

## Playtest of the feel slice (Brian, 2026-11-27)
- 2026-11-27: Fun 2.9, look 2.6. A perfect press felt "good, not great". The slice is **too fast**: "constantly in this QTE check" with no moment to breathe. Wanted: more ceremony on each attack, longer downtime between attacks, and downtime between fights to break things up and inject new context and variance. This comes before the gauntlet (PLAN A2).

## MAJOR: press timing on a phone (2026-11-27)

The problem: a press is judged in milliseconds, but a phone adds delay between the finger and the code (touch handling), between the code and the screen (one or more frames), and between the code and the speaker (audio output buffer). Vibration support differs by phone. Three approaches:

**A. Judge against the screen, using the input event's own timestamp.** Listen to `pointerdown` (fires at finger-down, no 300 ms click delay on a page with a mobile viewport) and Space `keydown`, and use each event's `timeStamp`, which is on the same clock as the animation frame, so a press is measured when it happened, not when the next frame got round to it. Subtract an estimate of display lag (one measured frame) because the player sees the ring a frame late. Sound and vibration are feedback only, fired the moment the press is judged.
- Sources: https://developer.mozilla.org/en-US/docs/Web/API/Event/timeStamp (same clock as `performance.now()`), https://developer.chrome.com/blog/300ms-tap-delay-gone-away (no tap delay with `width=device-width`), https://developer.mozilla.org/en-US/docs/Web/API/Element/pointerdown_event
- Pros: works with the sound off (the brief requires it); no setup step; already proven in practice-rpg's duel (`src/view/timing.js`, "works and feels good on laptop"). Cons: each phone's true touch-to-screen lag differs by roughly 1-3 frames (17-50 ms); with a 70 ms perfect window that is noticeable on a slow phone but not fatal.

**B. Run the attack on the audio clock.** Schedule each beat's tick sound ahead on `AudioContext.currentTime` and judge presses against the audio clock, correcting by `outputLatency` (the classic web rhythm-game method).
- Sources: https://web.dev/articles/audio-scheduling, https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency
- Pros: beats are sample-exact and the sound lines up with the beat. Cons: the brief says the ring must be readable with the sound off, so the screen is the cue anyway; `outputLatency` is missing on Safari (iPhone), so the correction is a guess there; iOS also keeps audio muted until the first tap.

**C. Per-phone calibration, on top of A.** A short "tap with the flash" test measures this phone's real lag and stores it (osu!'s offset wizard does the same for its players).
- Sources: https://osu.ppy.sh/wiki/en/Client/Options/Offset_wizard; practice-rpg's `calibrate()` in `src/view/timing.js` (tap-to-the-flash, median of 6 taps)
- Pros: removes each phone's own bias. Cons: an extra screen before playing; noisy if the player taps lazily; worth it only if presses feel "off" on Brian's phone.

**Vibration:** `navigator.vibrate` works on Android Chrome but **not on iPhone Safari at all** (https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate, compatibility table). There is no web API for iPhone haptics, so an iPhone gets hit-stop, flash and sound but no buzz.

**Pick: A now, with C's calibration ready to switch on in the tuning lane if a phone feels off.** *(my call)* A is the only one that keeps the screen as the cue (sound-off rule), it is the approach already working in practice-rpg, and it needs no extra screen. Sound plays at the press as feedback (WebAudio, unlocked on the first tap), vibration fires where the phone supports it.

## Cross-check of the starting windows against practice-rpg's RESEARCH.md (2026-11-27)
- practice-rpg's addition window (from The Legend of Dragoon's code) is 150 ms wide in total (±75 ms), its parry 150 ms and dodge 220 ms in total. Our **perfect ±70 ms** (140 ms wide) matches those closely. Our **good ±150 ms** (300 ms wide) is far more generous than anything there; that is fine for a "you still landed it" grade, since a good press is not the feel target.

## My calls so far
- 2026-11-27 *(my call)*: Windows are measured either side of the perfect moment: |offset| ≤ 70 ms perfect, ≤ 150 ms good, else miss. A press while no ring is on screen is ignored; a press with a ring on screen but outside the good window is a miss ("Early"). No press by the end of the good window is a miss ("Late").
- 2026-11-27 *(my call)*: Good = **75%** of a perfect hit, not exactly 70%. With 70%, the three perfect-only bonuses (launch, crit, max-health bolt) could add under 8% before auto (all good) drops below the 65% floor; 75% leaves room for bonuses you can feel. Change `grades.goodMult` to 0.7 if you want it exact.
- 2026-11-27 *(my call)*: Hit-stop freezes the figures and the camera shake, not the press timeline, so each attack's rhythm is the same whether you hit perfect or good.
- 2026-11-27 *(my call)*: Heroes always hit the front skeleton; if it falls mid-attack, the remaining presses move on to the next one. Skeletons pick a hero at random (seeded).
- 2026-11-27 *(my call)*: Each hero's attack cycle restarts every fight (Ren always opens with Gale Cut, Vesper with Silver Volley), so openings are learnable.
- 2026-11-27 *(my call)*: Turn order by speed (an action gauge, as in the starter): heroes are faster than skeletons, so they act about 1.3x as often.
- 2026-11-27 *(my call)*: A hero downed in a won fight comes back with the between-fight 25% heal. A wipe restarts the last checkpoint fight reached (10, 20 or 30; fight 1 before that) with both heroes at full health.
- 2026-11-27 *(my call)*: Roll Shot's first press (the roll) also fires a small bolt, so every press lands a hit you can see.
- 2026-11-27 *(my call)*: Final Gust's crit multiplies its last hit by 1.5, only when all five presses are perfect.
- 2026-11-27 *(my call)*: Sloppy bot = 20% perfect, 50% good, 30% miss (the brief fixes only the 30% miss).
- 2026-11-27 *(my call)*: Models: Ren = KayKit Rogue_Hooded with a one-handed sword; Vesper = KayKit Ranger with a one-handed crossbow; skeletons = KayKit Skeleton Warrior, Minion, Rogue, Mage; the bigger checkpoint skeleton is a Warrior scaled up with an axe.
- 2026-11-27 *(my call)*: The gauntlet rules already live in the sim (so BALANCE.md can test every target tonight); the gauntlet screens come in Lane B.
- 2026-11-27 *(my call)*: Working title **Strike Rails** (repo qte-rails). Skeletons on screen: Bone Minion, Bone Warrior, Bone Rogue, Bone Mage, Bone Brute.
- 2026-11-27 *(my call)*: The cut-in is a hero-coloured band with the hero, the attack name and one dot per press, 0.5 s; the scene dims behind it. Each ring shows its press count as pips under the target, filling white (perfect), hero colour (good) or grey (miss).
- 2026-11-27 *(my call)*: Feel numbers (all in `GAME.feel`): hit-stop 90 ms perfect / 35 ms good, white flash 0.32 perfect, camera shake, vibration 35 ms perfect / 12 ms good; a ring starts closing 700 ms before its perfect moment, up to 3 rings show at once.
- 2026-11-27 *(my call)*: The first tuning set (skeleton attack x0.6 of my first guess, +2.5% per fight) passes 7 of 8 targets; the skilled bot is too safe (100% finish with 0-1 wipes vs 60-80%). Left for the tuning lane (PLAN C2).
- 2026-11-27 *(my call)*: After the fresh-eyes review: rings are drawn at the current time (they were a frame behind, which would have judged every real press about 17 ms late); a missed press is called 30 ms after the good window closes (`timing.timeoutGraceMs`), so a press already on its way still counts; only the first finger / left mouse button presses; the check now runs the laptop fight with a forced 17 ms correction and must see an early miss.
- 2026-11-27: Brian asked to build A2 in the setup session.
- 2026-11-27 *(my call)*: A2 pacing. A hero turn is now: wind-up (Ren runs to the target, Vesper steps up and aims, a hero-coloured ring marks the target) → cut-in → presses → finisher (the follow-through, "n/n" and the attack's total; every press perfect = FLAWLESS, the world slows to 30% for 0.65 s with a chime) → return (step back home) → a quiet gap. Skeleton turns also end with the gap. A perfect last press gets a longer freeze (170 ms), a camera kick, a deep boom and a double buzz; every perfect throws a white shockwave out of the ring.
- 2026-11-27 *(my call)*: Three pace presets, switchable on the page with `?pace=brisk|steady|calm`; **steady** is the default. The plan asked to show options before building; Brian said build, so all three are built and he picks by playing them.
- 2026-11-27 *(my call)*: The fight-length (30-45 s) and gauntlet-length (18-25 min) targets were not changed; at steady pace fights now average 54 s and the gauntlet 30 min. Brian's call: keep fights as long and cut skeleton health (fewer presses per fight), or raise the targets.
- 2026-11-27 *(my call)*: After the A2 review: the attack that wins (or loses) the fight goes straight from its finisher to the result (no walk back), so Victory comes 1.5 s after the finisher. FLAWLESS counts every press made, so a perfect killing blow that ends an attack early is still flawless. The paced timings live only in `paces` (pace applied first, then `?tune`), so "steady finisher to 900" and `?tune=timing.finisherMs:900` both work. The check now verifies every beat's order and length and that each press's verdict word is on screen.
