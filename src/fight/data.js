// Every number the game uses lives here. Ask for changes by name ("Ren power to 24",
// "Pin Bolt beats to 1400"). Times are in milliseconds. The sim (sim.js) and the view
// (src/view/) both read this file; never hard-code a number anywhere else.
// The hero kits are modeled on Yasuo (Ren) and Vayne (Vesper) from League of Legends;
// the names and models on screen are original.

export const GAME = {
  // How a press is graded: |offset from the perfect moment| in ms. Brief: 70 / 150.
  // goodMult: a good press deals this share of a perfect one (brief: "about 70%"; 75% is my
  // call, see DECISIONS.md).
  grades: { perfectMs: 70, goodMs: 150, goodMult: 0.75 },

  // The two heroes. model = a FIGURES key in src/view/units.js. A hero's turn plays the
  // next attack in its fixed cycle; the cycle restarts every fight.
  heroes: {
    ren: { name: 'Ren', title: 'Gale Blade', model: 'ren', hp: 560, power: 26, speed: 120, color: '#5fe0c8', attacks: ['galeCut', 'dashFlurry', 'finalGust'] },
    vesper: { name: 'Vesper', title: 'Night Hunter', model: 'vesper', hp: 480, power: 30, speed: 115, color: '#b88cff', attacks: ['silverVolley', 'rollShot', 'pinBolt'] },
  },

  // The six attacks. beats: ms from the attack starting (after the cut-in) to the first
  // perfect moment, then ms between perfect moments. hits: damage per press as a multiple
  // of the hero's power. Perfect-only extras: launch (that press's hit x mult), crit (the
  // last hit x mult, only if every press was perfect), maxHpBonus (adds % of the target's
  // max health), stun (the target skips its next turn).
  attacks: {
    // Ren (Yasuo-like). Gale Cut: three presses on an even beat; a perfect third launches.
    galeCut: { name: 'Gale Cut', hero: 'ren', beats: [750, 480, 480], hits: [0.9, 0.9, 1.2], launch: { press: 3, mult: 1.4 } },
    // Dash Flurry: four fast dash-strikes.
    dashFlurry: { name: 'Dash Flurry', hero: 'ren', beats: [750, 300, 300, 300], hits: [0.7, 0.7, 0.7, 0.7] },
    // Final Gust: five presses that speed up; crits only if all five are perfect.
    finalGust: { name: 'Final Gust', hero: 'ren', beats: [750, 520, 420, 340, 280], hits: [0.6, 0.6, 0.7, 0.8, 1.2], crit: { mult: 1.5 } },
    // Vesper (Vayne-like). Silver Volley: quick-quick-pause-hit; a perfect third adds max-health damage.
    silverVolley: { name: 'Silver Volley', hero: 'vesper', beats: [750, 240, 620], hits: [0.7, 0.7, 1.1], maxHpBonus: { press: 3, percent: 5 } },
    // Roll Shot: two off-beat presses, a roll (with a quick bolt) then the shot.
    rollShot: { name: 'Roll Shot', hero: 'vesper', beats: [750, 360], hits: [0.5, 1.5] },
    // Pin Bolt: one press after a long wind-up; perfect stuns the target for its next turn.
    pinBolt: { name: 'Pin Bolt', hero: 'vesper', beats: [1300], hits: [1.9], stun: { press: 1 } },
  },

  // Kit skeletons. Their turn: hit one hero (picked at random) for atk x (1 ± spread).
  skeletons: {
    minion: { name: 'Bone Minion', model: 'minion', hp: 160, atk: 18, speed: 85 },
    warrior: { name: 'Bone Warrior', model: 'warrior', hp: 215, atk: 20, speed: 90 },
    rogue: { name: 'Bone Rogue', model: 'rogue', hp: 175, atk: 24, speed: 100 },
    mage: { name: 'Bone Mage', model: 'mage', hp: 160, atk: 26, speed: 80 },
    brute: { name: 'Bone Brute', model: 'brute', hp: 455, atk: 31, speed: 75 }, // the bigger checkpoint skeleton
  },

  // The 30-fight gauntlet. Each fight's skeletons, front first (heroes hit the front one).
  // Skeleton hp and atk grow by these % per fight after the first.
  gauntlet: {
    fights: [
      ['minion', 'warrior'], ['warrior', 'minion'], ['rogue', 'minion'], ['warrior', 'mage'], ['minion', 'minion', 'warrior'],
      ['warrior', 'rogue'], ['minion', 'mage', 'minion'], ['warrior', 'warrior'], ['rogue', 'mage'], ['brute', 'minion', 'minion'],
      ['warrior', 'mage'], ['minion', 'rogue', 'minion'], ['warrior', 'warrior'], ['rogue', 'mage', 'minion'], ['warrior', 'rogue'],
      ['minion', 'mage', 'warrior'], ['rogue', 'rogue'], ['warrior', 'mage', 'minion'], ['warrior', 'rogue', 'minion'], ['brute', 'warrior', 'mage'],
      ['rogue', 'mage'], ['warrior', 'minion', 'rogue'], ['mage', 'mage'], ['warrior', 'rogue', 'mage'], ['rogue', 'rogue', 'minion'],
      ['warrior', 'warrior', 'mage'], ['rogue', 'mage', 'rogue'], ['warrior', 'mage', 'mage'], ['rogue', 'warrior', 'rogue'], ['brute', 'warrior', 'rogue'],
    ],
    checkpoints: [10, 20, 30], // a wipe restarts the last of these reached (fight 1 before 10)
    healPercent: 25, // of max health, between fights; also brings a downed hero back
    hpGrowthPercent: 1.0,
    atkGrowthPercent: 2.5,
  },

  rules: {
    actionGauge: 10000, // a unit acts every actionGauge / speed (lower acts sooner)
    enemySpread: 0.15, // a skeleton hit rolls atk x (1 ± spread)
    maxTurns: 400, // safety stop for one fight
    maxWipes: 25, // safety stop for one gauntlet (a bot this bad never finishes)
  },

  // Pacing on screen. The sim adds these up to estimate fight and gauntlet length, and the
  // view plays them exactly, so the check can compare the two.
  // A hero's turn: windup (step in, target marked) -> cut-in -> presses -> finisher (follow-
  // through, damage total, slow-mo on a flawless attack) -> return (step back) -> turnGap.
  // A skeleton's turn: enemyTurn -> turnGap. The pace presets below override these by name.
  timing: {
    fightIntroMs: 1200, // fight start: skeletons appear, "Fight!"
    windupMs: 600, // the hero steps in and the target is marked, before the cut-in
    cutInMs: 500, // the hero's attack-name cut-in (brief: 0.4-0.6 s)
    finisherMs: 800, // after the last press (or the miss): follow-through and the damage total
    returnMs: 450, // the hero steps back home
    turnGapMs: 450, // quiet between any two turns
    enemyTurnMs: 1500, // a skeleton's whole turn (brief: 2 s or less)
    stunTurnMs: 600, // a stunned skeleton's skipped turn
    timeoutGraceMs: 30, // a missed (late) press is called this long after the good window closes
    fightOutroMs: 1500, // last skeleton falls -> result
    betweenFightsMs: 5000, // gauntlet only: heal, fun tap, next fight (estimate for the sim)
  },

  // Pace presets (Brian's playtest: "too fast, no moment to breathe"). pace picks the default;
  // ?pace=brisk|steady|calm switches on the page; npm run sim reports all three.
  pace: 'steady',
  paces: {
    brisk: { windupMs: 300, finisherMs: 550, returnMs: 300, turnGapMs: 250, enemyTurnMs: 1300 },
    steady: { windupMs: 600, finisherMs: 800, returnMs: 450, turnGapMs: 450, enemyTurnMs: 1500 },
    calm: { windupMs: 900, finisherMs: 1100, returnMs: 600, turnGapMs: 750, enemyTurnMs: 1700 },
  },

  // Bots for npm run sim: the share of presses (%) that come out perfect / good / miss.
  bots: {
    perfect: { label: 'all-perfect bot', perfect: 100, good: 0, miss: 0 },
    skilled: { label: 'skilled bot', perfect: 75, good: 20, miss: 5 },
    auto: { label: 'auto (every press good)', perfect: 0, good: 100, miss: 0 },
    sloppy: { label: 'sloppy bot', perfect: 20, good: 50, miss: 30 },
  },

  // Targets the user set; npm run sim says pass / fail for each in BALANCE.md.
  targets: {
    perfectNoWipe: { min: 95, max: 100 }, // % of gauntlets the all-perfect bot clears with no wipe
    skilledLowWipe: { min: 60, max: 80 }, // % of gauntlets the skilled bot finishes with 0-1 wipes
    autoDamageShare: { min: 65, max: 75 }, // auto damage per attack as % of all-perfect
    autoWipes: { min: 1, max: 3 }, // auto's average wipes per gauntlet
    sloppyWipes: { min: 4, max: Infinity }, // sloppy's average wipes per gauntlet
    fightSeconds: { min: 30, max: 45 }, // skilled bot, average fight
    fightPresses: { min: 25, max: 45 }, // skilled bot, average fight
    gauntletMinutes: { min: 18, max: 25 }, // skilled bot, whole gauntlet including replays
  },

  // Feel (view only; the sim ignores these). Sizes in CSS px.
  feel: {
    keys: ['Space'], // laptop press key; on a phone, tap anywhere
    ringLeadMs: 700, // a ring starts shrinking this long before its perfect moment
    ringTargetPx: 54, ringStartScale: 3.2, ringsAhead: 3, // the fixed target circle, how big a ring starts, how many show at once
    hitStopMs: { perfect: 90, good: 35, miss: 0, finisher: 170 }, // figures freeze this long; finisher = a perfect last press
    slowMo: { ms: 650, scale: 0.3 }, // a flawless attack (every press perfect): the world slows this long
    fovPunch: { perfect: 1.2, finisher: 3 }, fovPunchMs: 160, // the camera kicks in (degrees) on a perfect
    flash: { perfect: 0.32, good: 0.08 }, // white screen flash strength
    flashMs: 120,
    shake: { perfect: 0.09, good: 0.03 }, shakeMs: 180, // camera shake in metres
    vibrateMs: { perfect: 35, good: 12 }, // phones that support vibration (not iPhone)
    hitGlow: 0.22, // skeleton flash when struck (KayKit: keep under ~0.25)
    verdictMs: 520, floatMs: 900,
    latencyFrames: 1, // the screen shows the ring about one frame late; presses are corrected by this
    dashMs: 160, // Ren's dash to the front skeleton and back
    boltMs: 90, // Vesper's bolt flight
    deathFadeMs: 900,
  },

  simGauntlets: 400, // how many seeded gauntlets npm run sim plays per bot
};
