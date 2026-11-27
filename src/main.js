import * as THREE from 'three';
import { createStage, frameCamera } from './view/stage.js';
import { createFigures } from './view/units.js';
import { createClock, STEP } from './clock.js';
import { createDebugOverlay } from './debug.js';
import { applyTune, applyPace } from './tune.js';
import { GAME as GAME_DATA } from './fight/data.js';
import { createFightView } from './view/fight-view.js';
import { createPresses } from './view/presses.js';
import { createFeel } from './view/feel.js';

// Start screen -> one fight (the feel slice). Rules live in src/fight/sim.js; this file
// wires the clock, the input and the screen together.
const params = new URLSearchParams(location.search);
const TEST = params.has('test'); // ?test: the clock only moves when the check calls advance()
const seed = Number(params.get('seed') ?? 1); // ?seed=N picks the fight's dice
const fightNo = Number(params.get('fight') ?? 1); // ?fight=N plays gauntlet fight N's line-up
const GAME = applyTune(applyPace(GAME_DATA, params.get('pace') ?? GAME_DATA.pace), params.get('tune')); // ?pace=brisk|steady|calm // ?tune=heroes.ren.power:40 tries numbers by name
const MODES = ['fight'];
const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;

const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
const figures = createFigures(scene);
let loaded = false;
figures.ready.then(() => {
  loaded = true;
  $('loading').hidden = true;
  for (const b of document.querySelectorAll('.mode')) b.disabled = false;
  if (MODES.includes(params.get('mode'))) enter(params.get('mode')); // ?mode=fight skips the start screen
}).catch((e) => console.error(`models failed to load: ${e.message}`));

const clock = createClock({ manual: TEST });
// Game-clock time in ms: the test clock under ?test, else the browser's event clock (the
// same clock input events are stamped with, so a press is timed when it happened).
const now = () => (TEST ? clock.time * 1000 : performance.now());
let timers = [];
const later = (ms, fn) => timers.push({ at: now() + ms, fn });
function runTimers() {
  while (true) {
    const i = timers.findIndex((t) => now() >= t.at);
    if (i < 0) return;
    const [t] = timers.splice(i, 1);
    t.fn();
  }
}

// The screen shows each ring about one frame late; presses are corrected by that (median
// frame time x latencyFrames). Zero on the test clock. See DECISIONS.md, press timing.
const frames = [];
function frameMs() {
  if (!frames.length) return 1000 / 60;
  const s = [...frames].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
// ?latency=N forces the correction (the check uses it to test the correction on the test clock).
const FORCED_LATENCY = params.has('latency') ? Number(params.get('latency')) : null;
const latency = () => FORCED_LATENCY ?? (TEST ? 0 : frameMs() * GAME.feel.latencyFrames);

// A figure id (its chest) or a world point -> CSS pixels.
function anchor(what) {
  let p;
  if (what instanceof THREE.Vector3) p = what.clone();
  else {
    const f = figures.get(what);
    if (!f) return { x: innerWidth / 2, y: innerHeight / 2 };
    p = f.group.position.clone();
    p.y += f.height * 0.6;
  }
  p.project(camera);
  return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight };
}

const feel = createFeel({ data: GAME, now, flashEl: $('flash') });
const presses = createPresses({ data: GAME, root: $('rings'), now, latency, anchor });

let screen = 'start';
let stage = null;
let view = null;

function enter(mode) {
  leave();
  screen = mode;
  timers = [];
  $('start').hidden = true;
  $('back').hidden = false;
  stage = createStage(scene, mode);
  for (const id of Object.keys(stage.spots)) stage.spots[id] = { ...stage.spots[id] };
  view = createFightView({ data: GAME, seed, fight: fightNo, figures, scene, stage, presses, feel, later, now, latency, anchor, touch, $, onRestart: () => enter(mode) });
  resize();
}

function leave() {
  view?.dispose();
  view = null;
  timers = [];
  figures.clear();
  stage?.dispose();
  stage = null;
  screen = 'start';
  $('start').hidden = false;
  $('back').hidden = true;
  scene.background = new THREE.Color(0x111522);
}

for (const b of document.querySelectorAll('.mode')) b.addEventListener('click', () => { feel.unlock(); enter(b.dataset.mode); });
$('back').addEventListener('click', leave);

// ---- input: tap anywhere (phone) or Space (laptop); buttons stay buttons ----
const stamp = (e) => (TEST ? now() : e.timeStamp);
function pressInput(t) {
  feel.unlock();
  if (screen === 'fight') presses.press(t);
}
addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  if (!e.isPrimary || e.button !== 0) return; // one finger, left button: a second finger is not a press
  e.preventDefault();
  pressInput(stamp(e));
}, { passive: false });
addEventListener('keydown', (e) => {
  if (!GAME.feel.keys.includes(e.code) || screen !== 'fight') return;
  e.preventDefault(); // in a fight, Space must never click a focused button
  if (!e.repeat) pressInput(stamp(e));
});
addEventListener('keyup', (e) => { if (GAME.feel.keys.includes(e.code) && screen === 'fight') e.preventDefault(); });
addEventListener('touchend', () => feel.unlock()); // iPhone unlocks audio on touchend, not pointerdown

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  if (stage) frameCamera(camera, stage, innerWidth / innerHeight, feel.shakeOffset());
}
addEventListener('resize', resize);
resize();

const debug = params.has('debug') ? createDebugOverlay($('fps'), renderer) : null; // ?debug: FPS

function render() {
  if (stage) {
    frameCamera(camera, stage, innerWidth / innerHeight, feel.shakeOffset());
    const kick = feel.fovPunch();
    if (kick) { camera.fov -= kick; camera.updateProjectionMatrix(); }
    view?.update();
    renderer.render(scene, camera);
  } else renderer.clear();
  presses.update();
  feel.update();
  debug?.frame();
}
let queued = []; // test hook: presses waiting for the clock to reach their time
function step(dt) {
  clock.tick(dt);
  for (const t of queued.filter((x) => x <= now()).sort((a, b) => a - b)) presses.press(t);
  queued = queued.filter((x) => x > now());
  runTimers();
  presses.update();
  figures.update(dt * feel.timeScale(), dt);
}

// Where each figure's feet and head land on screen (-1..1), for the check's framing test.
function framing() {
  return figures.all().map((f) => {
    const [feet, head] = f.extent().map((p) => p.project(camera));
    return { id: f.id, feet: [+feet.x.toFixed(2), +feet.y.toFixed(2)], head: [+head.x.toFixed(2), +head.y.toFixed(2)] };
  });
}

function stateText() {
  const lines = [`screen: ${screen}; models ${loaded ? 'loaded' : 'loading'}; seed ${seed}; fight ${fightNo}; test clock ${TEST ? `on (${clock.time.toFixed(2)} s)` : 'off'}${params.get('tune') ? `; tune ${params.get('tune')}` : ''}`];
  if (view) {
    const v = view.state();
    lines.push(`fight: phase ${v.phase}; ${Object.entries(v.shown).map(([id, hp]) => `${id} ${hp}`).join(', ')}${v.result ? `; result ${v.result}` : ''}; ${v.events} events`);
    if (v.presses.active) lines.push(`  press ${v.presses.press + 1}/${v.presses.of} of ${v.presses.attack}`);
    lines.push(`  feel: ${v.feel.sounds} sounds, ${v.feel.hitStops} hit-stops, ${v.feel.flashes} flashes, ${v.feel.vibrations} vibrations, audio ${v.feel.audio}`);
  }
  for (const f of figures.list()) lines.push(`  figure ${f.id}: ${f.model}, ${f.animation}`);
  return lines.join('\n');
}

window.__game = {
  state: () => ({ screen, loaded, seed, fight: fightNo, time: clock.time, now: now(), figures: figures.list(), framing: stage ? framing() : [], view: view?.state() ?? null, frozen: feel.frozen() }),
  stateText,
  enter,
  leave,
  // A press stamped at game-clock time atMs (default now); later times wait for the clock.
  pressAt(atMs = now()) { if (atMs <= now()) presses.press(atMs); else queued.push(atMs); },
  // Test clock: advance simulated time in fixed steps, then draw one frame.
  advance(ms) {
    for (let t = 0; t < ms / 1000 - 1e-9; t += STEP) step(STEP);
    render();
  },
};

if (TEST) render();
else {
  let last = performance.now();
  renderer.setAnimationLoop((t) => {
    if (t > last) frames.push(t - last);
    if (frames.length > 60) frames.shift();
    step(Math.min(0.1, (t - last) / 1000));
    last = t;
    render();
  });
}
