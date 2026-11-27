// npm run check: build, open the site headless on laptop and phone, play the fight on the
// test clock with REAL input (Space on laptop, a tap on the screen on phone), save
// screenshots, and fail on console errors, failed requests, a frozen state, figures out of
// frame, presses graded differently from what was aimed for, an on-screen fight whose
// length differs from the sim's estimate, or a browser fight that differs from the same
// presses replayed in Node.
//   npm run check                    build and check this checkout
//   npm run check -- --url=<live>    check a deployed site instead
//   npm run check -- --only=phone    only the runs whose name contains "phone" (quick iteration;
//                                    the full check must still pass before a merge)
import { build, preview } from 'vite';
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAME as GAME_RAW } from '../src/fight/data.js';
import { createFight, nextTurn, takeTurn, runFight, runGauntlet, fightDigest, grade } from '../src/fight/sim.js';
import { applyTune, applyPace } from '../src/tune.js';

const GAME = applyPace(GAME_RAW, GAME_RAW.pace); // the default pace; the calm run applies its own

const RUNS = 'check-output';
const KEEP = 5;
const OUT = join(RUNS, new Date().toISOString().replace(/[:.]/g, '-')); // one folder per run
const URL_ARG = process.argv.find((a) => a.startsWith('--url='))?.slice(6);
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const SEED = 1;
const LOSE_TUNE = 'skeletons.minion.atk:300,skeletons.warrior.atk:300'; // strong enough to win, for the Defeat path
// The presses the check aims for, in order through the fight (repeats). Offsets in ms from
// the perfect moment; null = never press (a late miss). The clock lands up to 17 ms after.
const AIM = [
  { want: 'perfect', ms: 0 }, { want: 'good', ms: 100 }, { want: 'perfect', ms: -50 }, { want: 'perfect', ms: -30 },
  { want: 'perfect', ms: 0 }, { want: 'good', ms: -120 }, { want: 'perfect', ms: 20 }, { want: 'miss', ms: -260 },
  { want: 'perfect', ms: -60 }, { want: 'perfect', ms: 30 }, { want: 'good', ms: 90 }, { want: 'perfect', ms: -20 },
  { want: 'miss', ms: null }, { want: 'perfect', ms: 0 },
];
const DURATION_TOLERANCE = 0.04; // on-screen fight length vs the sim's estimate

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (existsSync('/opt/pw-browsers/chromium')) return '/opt/pw-browsers/chromium';
  return undefined;
}

const failures = [];
const log = [];
const summaries = [];
mkdirSync(OUT, { recursive: true });
for (const old of readdirSync(RUNS).filter((f) => /^\d{4}-/.test(f)).sort().slice(0, -KEEP)) rmSync(join(RUNS, old), { recursive: true, force: true });

// ---- Node: determinism and the grade windows ----
for (const bot of Object.keys(GAME.bots)) {
  const [x, y] = [runFight(GAME, { seed: 3, bot }), runFight(GAME, { seed: 3, bot })];
  if (JSON.stringify(x.events) !== JSON.stringify(y.events)) failures.push(`[node] ${bot}: the same fight twice differs`);
}
const [g1, g2] = [runGauntlet(GAME, 5, 'skilled'), runGauntlet(GAME, 5, 'skilled')];
if (JSON.stringify(g1) !== JSON.stringify(g2)) failures.push('[node] the same gauntlet twice differs');
const gradeCases = [[0, 'perfect'], [70, 'perfect'], [-70, 'perfect'], [71, 'good'], [150, 'good'], [-150, 'good'], [151, 'miss'], [-151, 'miss'], [null, 'miss']];
for (const [ms, want] of gradeCases) if (grade(GAME, ms) !== want) failures.push(`[node] grade(${ms}) is ${grade(GAME, ms)}, expected ${want}`);
summaries.push(`[node] every bot's fight and a whole gauntlet repeat exactly; grade windows ±${GAME.grades.perfectMs} / ±${GAME.grades.goodMs} ms hold at their edges`);

// Every turn's beats must come in order and last what the data says (within one test-clock step).
// Hero: windup -> cutin -> attack -> finisher -> return -> gap (or finisher -> end on the last kill);
// skeleton: enemy -> gap. Each gap lasts turnGapMs before the next turn starts.
function checkBeats(name, beats, t, result) {
  const want = { windup: ['cutin', t.windupMs], cutin: ['attack', t.cutInMs], finisher: [null, t.finisherMs], return: ['gap', t.returnMs], enemy: ['gap', t.enemyTurnMs], gap: [null, t.turnGapMs], stunned: [null, t.stunTurnMs + t.turnGapMs] };
  const bad = [];
  let turns = 0;
  for (let i = 0; i + 1 < beats.length; i++) {
    const [p, at] = beats[i];
    const [q, next] = beats[i + 1];
    if (p === 'windup') turns++;
    if (p === 'attack') { if (q !== 'finisher') bad.push(`attack then ${q}`); continue; }
    const w = want[p];
    if (!w) continue;
    if (p === 'finisher' && q !== 'return' && q !== 'end') bad.push(`finisher then ${q}`);
    if (w[0] && q !== w[0]) bad.push(`${p} then ${q}`);
    if (Math.abs(next - at - w[1]) > 20) bad.push(`${p} lasted ${next - at} ms, data says ${w[1]}`);
  }
  if (result === 'win' && !beats.some(([p]) => p === 'end')) bad.push('the last attack never went straight to the result');
  if (bad.length) failures.push(`[${name}] beats wrong: ${bad.slice(0, 4).join('; ')}`);
  else summaries.push(`[${name}] ${beats.length} beats over ${turns} hero turns, all in order and on time (windup ${t.windupMs}, finisher ${t.finisherMs}, return ${t.returnMs}, gap ${t.turnGapMs}, skeleton turn ${t.enemyTurnMs} ms)`);
}

// Replay a browser fight's recorded presses in Node.
function replay(data, seed, inputs) {
  const b = createFight(data, { fight: 1, seed });
  let i = 0;
  while (!b.result) takeTurn(data, b, nextTurn(data, b).side === 'hero' ? inputs[i++] ?? [] : []);
  return b;
}

let server;
let base = URL_ARG;
if (!base) {
  await build({ logLevel: 'warn' });
  server = await preview({ preview: { port: 4327, strictPort: false }, logLevel: 'warn' });
  base = server.resolvedUrls.local[0];
}
const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});

const shot = (page, name, step) => page.screenshot({ path: join(OUT, `${name}-${step}.png`) });
const state = (page) => page.evaluate(() => window.__game.state());
const advance = (page, ms) => page.evaluate((t) => window.__game.advance(t), ms);

async function run(name, contextOptions, script, extra = '') {
  if (ONLY && !name.includes(ONLY)) return;
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.on('console', (msg) => {
    const line = `[${name}] console.${msg.type()}: ${msg.text()}`;
    if (msg.text().includes('GPU stall due to ReadPixels')) return; // software renderer noise
    log.push(line);
    if (msg.type() === 'error') failures.push(line);
  });
  page.on('response', (res) => { if (res.status() >= 400) failures.push(`[${name}] HTTP ${res.status()} ${res.url()}`); });
  page.on('pageerror', (err) => failures.push(`[${name}] page error: ${err.message}`));
  const url = new URL(base);
  url.search = `?test&seed=${SEED}${extra}`;
  await page.goto(url.href.replace('test=', 'test'));
  await page.waitForFunction(() => window.__game?.state().loaded, null, { timeout: 60000 });
  await script(page, name);
  await context.close();
}

function checkFraming(name, s) {
  for (const f of s.framing) {
    const [fx, fy] = f.feet;
    const [hx, hy] = f.head;
    if (Math.abs(fx) > 0.9 || Math.abs(hx) > 0.9 || fy < -0.97 || hy > 0.85) failures.push(`[${name}] ${f.id} out of frame (feet ${f.feet}, head ${f.head})`);
  }
}
async function checkAlive(page, name) {
  const a = (await state(page)).figures.map((f) => f.clipTime);
  await advance(page, 300);
  const b = (await state(page)).figures.map((f) => f.clipTime);
  if (!a.length || a.every((t, i) => t === b[i])) failures.push(`[${name}] figures frozen: animation clock did not move`);
}

// Play the fight to the end. press(): a real Space or tap. aim: the press plan (null = never press).
async function playFight(page, name, { press, aim, data, want, shots }) {
  let s = await state(page);
  const taken = new Set();
  const snap = async (key, step) => { if (shots && !taken.has(key)) { taken.add(key); await shot(page, name, step); } };
  let i = 0; // aims used so far
  let extra = 0; // perfect presses slipped in while an early aim waited
  const latency = s.view.latency ?? 0;
  const graded = []; // { want, got }
  let guard = 0;
  while (!s.view.result && guard++ < 3000) {
    const v = s.view;
    if (v.phase === 'cutin') await snap('cutin', '2-cutin');
    if (v.phase === 'enemy') await snap('enemy', '7-skeleton-turn');
    if (v.phase === 'windup') await snap('windup', '1b-windup');
    if (v.phase === 'finisher' && s.view.floats.includes('FLAWLESS')) { await advance(page, 120); await snap('flawless', '9-flawless-finisher'); }
    if (v.presses.active) {
      let a = aim ? aim[i % aim.length] : { want: 'miss', ms: null };
      // An early aim can fall before now on fast beats (the previous press was just made):
      // press this one perfect and keep the early aim for the next press.
      const deferred = a.ms !== null && v.presses.perfectAt + a.ms + latency <= s.now;
      if (deferred) a = { want: 'perfect', ms: -40 };
      const k = v.presses.log.length;
      if (!taken.has('ring')) { await advance(page, v.presses.perfectAt - s.now - 320); await snap('ring', '3-ring-closing'); s = await state(page); }
      if (a.ms === null) {
        await advance(page, v.presses.perfectAt + data.grades.goodMs + data.timing.timeoutGraceMs + latency + 20 - s.now);
      } else {
        const at = v.presses.perfectAt + a.ms + latency; // the page subtracts latency from the press
        if (at > s.now) await advance(page, at - s.now);
        await press();
        await advance(page, 1);
      }
      s = await state(page);
      const got = s.view.presses.log[k];
      if (!got) { failures.push(`[${name}] press ${i + 1} (${a.want}) was not taken`); break; }
      graded.push({ want: a.want, got: got.grade });
      const word = { perfect: 'PERFECT', good: 'GOOD', miss: 'MISS' }[got.grade];
      if (!s.view.floats.some((f) => f.startsWith(word))) failures.push(`[${name}] press ${graded.length}: no "${word}" word on screen (${s.view.floats.join(' | ')})`);
      if (got.grade === 'perfect' && !s.frozen) failures.push(`[${name}] a perfect press did not hit-stop`);
      if (got.grade === 'perfect') await snap('perfect', '4-perfect-hit');
      if (got.grade === 'good') { await advance(page, 30); await snap('good', '5-good-hit'); }
      if (got.grade === 'miss') { await advance(page, 60); await snap('miss', '6-miss'); }
      if (!deferred) i++;
      else extra++;
    } else {
      await advance(page, 150);
    }
    s = await state(page);
  }
  if (!s.view.result) return failures.push(`[${name}] fight did not finish on screen`);
  const off = graded.filter((g) => g.want !== g.got);
  if (aim) for (const kind of ['perfect', 'good', 'miss']) if (!graded.some((g) => g.got === kind)) failures.push(`[${name}] no ${kind} press happened`);
  if (aim && !s.view.presses.log.some((p) => p.grade === 'miss' && p.ms !== null && p.ms < 0)) failures.push(`[${name}] the early-miss path never ran`);
  if (off.length) failures.push(`[${name}] ${off.length} presses graded differently from the aim: ${off.slice(0, 4).map((g) => `${g.want}->${g.got}`).join(', ')}`);
  await advance(page, 300);
  if (shots) await shot(page, name, '8-result');
  if (!(await page.isVisible('#result'))) failures.push(`[${name}] result banner not shown`);
  // Same presses in Node: same fight?
  const node = replay(data, SEED, s.view.inputs);
  const nd = fightDigest(node.events);
  if (node.result !== s.view.result || nd !== s.view.digest) failures.push(`[${name}] fight differs from Node (browser ${s.view.result} ${s.view.digest}, Node ${node.result} ${nd})`);
  else summaries.push(`[${name}] fight played to the end with ${graded.length} presses (real input: ${aim ? "yes" : "none, all late"}) (${graded.filter((g) => g.got === 'perfect').length} perfect, ${graded.filter((g) => g.got === 'good').length} good, ${graded.filter((g) => g.got === "miss").length} miss, all graded as aimed${extra ? `, ${extra} early aims moved to the next press` : ""}; press correction ${latency} ms): ${s.view.result}, matches Node (${nd})`);
  checkBeats(name, s.view.beats, data.timing, s.view.result);
  const drift = Math.abs(s.view.screenMs - s.view.simMs) / s.view.simMs;
  if (drift > DURATION_TOLERANCE) failures.push(`[${name}] on-screen fight took ${s.view.screenMs} ms, the sim says ${s.view.simMs} ms (${Math.round(drift * 100)}% off)`);
  else summaries.push(`[${name}] on-screen length ${(s.view.screenMs / 1000).toFixed(1)} s vs sim ${(s.view.simMs / 1000).toFixed(1)} s (${(drift * 100).toFixed(1)}% off)`);
  if (want && s.view.result !== want) failures.push(`[${name}] expected ${want}, got ${s.view.result}`);
  const fe = s.view.feel;
  if (aim && (fe.hitStops < 1 || fe.flashes < 1 || fe.sounds < 1 || fe.slowMos < 1)) failures.push(`[${name}] feel missing (hit-stop, flash, sound or a flawless slow-mo): ${JSON.stringify(fe)}`);
  summaries.push(`## ${name} result\n${await page.evaluate(() => window.__game.stateText())}`);
  return s;
}

async function walk(page, name, { click, press, touch }) {
  await advance(page, 100);
  let s = await state(page);
  if (s.screen !== 'start') failures.push(`[${name}] expected the start screen, got ${s.screen}`);
  if (!(await page.isEnabled('.mode[data-mode="fight"]'))) failures.push(`[${name}] Fight button not enabled after loading`);
  await shot(page, name, '0-start');
  await click('.mode[data-mode="fight"]');
  await advance(page, 300);
  s = await state(page);
  if (s.screen !== 'fight' || s.figures.length !== 4) failures.push(`[${name}] fight: screen ${s.screen}, ${s.figures.length} figures (expected 4)`);
  checkFraming(name, s);
  await shot(page, name, '1-intro');
  await checkAlive(page, name);
  summaries.push(`## ${name} fight start\n${await page.evaluate(() => window.__game.stateText())}`);
  // The hint must name the right input.
  await advance(page, GAME.timing.fightIntroMs + GAME.timing.windupMs + GAME.timing.cutInMs);
  const hint = await page.textContent('#hint');
  if (!hint.includes(touch ? 'Tap' : 'Space')) failures.push(`[${name}] hint says "${hint}"`);
  await playFight(page, name, { press, aim: AIM, data: GAME, shots: true });
  await click('#again');
  await advance(page, 100);
  s = await state(page);
  if (s.view.events !== 0 || s.view.result) failures.push(`[${name}] Fight again did not restart the fight`);
  await click('#back');
  await advance(page, 100);
  if ((await state(page)).screen !== 'start') failures.push(`[${name}] back did not return to the start screen`);
}

// ?mode skips the start screen; ?tune changes numbers by name (Node applies the same string).
async function tunedLoss(page, name) {
  await advance(page, 100);
  if ((await state(page)).screen !== 'fight') failures.push(`[${name}] ?mode=fight did not skip the start screen`);
  await playFight(page, name, { press: null, aim: null, data: applyTune(GAME, LOSE_TUNE), want: 'lose', shots: false });
  await shot(page, name, '8-result');
}

async function debugOverlay(page, name) {
  await advance(page, 100);
  if (!(await page.isVisible('#fps'))) failures.push(`[${name}] ?debug did not show the FPS overlay`);
  summaries.push(`[${name}] ?debug overlay visible`);
}

const DEVICES = {
  laptop: {
    opts: { viewport: { width: 1280, height: 720 } },
    extra: '&latency=17', // test the press correction: presses aimed 17 ms later must grade the same
    input: (page) => ({ click: (sel) => page.click(sel), press: () => page.keyboard.press('Space'), touch: false }),
  },
  phone: {
    opts: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    input: (page) => ({ click: (sel) => page.tap(sel), press: () => page.touchscreen.tap(195, 640), touch: true }),
  },
};
for (const [name, d] of Object.entries(DEVICES)) {
  await run(name, d.opts, (page) => walk(page, name, d.input(page)), d.extra ?? '');
  await run(`${name}-defeat`, d.opts, (page) => tunedLoss(page, `${name}-defeat`), `&mode=fight&tune=${LOSE_TUNE}`);
}
// Another pace: the same fight must still match the sim's length (Node uses the same preset).
await run('laptop-calm', DEVICES.laptop.opts, async (page) => {
  await advance(page, 100);
  await playFight(page, 'laptop-calm', { press: () => page.keyboard.press('Space'), aim: AIM, data: applyPace(GAME_RAW, 'calm'), shots: false });
}, '&mode=fight&pace=calm');
await run('laptop-debug', DEVICES.laptop.opts, (page) => debugOverlay(page, 'laptop-debug'), '&debug');

await browser.close();
await server?.close();

const report = [
  `# Check ${failures.length ? 'FAILED' : 'passed'}${ONLY ? ` (ONLY runs matching "${ONLY}")` : ''} — ${new Date().toISOString()}`,
  `target: ${base}`,
  '',
  ...summaries,
  '',
  '## failures',
  ...(failures.length ? failures : ['none']),
  '',
  '## console',
  ...(log.length ? log : ['(empty)']),
].join('\n');
writeFileSync(join(OUT, 'summary.txt'), report + '\n');
console.log(report);
console.log(`\nScreenshots and summary in ${OUT}/`);
process.exit(failures.length ? 1 : 0);
