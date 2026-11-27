// npm run sim: play many seeded gauntlets headlessly with each bot and rewrite BALANCE.md
// in plain words against the targets in src/fight/data.js. Rerun after any tuning change
// and quote the headline back.
//   npm run sim                     the data file as it is
//   npm run sim -- --tune=a.b:1     try numbers by name (same syntax as ?tune=), no file change
import { writeFileSync } from 'node:fs';
import { GAME } from '../src/fight/data.js';
import { runGauntlet, runFight } from '../src/fight/sim.js';
import { applyTune, applyPace } from '../src/tune.js';

const TUNE = process.argv.find((a) => a.startsWith('--tune='))?.slice(7);
const PACE = process.argv.find((a) => a.startsWith('--pace='))?.slice(7);
const D = applyTune(applyPace(GAME, PACE ?? GAME.pace), TUNE);
const N = D.simGauntlets;
const out = [];
const line = (s = '') => out.push(s);
const avg = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const pct = (n) => Math.round((100 * n) / N);
const f1 = (x) => x.toFixed(1);

const runs = {};
for (const bot of Object.keys(D.bots)) runs[bot] = Array.from({ length: N }, (_, i) => runGauntlet(D, i + 1, bot));
const stat = (bot) => {
  const rs = runs[bot];
  const fights = rs.flatMap((r) => r.fights);
  return {
    wipes: avg(rs.map((r) => r.wipes)),
    noWipe: pct(rs.filter((r) => r.wipes === 0).length),
    lowWipe: pct(rs.filter((r) => r.wipes <= 1).length),
    finished: pct(rs.filter((r) => r.finished).length),
    fightS: avg(fights.map((f) => f.timeMs)) / 1000,
    presses: avg(fights.map((f) => f.presses)),
    minutes: avg(rs.map((r) => r.timeMs)) / 60000,
    dmg: avg(rs.map((r) => r.damagePerAttack)),
  };
};
const S = Object.fromEntries(Object.keys(D.bots).map((b) => [b, stat(b)]));
const T = D.targets;
const share = (100 * S.auto.dmg) / S.perfect.dmg;
const range = (t, unit = '') => (t.max === Infinity ? `${t.min}${unit} or more` : `${t.min}-${t.max}${unit}`);
const checks = [
  ['All-perfect bot clears with no wipe', S.perfect.noWipe, T.perfectNoWipe, '%'],
  ['Skilled bot finishes with 0-1 wipes', S.skilled.lowWipe, T.skilledLowWipe, '%'],
  ['Auto damage per attack vs all-perfect', share, T.autoDamageShare, '%'],
  ['Auto wipes per gauntlet', S.auto.wipes, T.autoWipes, ''],
  ['Sloppy bot wipes per gauntlet', S.sloppy.wipes, T.sloppyWipes, ''],
  ['Fight length (skilled)', S.skilled.fightS, T.fightSeconds, ' s'],
  ['Presses per fight (skilled)', S.skilled.presses, T.fightPresses, ''],
  ['Gauntlet length (skilled)', S.skilled.minutes, T.gauntletMinutes, ' min'],
].map(([name, v, t, unit]) => {
  const pass = v >= t.min && v <= t.max;
  return { name, pass, text: `${name}: ${Number.isInteger(v) ? v : f1(v)}${unit} (target ${range(t, unit)}) **${pass ? 'PASS' : 'FAIL'}**${pass ? '' : v < t.min ? ' (too low)' : ' (too high)'}` };
});
const passed = checks.filter((c) => c.pass).length;

line('# Balance report');
line();
line(`Written by \`npm run sim\` on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC${TUNE ? ` with --tune=${TUNE}` : ''}, pace **${D.pace}**. Do not edit by hand. Numbers live in \`src/fight/data.js\`.`);
line();
line('## Headline');
line();
line(`**${passed} of ${checks.length} targets pass.** ${checks.filter((c) => !c.pass).map((c) => c.name).join('; ') || 'All targets hit.'}${passed < checks.length ? ' miss.' : ''}`);
line();
for (const c of checks) line(`- ${c.text}`);
line();
line('## The bots');
line();
line(`${N} seeded gauntlets per bot (seeds 1-${N}). Bots press perfect / good / miss at these rates: ${Object.values(D.bots).map((b) => `${b.label} ${b.perfect}/${b.good}/${b.miss}`).join('; ')}.`);
line();
line('| bot | wipes per gauntlet | no wipe | 0-1 wipes | finished | fight | presses per fight | gauntlet | damage per attack |');
line('|---|---|---|---|---|---|---|---|---|');
for (const [b, s] of Object.entries(S)) line(`| ${D.bots[b].label} | ${f1(s.wipes)} | ${s.noWipe}% | ${s.lowWipe}% | ${s.finished}% | ${f1(s.fightS)} s | ${f1(s.presses)} | ${f1(s.minutes)} min | ${f1(s.dmg)} (${Math.round((100 * s.dmg) / S.perfect.dmg)}%) |`);
line();
line(`Gauntlet time includes replays after wipes and ${D.timing.betweenFightsMs / 1000} s between fights. A bot that wipes ${D.rules.maxWipes + 1} times gives up (counted as not finished), so a wipe count at that cap means "never finishes", not an exact number. Damage per attack is before overkill is cut off (the attack's full power), averaged over the attacks each bot actually made.`);

// The pace presets side by side (skilled bot), so Brian can pick by feel and by numbers.
line();
line('## The three paces (skilled bot)');
line();
line('Only the waits change: wind-up, finisher, return, the gap between turns and the skeleton turn. Presses, damage and wipes stay the same.');
line();
line('| pace | wind-up | finisher | return | gap between turns | skeleton turn | fight | presses per fight | presses per minute | calm between one hero attack and the next (at least) | gauntlet |');
line('|---|---|---|---|---|---|---|---|---|---|---|');
for (const name of Object.keys(GAME.paces)) {
  const P = applyTune(applyPace(GAME, name), TUNE);
  const rs = Array.from({ length: N }, (_, i) => runGauntlet(P, i + 1, 'skilled'));
  const fs = rs.flatMap((r) => r.fights);
  const sec = avg(fs.map((f) => f.timeMs)) / 1000;
  const pr = avg(fs.map((f) => f.presses));
  const t = P.timing;
  const rest = (t.finisherMs + t.returnMs + t.turnGapMs + t.windupMs + t.cutInMs) / 1000;
  line(`| ${name}${name === D.pace ? ' (default)' : ''} | ${t.windupMs / 1000} s | ${t.finisherMs / 1000} s | ${t.returnMs / 1000} s | ${t.turnGapMs / 1000} s | ${t.enemyTurnMs / 1000} s | ${f1(sec)} s | ${f1(pr)} | ${Math.round((pr / sec) * 60)} | ${f1(rest)} s | ${f1(avg(rs.map((r) => r.timeMs)) / 60000)} min |`);
}
line();
line('For comparison, the sim measured about 46 presses per minute for the first slice, before the pacing pass.');

// Where the wipes happen (skilled and auto).
line();
line('## Where the wipes happen');
line();
for (const bot of ['skilled', 'auto']) {
  const lost = {};
  for (const r of runs[bot]) for (const f of r.fights) if (f.result !== 'win') lost[f.fight] = (lost[f.fight] ?? 0) + 1;
  const top = Object.entries(lost).sort((a, b) => b[1] - a[1]).slice(0, 6);
  line(`- ${D.bots[bot].label}: ${top.length ? top.map(([f, n]) => `fight ${f} (${f1(n / N)} per gauntlet)`).join(', ') : 'no wipes'}.`);
}

// Press grades and use per attack (skilled bot).
line();
line('## Each attack (skilled bot, whole gauntlet)');
line();
line('| attack | hero | presses | used per fight | perfect | good | miss |');
line('|---|---|---|---|---|---|---|');
const fightsPlayed = avg(runs.skilled.map((r) => r.fights.length));
for (const [id, a] of Object.entries(D.attacks)) {
  const rows = runs.skilled.map((r) => r.grades[id] ?? { perfect: 0, good: 0, miss: 0 });
  const tot = (k) => rows.reduce((s, x) => s + x[k], 0);
  const all = tot('perfect') + tot('good') + tot('miss');
  const misses = tot('miss');
  line(`| ${a.name} | ${D.heroes[a.hero].name} | ${a.hits.length} | ${f1(avg(runs.skilled.map((r) => r.uses[id] ?? 0)) / fightsPlayed)} | ${Math.round((100 * tot('perfect')) / all)}% | ${Math.round((100 * tot('good')) / all)}% | ${Math.round((100 * misses) / all)}% |`);
}

// Fight 1 (the feel slice) on its own, and damage share per hero.
line();
line('## Fight 1 (the feel slice: Ren and Vesper vs 2 skeletons)');
line();
for (const bot of Object.keys(D.bots)) {
  const fs = Array.from({ length: N }, (_, i) => runFight(D, { fight: 1, seed: i + 1, bot }));
  const dmg = { ren: 0, vesper: 0 };
  for (const b of fs) for (const e of b.events) if (e.type === 'press') dmg[e.who] += e.damage;
  const tot = dmg.ren + dmg.vesper || 1;
  line(`- ${D.bots[bot].label}: wins ${pct(fs.filter((b) => b.result === 'win').length)}%, ${f1(avg(fs.map((b) => b.timeMs)) / 1000)} s, ${f1(avg(fs.map((b) => b.presses)))} presses, hero turns ${f1(avg(fs.map((b) => b.events.filter((e) => e.type === 'attack').length)))}, skeleton turns ${f1(avg(fs.map((b) => b.events.filter((e) => e.type === 'enemy' || e.type === 'stunned').length)))}; damage share Ren ${Math.round((100 * dmg.ren) / tot)}% / Vesper ${Math.round((100 * dmg.vesper) / tot)}%.`);
}
const same = JSON.stringify(runFight(D, { seed: 7, bot: 'skilled' }).events) === JSON.stringify(runFight(D, { seed: 7, bot: 'skilled' }).events);
line();
line(`Same seed, same fight: ${same ? 'yes (seed 7 run twice gives identical events)' : 'NO, the sim is not deterministic'}.`);

writeFileSync('BALANCE.md', out.join('\n') + '\n');
console.log(out.join('\n'));
