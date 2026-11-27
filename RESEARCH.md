# Research

No new research pass for this game (brief). This file records what the design copies and the one cross-check the brief asked for.

## Sources the kits are modeled on (docs only; never on screen)
- Ren is modeled on **Yasuo** (League of Legends): wind swordsman, a three-hit thrust that knocks up on its third cast, dashes, a finisher on airborne targets. https://wiki.leagueoflegends.com/en-us/Yasuo — best guess (design inspiration, no numbers copied).
- Vesper is modeled on **Vayne** (League of Legends): night hunter with a crossbow, a tumble then an empowered shot, a third hit dealing max-health damage, a bolt that pins (stuns). https://wiki.leagueoflegends.com/en-us/Vayne — best guess (design inspiration, no numbers copied).

## Timing cross-check
- The starting windows (perfect ±70 ms, good ±150 ms) were checked against practice-rpg's `RESEARCH.md` (https://github.com/crabtoast90-dev/practice-rpg/blob/main/RESEARCH.md): its addition window is 150 ms wide (from The Legend of Dragoon's decompiled code, confirmed), its parry 150 ms and dodge 220 ms (best guess). Our perfect window (140 ms wide) matches; our good window is deliberately looser. See `DECISIONS.md`.
