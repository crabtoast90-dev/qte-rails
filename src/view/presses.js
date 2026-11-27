import { grade, perfectTimes } from '../fight/sim.js';

// The press prompt: rings that shrink onto the hit point, one per press, and the judge.
// Lifted from practice-rpg's src/view/timing.js. It only measures: each press becomes a
// millisecond offset from its perfect moment, graded by the sim's own grade().
//
// Time: now() is the game clock in ms (the same clock input events are stamped with). The
// screen shows a ring about latency() ms late, so a press at time t counts as t - latency.
export function createPresses({ data, root, now, latency, anchor }) {
  const feel = data.feel;
  const el = (cls) => { const e = document.createElement('div'); e.className = cls; e.hidden = true; root.appendChild(e); return e; };
  const target = el('ring-target');
  const rings = Array.from({ length: feel.ringsAhead }, () => el('ring'));
  const pips = el('pips');
  const log = []; // every press this fight: { attack, k, ms, grade }
  let seq = null;

  function start(attackId, { onPress, onDone, targetOf, color }) {
    const atk = data.attacks[attackId];
    const t0 = now();
    seq = { attackId, atk, perfectAt: perfectTimes(atk).map((x) => t0 + x), k: 0, presses: [], grades: [], onPress, onDone, targetOf, color };
    pips.innerHTML = atk.hits.map(() => '<i></i>').join('');
    pips.style.setProperty('--c', color);
    target.style.setProperty('--c', color);
    for (const r of rings) r.style.setProperty('--c', color);
  }

  function settle(ms) {
    const s = seq;
    const g = grade(data, ms);
    s.presses[s.k] = ms;
    s.grades[s.k] = g;
    log.push({ attack: s.attackId, k: s.k, ms, grade: g });
    pips.children[s.k]?.setAttribute('data-g', g);
    s.k += 1;
    s.onPress(s.k - 1, ms, g);
    if (seq !== s) return; // finished from inside onPress (the last skeleton fell)
    if (g === 'miss' || s.k === s.perfectAt.length) done();
  }
  function done() {
    const s = seq;
    seq = null;
    hide();
    s.onDone(s.presses.slice(0, s.k));
  }
  function hide() { target.hidden = pips.hidden = true; for (const r of rings) r.hidden = true; }

  // A press at game-clock time t. Ignored when no ring is on screen yet.
  function press(t = now()) {
    const s = seq;
    if (!s) return false;
    const shown = t - latency();
    if (shown < s.perfectAt[s.k] - feel.ringLeadMs) return false;
    const ms = Math.round(shown - s.perfectAt[s.k]);
    settle(ms > data.grades.goodMs ? null : ms); // past the window = the late miss the timeout would give
    return true;
  }

  function update() {
    const s = seq;
    if (!s) return;
    // Judge against what the player saw (now - latency); a short grace lets a press event
    // that is already on its way land before the timeout calls it a miss.
    if (now() - latency() > s.perfectAt[s.k] + data.grades.goodMs + data.timing.timeoutGraceMs) { settle(null); if (!seq) return; }
    // Draw for now: the screen adds its own lag, which the press correction already covers.
    draw(now());
  }

  function place(e, p, size) {
    e.style.width = e.style.height = `${size}px`;
    e.style.transform = `translate(${p.x - size / 2}px, ${p.y - size / 2}px)`;
  }
  function draw(shownNow) {
    const s = seq;
    const p = anchor(s.targetOf());
    target.hidden = false;
    place(target, p, feel.ringTargetPx);
    pips.hidden = false;
    pips.style.transform = `translate(${p.x}px, ${p.y + feel.ringTargetPx * 0.5 + 14}px) translateX(-50%)`;
    rings.forEach((r, i) => {
      const j = s.k + i;
      const left = j < s.perfectAt.length ? s.perfectAt[j] - shownNow : Infinity;
      if (left > feel.ringLeadMs || left < -data.grades.goodMs) { r.hidden = true; return; }
      r.hidden = false;
      const f = Math.max(0, left / feel.ringLeadMs);
      place(r, p, feel.ringTargetPx * (1 + (feel.ringStartScale - 1) * f));
      r.style.opacity = String(i === 0 ? 1 : 0.4);
      r.dataset.now = i === 0 && Math.abs(left) <= data.grades.perfectMs ? '1' : '';
    });
  }

  return {
    start,
    press,
    update,
    active: () => !!seq,
    // End the attack now (no skeleton left to hit): the presses so far go to the sim.
    finish() { if (seq) done(); },
    info() {
      if (!seq) return { active: false, log: [...log] };
      return { active: true, attack: seq.attackId, press: seq.k, of: seq.perfectAt.length, perfectAt: seq.perfectAt[seq.k], log: [...log] };
    },
    clear() { seq = null; hide(); log.length = 0; },
  };
}
