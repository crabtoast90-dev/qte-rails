import * as THREE from 'three';

// The hit: hit-stop, screen flash, camera shake, sound and vibration. All sounds are made
// in code (WebAudio), no files. Sound is feedback only: it plays the moment a press is
// judged, never as the cue (the ring is the cue; see DECISIONS.md, press timing).
export function createFeel({ data, now, flashEl }) {
  const f = data.feel;
  let ctx = null;
  let master = null;
  let stopUntil = -Infinity;
  let slowUntil = -Infinity;
  let punch = { from: -Infinity, deg: 0 };
  let flash = { from: -Infinity, amount: 0 };
  let shake = { from: -Infinity, amount: 0 };
  const counts = { sounds: 0, vibrations: 0, hitStops: 0, flashes: 0, slowMos: 0 };

  // Browsers keep audio muted until a tap or key; call this from every input.
  function unlock() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC({ latencyHint: 'interactive' });
        master = ctx.createGain();
        master.gain.value = 0.55;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch { ctx = null; }
  }

  // ---- tiny synth ----
  let noiseBuf = null;
  function noise() {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) >>> 0; d[i] = (s / 2147483648) - 1; }
    }
    const n = ctx.createBufferSource();
    n.buffer = noiseBuf;
    return n;
  }
  function env(node, t, peak, attack, decay) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    node.connect(g);
    g.connect(master);
    return g;
  }
  function tone(type, f0, f1, t, peak, attack, decay) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
    env(o, t, peak, attack, decay);
    o.start(t);
    o.stop(t + attack + decay + 0.02);
  }
  function hiss(filterType, freq, q, t, peak, attack, decay, sweepTo) {
    const n = noise();
    const fl = ctx.createBiquadFilter();
    fl.type = filterType;
    fl.frequency.setValueAtTime(freq, t);
    if (sweepTo) fl.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + decay);
    fl.Q.value = q;
    n.connect(fl);
    env(fl, t, peak, attack, decay);
    n.start(t);
    n.stop(t + attack + decay + 0.02);
  }
  const SOUNDS = {
    // Perfect: a bright steel "shing" over a deep thump, with a high bell on top.
    perfect: (t) => {
      hiss('highpass', 3200, 0.7, t, 0.55, 0.002, 0.16);
      tone('sine', 1760, 1660, t, 0.35, 0.003, 0.32);
      tone('triangle', 2640, 2600, t, 0.12, 0.003, 0.22);
      tone('sine', 140, 48, t, 0.9, 0.004, 0.2);
    },
    good: (t) => {
      hiss('bandpass', 1400, 1.2, t, 0.4, 0.002, 0.1);
      tone('sine', 880, 820, t, 0.16, 0.003, 0.12);
      tone('sine', 110, 60, t, 0.45, 0.004, 0.12);
    },
    miss: (t) => {
      tone('square', 150, 70, t, 0.12, 0.005, 0.2);
      hiss('lowpass', 500, 0.7, t, 0.15, 0.005, 0.12);
    },
    cutIn: (t) => hiss('bandpass', 400, 1.5, t, 0.35, 0.06, 0.28, 4200),
    launch: (t) => { tone('sine', 300, 1200, t, 0.25, 0.01, 0.25); hiss('bandpass', 800, 2, t, 0.2, 0.02, 0.3, 5000); },
    crit: (t) => { tone('sawtooth', 220, 110, t, 0.18, 0.005, 0.35); tone('sine', 2200, 2100, t + 0.03, 0.2, 0.003, 0.4); },
    stun: (t) => { tone('triangle', 1200, 900, t, 0.15, 0.005, 0.12); tone('triangle', 1500, 1100, t + 0.09, 0.12, 0.005, 0.12); },
    enemyHit: (t) => { tone('sine', 90, 45, t, 0.6, 0.005, 0.18); hiss('lowpass', 900, 0.7, t, 0.25, 0.003, 0.1); },
    // A perfect last press: a deep boom under the usual shing.
    finisher: (t) => { tone('sine', 70, 32, t, 1, 0.004, 0.45); hiss('lowpass', 1800, 0.6, t, 0.45, 0.003, 0.3); tone('sine', 2640, 2500, t + 0.02, 0.14, 0.003, 0.5); },
    // A flawless attack: a rising chime chord as the world slows.
    flawless: (t) => { for (const [i, f0] of [1318, 1760, 2217, 2637].entries()) tone('sine', f0, f0, t + i * 0.05, 0.12, 0.01, 0.9); },
    down: (t) => { tone('sine', 220, 55, t, 0.3, 0.01, 0.5); hiss('lowpass', 600, 0.5, t, 0.2, 0.01, 0.4); },
  };
  function sound(name) {
    counts.sounds++;
    if (!ctx || ctx.state !== 'running') return;
    try { SOUNDS[name](ctx.currentTime); } catch { /* audio is a nice-to-have */ }
  }

  function vibrate(ms) {
    if (!ms || !navigator.vibrate) return;
    try { if (navigator.vibrate(ms)) counts.vibrations++; } catch { /* unsupported */ }
  }

  // A press landed (or missed): everything at once, at the press.
  function hit(g) {
    sound(g);
    const stop = f.hitStopMs[g] ?? 0;
    if (stop) { stopUntil = now() + stop; counts.hitStops++; }
    if (f.flash[g]) { flash = { from: now(), amount: f.flash[g] }; counts.flashes++; }
    if (f.shake[g]) shake = { from: now(), amount: f.shake[g] };
    if (f.fovPunch[g]) punch = { from: now(), deg: f.fovPunch[g] };
    vibrate(f.vibrateMs[g]);
  }
  // A perfect last press: on top of hit(): longer freeze, harder shake and camera kick, a boom.
  function finisher() {
    sound('finisher');
    stopUntil = now() + f.hitStopMs.finisher;
    shake = { from: now(), amount: f.shake.perfect * 1.8 };
    punch = { from: now(), deg: f.fovPunch.finisher };
    flash = { from: now(), amount: Math.min(0.6, f.flash.perfect * 1.5) };
    vibrate([f.vibrateMs.perfect, 40, f.vibrateMs.perfect * 2]);
  }

  return {
    unlock,
    hit,
    finisher,
    slowMo() { slowUntil = now() + f.slowMo.ms; counts.slowMos++; },
    // Degrees to narrow the camera by right now (a quick kick in on a perfect).
    fovPunch() { const t = (now() - punch.from) / f.fovPunchMs; return t >= 0 && t < 1 ? punch.deg * (1 - t) * (1 - t) : 0; },
    sound,
    // 0 while a hit-stop holds (figures freeze), else 1.
    timeScale: () => (now() < stopUntil ? 0 : now() < slowUntil ? f.slowMo.scale : 1),
    frozen: () => now() < stopUntil,
    shakeOffset() {
      const t = now() - shake.from;
      if (t < 0 || t > f.shakeMs) return null;
      const a = shake.amount * (1 - t / f.shakeMs);
      return new THREE.Vector3(Math.sin(t * 0.21) * a, Math.cos(t * 0.17) * a * 0.6, 0);
    },
    update() {
      const t = now() - flash.from;
      flashEl.style.opacity = t >= 0 && t < f.flashMs ? String(flash.amount * (1 - t / f.flashMs)) : '0';
    },
    counts: () => ({ ...counts, audio: ctx ? ctx.state : 'none' }),
  };
}
