import * as THREE from 'three';
import { createFight, nextTurn, takeTurn, frontFoe, fightDigest } from '../fight/sim.js';

// One fight on screen. The sim decides everything; this file shows it: the cut-in, the
// press prompt, the hit, the skeletons' turns, the result. Every wait is on the game
// clock (later), using the sim's own timing numbers, so the test clock replays it exactly
// and the check can compare the on-screen length with the sim's estimate.
// A press shows its hit the moment it is judged, from the sim run ahead on a copy of the
// battle with the presses so far (preview); the real battle takes the presses at the end.
export function createFightView({ data, seed, fight = 1, figures, scene, stage, presses, feel, later, now, latency, anchor, touch, $, onRestart }) {
  const b = createFight(data, { fight, seed });
  const T = data.timing;
  const F = data.feel;
  const fig = (id) => figures.get(id);
  const unitOf = (id) => b.units.find((u) => u.id === id);
  const shown = Object.fromEntries(b.units.map((u) => [u.id, u.hpNow]));
  const inputs = []; // each hero turn's presses, so the check can replay the fight in Node
  const tweens = [];
  const fx = []; // short-lived meshes: { mesh, born, ms, tick(t01) }
  const floats = []; // rising words and numbers: { el, pos, born }
  const stuns = {}; // foe id -> star mesh
  let phase = 'intro';
  let current = null; // the hero turn in progress
  let result = null;
  const startedAt = now();
  let endedAt = null;

  for (const u of b.units) {
    const height = u.side === 'hero' ? 1.75 : u.kind === 'brute' ? 2.35 : 1.6;
    figures.spawn(u.id, u.model, { ...stage.spots[u.id], height });
  }

  // ---- HUD ----
  $('fight-hud').hidden = false;
  $('result').hidden = true;
  $('again').onclick = onRestart;
  $('fight-no').textContent = `Fight ${fight}`;
  const heroIds = Object.keys(data.heroes);
  $('heroes').innerHTML = heroIds.map((id) => {
    const h = data.heroes[id];
    return `<div class="panel hero" style="--c:${h.color}"><span class="name">${h.name}</span><span class="title">${h.title}</span><div class="bar hp"><i id="hp-${id}"></i></div><span class="hpn" id="hpn-${id}"></span></div>`;
  }).join('');
  const foeIds = b.units.filter((u) => u.side === 'foe').map((u) => u.id);
  $('foe-bars').innerHTML = foeIds.map((id) => `<div class="foe-bar" id="fb-${id}"><span>${unitOf(id).name}</span><div class="bar hp foe"><i id="hp-${id}"></i></div></div>`).join('');
  function drawHp() {
    for (const u of b.units) {
      const bar = $(`hp-${u.id}`);
      if (bar) bar.style.width = `${(100 * shown[u.id]) / u.hp}%`;
      const n = $(`hpn-${u.id}`);
      if (n) n.textContent = `${shown[u.id]}/${u.hp}`;
    }
  }
  drawHp();
  const hint = (text) => { $('hint').textContent = text; $('hint').hidden = !text; };
  hint('');

  // ---- motion ----
  function moveTo(id, to, ms) {
    const f = fig(id);
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].f === f && !tweens[i].hop) tweens.splice(i, 1);
    tweens.push({ f, from: f.group.position.clone(), to: to.clone(), start: now(), ms });
  }
  function hop(id, h, ms) { tweens.push({ f: fig(id), hop: true, h, start: now(), ms }); }
  const home = (id) => fig(id).home;
  const chest = (id, part = 0.6) => { const f = fig(id); return f.group.position.clone().add(new THREE.Vector3(0, f.height * part, 0)); };

  // ---- effects (made in code) ----
  function addFx(mesh, ms, tick) { scene.add(mesh); fx.push({ mesh, born: now(), ms, tick }); }
  function slash(targetId, k, perfect, color) {
    const r = perfect ? 0.75 : 0.6;
    const geo = new THREE.TorusGeometry(r, perfect ? 0.05 : 0.03, 6, 28, Math.PI * 0.95);
    const mat = new THREE.MeshBasicMaterial({ color: perfect ? 0xffffff : color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(chest(targetId, 0.55));
    m.position.z += 0.35;
    m.rotation.z = [0.6, -0.9, 2.4, -2.1, 1.4][k % 5];
    addFx(m, perfect ? 220 : 160, (t) => { mat.opacity = 1 - t; m.scale.setScalar(1 + t * 0.5); });
    if (perfect) burst(targetId, color);
  }
  function burst(targetId, color) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10), mat);
    m.position.copy(chest(targetId, 0.55));
    m.position.z += 0.3;
    addFx(m, 200, (t) => { mat.opacity = 0.9 * (1 - t); m.scale.setScalar(1 + t * 3.5); });
  }
  function tracer(fromId, toId, color, perfect) {
    const a = chest(fromId, 0.62);
    const c = chest(toId, 0.55);
    const len = a.distanceTo(c);
    const mat = new THREE.MeshBasicMaterial({ color: perfect ? 0xffffff : color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(perfect ? 0.035 : 0.022, perfect ? 0.035 : 0.022, len, 6), mat);
    m.position.copy(a).add(c).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize());
    addFx(m, F.boltMs + 120, (t) => { mat.opacity = 1 - t; });
  }
  function stunStars(id, on) {
    if (on && !stuns[id]) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe27a });
      for (let i = 0; i < 3; i++) {
        const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), mat);
        s.position.set(Math.cos((i * Math.PI * 2) / 3) * 0.3, 0, Math.sin((i * Math.PI * 2) / 3) * 0.3);
        g.add(s);
      }
      scene.add(g);
      stuns[id] = g;
    } else if (!on && stuns[id]) { scene.remove(stuns[id]); delete stuns[id]; }
  }

  // ---- floating words and numbers (HTML, pinned to a point in the world) ----
  // dx, dy: pixel offset from the point, so words around one target never stack.
  function pop(text, kind, pos, dx = 0, dy = 0) {
    if (kind.startsWith('verdict')) { // a new verdict replaces the last one, so fast presses never stack words
      for (let i = floats.length - 1; i >= 0; i--) if (floats[i].el.className.includes('verdict')) { floats[i].el.remove(); floats.splice(i, 1); }
    }
    const el = document.createElement('div');
    el.className = `float ${kind}`;
    el.textContent = text;
    $('floats').appendChild(el);
    floats.push({ el, pos: pos.clone(), dx, dy, born: now(), life: kind.startsWith('verdict') ? F.verdictMs : F.floatMs });
  }
  const R = F.ringTargetPx; // words sit around the press ring: verdict above, damage right, extras left

  // ---- turns ----
  function turn() {
    if (b.result) return end();
    const next = nextTurn(data, b);
    if (next.side === 'hero') heroTurn(next);
    else foeTurn(next);
  }

  function heroTurn(next) {
    const hero = data.heroes[next.who];
    const atk = data.attacks[next.attack];
    phase = 'cutin';
    current = { who: next.who, attack: next.attack, soFar: [], target: next.target };
    $('cutin').style.setProperty('--c', hero.color);
    $('cutin-who').textContent = `${hero.name} · ${hero.title}`;
    $('cutin-name').textContent = atk.name;
    $('cutin-beats').innerHTML = atk.hits.map(() => '<i></i>').join('');
    $('cutin').hidden = false;
    $('cutin').classList.remove('go');
    void $('cutin').offsetWidth; // restart the slide-in
    $('cutin').classList.add('go');
    document.body.classList.add('cutin');
    feel.sound('cutIn');
    if (next.who === 'ren') {
      const p = fig(next.target).group.position.clone();
      moveTo('ren', new THREE.Vector3(p.x - 1.05, 0, p.z - 0.3), F.dashMs);
      fig('ren').play('dash');
    }
    if (next.attack === 'pinBolt') fig('vesper').play('aim');
    later(T.cutInMs, () => {
      $('cutin').hidden = true;
      document.body.classList.remove('cutin');
      phase = 'attack';
      hint(touch ? 'Tap anywhere as the ring closes' : 'Press Space as the ring closes');
      presses.start(next.attack, { color: hero.color, targetOf: () => current.target, onPress, onDone });
    });
  }

  const REN_MOVES = { galeCut: ['slash1', 'slash2', 'rise'], dashFlurry: ['dash', 'stab', 'dash', 'slash2'], finalGust: ['slash1', 'slash2', 'slash1', 'stab', 'spin'] };
  const VESPER_MOVES = { silverVolley: ['shoot', 'shoot', 'shoot'], rollShot: ['roll', 'shoot'], pinBolt: ['shoot'] };

  function onPress(k, ms, g) {
    const c = current;
    c.soFar.push(ms);
    feel.hit(g);
    const copy = structuredClone(b);
    const ev = takeTurn(data, copy, c.soFar).find((e) => e.type === 'press' && e.k === k);
    const color = new THREE.Color(data.heroes[c.who].color);
    if (g === 'miss') {
      pop(ms === null ? 'MISS · late' : ms < 0 ? 'MISS · early' : 'MISS · late', 'verdict miss', chest(c.target), 0, -R * 1.25);
      return;
    }
    const perfect = g === 'perfect';
    pop(perfect ? 'PERFECT' : 'GOOD', `verdict ${g}`, chest(ev.target), 0, -R * 1.25);
    // The hero's strike.
    if (c.who === 'ren') {
      if (c.attack === 'dashFlurry') {
        const p = fig(ev.target).group.position;
        moveTo('ren', new THREE.Vector3(p.x - 1.0, 0, p.z + (k % 2 ? -0.55 : 0.05)), 60);
      }
      fig('ren').play(REN_MOVES[c.attack][k]);
      slash(ev.target, k, perfect, color);
    } else {
      fig('vesper').play(VESPER_MOVES[c.attack][k]);
      tracer('vesper', ev.target, color, perfect);
      if (perfect) burst(ev.target, color);
    }
    // The skeleton takes it.
    const tf = fig(ev.target);
    tf.glow(F.hitGlow, 160);
    shown[ev.target] = ev.hpLeft;
    drawHp();
    pop(String(ev.damage), perfect ? 'dmg big' : 'dmg', chest(ev.target), R * (1.1 + (k % 2) * 0.55), -R * 0.25 + (k % 2) * R * 0.5);
    if (ev.launch) { pop('LAUNCH!', 'extra', chest(ev.target), -R * 1.3, R * 0.15); feel.sound('launch'); hop(ev.target, 0.7, 450); }
    if (ev.crit) { pop('CRIT!', 'extra crit', chest(ev.target), -R * 1.3, R * 0.15); feel.sound('crit'); }
    if (ev.bonus) pop(`+${ev.bonus} silver`, 'extra', chest(ev.target), -R * 1.4, R * 0.15);
    if (ev.stun) { pop('PINNED!', 'extra', chest(ev.target), -R * 1.3, R * 0.15); feel.sound('stun'); stunStars(ev.target, true); }
    if (ev.hpLeft === 0) {
      tf.play('death');
      feel.sound('down');
      $(`fb-${ev.target}`).hidden = true;
      stunStars(ev.target, false);
    } else if (!ev.launch) tf.play('hit');
    const nextTarget = frontFoe(copy);
    if (!nextTarget) return presses.finish();
    if (nextTarget.id !== c.target) {
      c.target = nextTarget.id;
      if (c.who === 'ren') { const p = fig(c.target).group.position; moveTo('ren', new THREE.Vector3(p.x - 1.05, 0, p.z - 0.3), F.dashMs); }
    }
  }

  function onDone(list) {
    const c = current;
    hint('');
    inputs.push(list);
    takeTurn(data, b, list);
    for (const u of b.units) shown[u.id] = u.hpNow; // the real battle agrees with the preview
    drawHp();
    phase = 'after';
    later(T.afterAttackMs * 0.4, () => { if (c.who === 'ren') { moveTo('ren', home('ren'), F.dashMs * 1.5); fig('ren').play('dash'); } });
    later(T.afterAttackMs, () => { current = null; turn(); });
  }

  function foeTurn(next) {
    const ev = takeTurn(data, b, []);
    if (next.stunned) {
      phase = 'stunned';
      stunStars(next.who, false);
      pop('Stunned', 'extra', chest(next.who), 0, -R);
      later(T.stunTurnMs, turn);
      return;
    }
    const e = ev.find((x) => x.type === 'enemy');
    phase = 'enemy';
    const me = fig(next.who);
    const tp = fig(e.target).group.position;
    moveTo(next.who, me.home.clone().lerp(new THREE.Vector3(tp.x + 0.9, 0, tp.z), 0.75), T.enemyTurnMs * 0.25);
    later(T.enemyTurnMs * 0.2, () => me.play('attack'));
    later(T.enemyTurnMs * 0.45, () => {
      shown[e.target] = e.hpLeft;
      drawHp();
      feel.sound('enemyHit');
      pop(`-${e.damage}`, 'dmg hero', chest(e.target), 0, -R * 0.6);
      fig(e.target).glow(0.18, 140, 0xff4040);
      fig(e.target).play(e.hpLeft === 0 ? 'death' : 'hit');
      if (e.hpLeft === 0) { feel.sound('down'); pop('Down!', 'extra', chest(e.target), 0, -R * 1.3); }
    });
    later(T.enemyTurnMs * 0.65, () => moveTo(next.who, me.home, T.enemyTurnMs * 0.3));
    later(T.enemyTurnMs, turn);
  }

  function end() {
    phase = 'outro';
    later(T.fightOutroMs, () => {
      phase = 'over';
      result = b.result;
      endedAt = now();
      const counts = { perfect: 0, good: 0, miss: 0 };
      for (const e of b.events) if (e.type === 'press') counts[e.grade]++;
      $('result-title').textContent = result === 'win' ? 'Victory' : result === 'lose' ? 'Defeat' : 'Draw';
      $('result').dataset.result = result;
      $('result-grades').innerHTML = `<b class="g-perfect">${counts.perfect}</b> perfect · <b class="g-good">${counts.good}</b> good · <b class="g-miss">${counts.miss}</b> miss`;
      $('result').hidden = false;
      if (result === 'win') for (const id of heroIds) if (shown[id] > 0) fig(id).play(id === 'ren' ? 'spin' : 'reload');
    });
  }

  $('fight-banner').textContent = `Fight ${fight}`;
  $('fight-banner').hidden = false;
  later(T.fightIntroMs * 0.8, () => { $('fight-banner').hidden = true; });
  later(T.fightIntroMs, turn);

  return {
    update() {
      const t = now();
      for (let i = tweens.length - 1; i >= 0; i--) {
        const w = tweens[i];
        const u = Math.min(1, (t - w.start) / w.ms);
        if (w.hop) w.f.group.position.y = Math.sin(u * Math.PI) * w.h;
        else w.f.group.position.lerpVectors(w.from, w.to, 1 - (1 - u) * (1 - u));
        if (u >= 1) tweens.splice(i, 1);
      }
      for (let i = fx.length - 1; i >= 0; i--) {
        const e = fx[i];
        const u = (t - e.born) / e.ms;
        if (u >= 1) { scene.remove(e.mesh); e.mesh.geometry.dispose(); e.mesh.material.dispose(); fx.splice(i, 1); } else e.tick(u);
      }
      for (const [id, g] of Object.entries(stuns)) { g.position.copy(chest(id, 1.12)); g.rotation.y = t * 0.004; }
      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i];
        const u = (t - f.born) / f.life;
        if (u >= 1) { f.el.remove(); floats.splice(i, 1); continue; }
        const p = anchor(f.pos);
        f.el.style.transform = `translate(${p.x + f.dx}px, ${p.y + f.dy - u * 30}px) translate(-50%, -50%) scale(${u < 0.12 ? 1.5 - u * 4 : 1})`;
        f.el.style.opacity = String(u > 0.7 ? (1 - u) / 0.3 : 1);
      }
      foeIds.forEach((id, i) => {
        const el = $(`fb-${id}`);
        if (el.hidden) return;
        const p = anchor(chest(id, -0.04)); // under the feet, clear of the words above the ring
        el.style.transform = `translate(${p.x}px, ${p.y + (i % 2) * 26}px) translate(-50%, 0)`; // every other bar a row lower
      });
    },
    state: () => ({
      phase, result, fight, seed,
      shown: { ...shown },
      next: b.result ? null : nextTurn(data, b),
      presses: presses.info(),
      inputs: inputs.map((x) => [...x]),
      digest: fightDigest(b.events),
      events: b.events.length,
      screenMs: endedAt === null ? null : Math.round(endedAt - startedAt),
      simMs: b.timeMs,
      floats: floats.map((f) => f.el.textContent),
      feel: feel.counts(),
      latency: Math.round(latency()),
    }),
    dispose() {
      presses.clear();
      for (const e of fx) scene.remove(e.mesh);
      for (const g of Object.values(stuns)) scene.remove(g);
      for (const f of floats) f.el.remove();
      $('fight-hud').hidden = true;
      $('cutin').hidden = true;
      $('result').hidden = true;
      document.body.classList.remove('cutin');
    },
  };
}
