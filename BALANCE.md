# Balance report

Written by `npm run sim` on 2026-11-27 16:47 UTC. Do not edit by hand. Numbers live in `src/fight/data.js`.

## Headline

**7 of 8 targets pass.** Skilled bot finishes with 0-1 wipes miss.

- All-perfect bot clears with no wipe: 100% (target 95-100%) **PASS**
- Skilled bot finishes with 0-1 wipes: 100% (target 60-80%) **FAIL** (too high)
- Auto damage per attack vs all-perfect: 70.1% (target 65-75%) **PASS**
- Auto wipes per gauntlet: 2.8 (target 1-3) **PASS**
- Sloppy bot wipes per gauntlet: 26 (target 4 or more) **PASS**
- Fight length (skilled): 33.7 s (target 30-45 s) **PASS**
- Presses per fight (skilled): 26.2 (target 25-45) **PASS**
- Gauntlet length (skilled): 19.6 min (target 18-25 min) **PASS**

## The bots

400 seeded gauntlets per bot (seeds 1-400). Bots press perfect / good / miss at these rates: all-perfect bot 100/0/0; skilled bot 75/20/5; auto (every press good) 0/100/0; sloppy bot 20/50/30.

| bot | wipes per gauntlet | no wipe | 0-1 wipes | finished | fight | presses per fight | gauntlet | damage per attack |
|---|---|---|---|---|---|---|---|---|
| all-perfect bot | 0.0 | 100% | 100% | 100% | 28.1 s | 22.9 | 16.5 min | 78.4 (100%) |
| skilled bot | 0.2 | 79% | 100% | 100% | 33.7 s | 26.2 | 19.6 min | 64.7 (82%) |
| auto (every press good) | 2.8 | 0% | 26% | 100% | 41.1 s | 33.1 | 36.8 min | 54.9 (70%) |
| sloppy bot | 26.0 | 0% | 0% | 0% | 63.6 s | 38.8 | 197.6 min | 29.5 (38%) |

Gauntlet time includes replays after wipes and 5 s between fights. A bot that wipes 26 times gives up (counted as not finished), so a wipe count at that cap means "never finishes", not an exact number. Damage per attack is before overkill is cut off (the attack's full power), averaged over the attacks each bot actually made.

## Where the wipes happen

- skilled bot: fight 30 (0.2 per gauntlet), fight 29 (0.0 per gauntlet), fight 28 (0.0 per gauntlet).
- auto (every press good): fight 29 (1.2 per gauntlet), fight 30 (1.0 per gauntlet), fight 28 (0.4 per gauntlet), fight 27 (0.1 per gauntlet), fight 26 (0.0 per gauntlet).

## Each attack (skilled bot, whole gauntlet)

| attack | hero | presses | used per fight | perfect | good | miss |
|---|---|---|---|---|---|---|
| Gale Cut | Ren | 3 | 2.0 | 75% | 20% | 5% |
| Dash Flurry | Ren | 4 | 1.6 | 75% | 20% | 5% |
| Final Gust | Ren | 5 | 1.4 | 75% | 20% | 5% |
| Silver Volley | Vesper | 3 | 1.7 | 75% | 20% | 5% |
| Roll Shot | Vesper | 2 | 1.5 | 75% | 20% | 5% |
| Pin Bolt | Vesper | 1 | 1.1 | 75% | 20% | 5% |

## Fight 1 (the feel slice: Ren and Vesper vs 2 skeletons)

- all-perfect bot: wins 100%, 18.4 s, 17.0 presses, hero turns 5.0, skeleton turns 2.0; damage share Ren 66% / Vesper 34%.
- skilled bot: wins 100%, 21.8 s, 17.6 presses, hero turns 6.3, skeleton turns 2.7; damage share Ren 59% / Vesper 41%.
- auto (every press good): wins 100%, 24.6 s, 21.0 presses, hero turns 7.0, skeleton turns 3.0; damage share Ren 63% / Vesper 37%.
- sloppy bot: wins 100%, 43.3 s, 27.9 presses, hero turns 13.9, skeleton turns 6.9; damage share Ren 52% / Vesper 48%.

Same seed, same fight: yes (seed 7 run twice gives identical events).
