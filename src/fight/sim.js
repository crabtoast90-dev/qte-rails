// The fight and gauntlet rules: pure and deterministic (no three.js, no DOM, no
// Math.random, no clock). Same data + same seed + same presses = same fight, event for
// event, in Node and the browser. Presses enter as millisecond offsets from each press's
// perfect moment (null = no press); the view only measures them and plays back events.

// ---- seeded random (state is a plain number, so a battle can be copied) ----
function rand(o) {
  o.rng = (o.rng + 0x6d2b79f5) >>> 0;
  let t = o.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function mixSeed(...parts) {
  let h = 2166136261;
  for (const p of parts) h = Math.imul(h ^ (p >>> 0), 16777619) ^ (h >>> 13);
  return (h >>> 0) || 1;
}

// ---- presses ----
export function grade(data, ms) {
  if (ms === null || ms === undefined) return 'miss';
  const a = Math.abs(ms);
  return a <= data.grades.perfectMs ? 'perfect' : a <= data.grades.goodMs ? 'good' : 'miss';
}
// Each press's perfect moment, in ms from the attack starting (after the cut-in).
export function perfectTimes(attack) {
  let t = 0;
  return attack.beats.map((b) => (t += b));
}

// ---- units ----
export function foeStats(data, kind, fight) {
  const s = data.skeletons[kind];
  const g = data.gauntlet;
  const n = fight - 1;
  return {
    name: s.name, model: s.model, kind,
    hp: Math.round(s.hp * (1 + (g.hpGrowthPercent / 100) * n)),
    atk: Math.round(s.atk * (1 + (g.atkGrowthPercent / 100) * n)),
    speed: s.speed,
  };
}

// fight: 1-30 (picks the line-up and scaling). heroes: { ren: hpNow, vesper: hpNow } to
// carry health over (null = full).
export function createFight(data, { fight = 1, heroes = null, seed = 1 } = {}) {
  const gauge = data.rules.actionGauge;
  const units = [];
  for (const [id, h] of Object.entries(data.heroes)) {
    const hpNow = heroes ? heroes[id] : h.hp;
    units.push({ id, side: 'hero', name: h.name, model: h.model, hp: h.hp, hpNow, power: h.power, speed: h.speed, av: gauge / h.speed, cycle: 0 });
  }
  data.gauntlet.fights[fight - 1].forEach((kind, i) => {
    const s = foeStats(data, kind, fight);
    units.push({ id: `foe${i + 1}`, side: 'foe', ...s, hpNow: s.hp, av: gauge / s.speed, stunned: false });
  });
  return { fight, seed, rng: seed >>> 0 || 1, units, turns: 0, result: null, events: [], timeMs: data.timing.fightIntroMs, presses: 0 };
}

const alive = (b, side) => b.units.filter((u) => u.side === side && u.hpNow > 0);
export const frontFoe = (b) => alive(b, 'foe')[0] ?? null;

function pickActor(b) {
  let best = null;
  for (const u of b.units) if (u.hpNow > 0 && (!best || u.av < best.av)) best = u;
  return best;
}

// Who acts next and with what, without changing anything (the view uses it to show the cut-in).
export function nextTurn(data, b) {
  if (b.result) return null;
  const actor = pickActor(b);
  if (actor.side === 'hero') {
    const id = data.heroes[actor.id].attacks[actor.cycle % 3];
    return { who: actor.id, side: 'hero', attack: id, target: frontFoe(b).id };
  }
  return { who: actor.id, side: 'foe', stunned: actor.stunned };
}

function finish(data, b, out) {
  if (!alive(b, 'foe').length) b.result = 'win';
  else if (!alive(b, 'hero').length) b.result = 'lose';
  else if (b.turns >= data.rules.maxTurns) b.result = 'draw';
  if (b.result) {
    b.timeMs += data.timing.fightOutroMs;
    out.push({ type: 'end', result: b.result });
  }
}

// One turn. presses: the hero's offsets (ms) for this attack, one per press; ignored on a
// skeleton's turn. Returns this turn's events (also appended to b.events).
export function takeTurn(data, b, presses = []) {
  if (b.result) return [];
  const actor = pickActor(b);
  const elapsed = actor.av;
  for (const u of b.units) if (u.hpNow > 0) u.av -= elapsed;
  actor.av = data.rules.actionGauge / actor.speed;
  b.turns++;
  const out = [];
  const t = data.timing;

  if (actor.side === 'hero') {
    const id = data.heroes[actor.id].attacks[actor.cycle % 3];
    actor.cycle++;
    const atk = data.attacks[id];
    const times = perfectTimes(atk);
    out.push({ type: 'attack', who: actor.id, attack: id });
    let allPerfect = true;
    let lastMs = times[0];
    for (let k = 0; k < atk.hits.length; k++) {
      const target = frontFoe(b);
      if (!target) break;
      const ms = presses[k] ?? null;
      const g = grade(data, ms);
      b.presses++;
      // An early miss ends the attack at the press; no press ends it when the timeout calls it.
      lastMs = times[k] + (g !== 'miss' ? 0 : ms === null ? data.grades.goodMs + t.timeoutGraceMs : ms);
      if (g === 'miss') {
        out.push({ type: 'press', who: actor.id, attack: id, k, ms, grade: g, target: target.id, damage: 0, hpLeft: target.hpNow });
        break;
      }
      const perfect = g === 'perfect';
      if (!perfect) allPerfect = false;
      let mult = atk.hits[k] * (perfect ? 1 : data.grades.goodMult);
      const ev = { type: 'press', who: actor.id, attack: id, k, ms, grade: g, target: target.id };
      if (perfect && atk.launch && k === atk.launch.press - 1) { mult *= atk.launch.mult; ev.launch = true; }
      if (allPerfect && atk.crit && k === atk.hits.length - 1) { mult *= atk.crit.mult; ev.crit = true; }
      let damage = Math.round(actor.power * mult);
      if (perfect && atk.maxHpBonus && k === atk.maxHpBonus.press - 1) {
        const bonus = Math.round((target.hp * atk.maxHpBonus.percent) / 100);
        damage += bonus;
        ev.bonus = bonus;
      }
      if (perfect && atk.stun && k === atk.stun.press - 1) { target.stunned = true; ev.stun = true; }
      target.hpNow = Math.max(0, target.hpNow - damage);
      Object.assign(ev, { damage, hpLeft: target.hpNow });
      out.push(ev);
      if (target.hpNow === 0) out.push({ type: 'down', who: target.id });
    }
    // finish() runs below; if this attack ended the fight, the hero doesn't walk back first.
    b.timeMs += t.windupMs + t.cutInMs + lastMs + t.finisherMs + (alive(b, 'foe').length ? t.returnMs + t.turnGapMs : 0);
  } else if (actor.stunned) {
    actor.stunned = false;
    out.push({ type: 'stunned', who: actor.id });
    b.timeMs += t.stunTurnMs + t.turnGapMs;
  } else {
    const heroes = alive(b, 'hero');
    const target = heroes[Math.floor(rand(b) * heroes.length)];
    const roll = 1 + (rand(b) * 2 - 1) * data.rules.enemySpread;
    const damage = Math.max(1, Math.round(actor.atk * roll));
    target.hpNow = Math.max(0, target.hpNow - damage);
    out.push({ type: 'enemy', who: actor.id, target: target.id, damage, hpLeft: target.hpNow });
    if (target.hpNow === 0) out.push({ type: 'down', who: target.id });
    b.timeMs += t.enemyTurnMs + t.turnGapMs;
  }
  finish(data, b, out);
  b.events.push(...out);
  return out;
}

// ---- bots ----
// A bot picks each press's grade by its percentages, then an offset inside that grade's window.
export function createBot(data, name, seed) {
  const p = data.bots[name];
  if (!p) throw new Error(`no bot "${name}"`);
  const st = { rng: mixSeed(seed, 0xb07) };
  const { perfectMs, goodMs } = data.grades;
  return {
    name,
    press() {
      const r = rand(st) * 100;
      const sign = rand(st) < 0.5 ? -1 : 1;
      const u = rand(st);
      if (r < p.perfect) return Math.round(sign * u * (perfectMs - 10));
      if (r < p.perfect + p.good) return Math.round(sign * (perfectMs + 8 + u * (goodMs - perfectMs - 16)));
      return null;
    },
    presses(n) { return Array.from({ length: n }, () => this.press()); },
  };
}

export function runFight(data, { fight = 1, heroes = null, seed = 1, bot }) {
  const b = createFight(data, { fight, heroes, seed });
  const player = typeof bot === 'string' ? createBot(data, bot, seed) : bot;
  while (!b.result) {
    const next = nextTurn(data, b);
    takeTurn(data, b, next.side === 'hero' ? player.presses(data.attacks[next.attack].hits.length) : []);
  }
  return b;
}

// ---- the gauntlet ----
// Health carries over with a heal between fights; a wipe restarts the last checkpoint
// reached, both heroes at full health.
export function runGauntlet(data, seed, botName) {
  const g = data.gauntlet;
  const bot = createBot(data, botName, seed);
  const full = () => Object.fromEntries(Object.entries(data.heroes).map(([id, h]) => [id, h.hp]));
  let hp = full();
  let fight = 1;
  let checkpoint = 1;
  let wipes = 0;
  let attempt = 0;
  let timeMs = 0;
  const fights = [];
  const grades = {}; // attack -> { perfect, good, miss }
  const damage = { turns: 0, raw: 0 };
  const uses = {}; // attack -> times used
  while (fight <= g.fights.length && wipes <= data.rules.maxWipes) {
    if (g.checkpoints.includes(fight)) checkpoint = fight;
    const b = runFight(data, { fight, heroes: hp, seed: mixSeed(seed, fight, attempt++), bot });
    timeMs += b.timeMs + data.timing.betweenFightsMs;
    for (const e of b.events) {
      if (e.type === 'attack') { damage.turns++; uses[e.attack] = (uses[e.attack] ?? 0) + 1; }
      if (e.type !== 'press') continue;
      const row = (grades[e.attack] ??= { perfect: 0, good: 0, miss: 0 });
      row[e.grade]++;
      damage.raw += e.damage;
    }
    fights.push({ fight, result: b.result, timeMs: b.timeMs, presses: b.presses, turns: b.turns });
    if (b.result === 'win') {
      const heal = (id) => Math.min(data.heroes[id].hp, b.units.find((u) => u.id === id).hpNow + Math.round((data.heroes[id].hp * g.healPercent) / 100));
      hp = Object.fromEntries(Object.keys(data.heroes).map((id) => [id, heal(id)]));
      fight++;
    } else {
      wipes++;
      hp = full();
      fight = checkpoint;
    }
  }
  return { seed, bot: botName, finished: fight > g.fights.length, wipes, timeMs, fights, grades, uses, damagePerAttack: damage.raw / (damage.turns || 1) };
}

// A short fingerprint of a fight, so the check can compare browser and Node in one line.
export function fightDigest(events) {
  let h = 2166136261;
  for (const ch of JSON.stringify(events)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return `${events.length} events #${(h >>> 0).toString(16)}`;
}
