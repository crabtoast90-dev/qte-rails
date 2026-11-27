import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

// KayKit characters (CC0, see CREDITS.md) and the clips they play.
const DIR = `${import.meta.env.BASE_URL}models/units/`;
const FADE = 0.15;

// Every figure: its model file, its clips (which Rig_Medium file, which clip) and
// what it holds in each hand (files in weapons/). Clips not listed use DEFAULT_CLIPS.
const DEFAULT_CLIPS = { idle: ['general', 'Idle_A'], hit: ['general', 'Hit_A'], death: ['general', 'Death_A'] };
const SKELETON_CLIPS = { idle: ['special', 'Skeletons_Idle'], hit: ['general', 'Hit_B'], death: ['special', 'Skeletons_Death'], attack: ['melee', 'Melee_1H_Attack_Chop'] };
export const FIGURES = {
  // Ren, Gale Blade: hooded rogue with a one-handed sword.
  ren: {
    file: 'Rogue_Hooded.glb', hold: { r: 'sword_1handed' },
    clips: { idle: ['melee', 'Melee_2H_Idle'], slash1: ['melee', 'Melee_1H_Attack_Slice_Diagonal'], slash2: ['melee', 'Melee_1H_Attack_Slice_Horizontal'], stab: ['melee', 'Melee_1H_Attack_Stab'], rise: ['melee', 'Melee_1H_Attack_Jump_Chop'], dash: ['moves', 'Dodge_Forward'], spin: ['melee', 'Melee_2H_Attack_Spin'], run: ['basic', 'Running_A'], back: ['moves', 'Walking_Backwards'] },
  },
  // Vesper, Night Hunter: ranger with a one-handed crossbow.
  vesper: {
    file: 'Ranger.glb', hold: { r: 'crossbow_1handed' },
    clips: { idle: ['ranged', 'Ranged_1H_Aiming'], shoot: ['ranged', 'Ranged_1H_Shoot'], aim: ['ranged', 'Ranged_1H_Aiming'], roll: ['moves', 'Dodge_Left'], reload: ['ranged', 'Ranged_1H_Reload'], walk: ['basic', 'Walking_A'], back: ['moves', 'Walking_Backwards'] },
  },
  minion: { file: 'Skeleton_Minion.glb', hold: {}, clips: SKELETON_CLIPS },
  warrior: { file: 'Skeleton_Warrior.glb', hold: { r: 'Skeleton_Blade' }, clips: { ...SKELETON_CLIPS, attack: ['melee', 'Melee_1H_Attack_Slice_Horizontal'] } },
  rogue: { file: 'Skeleton_Rogue.glb', hold: {}, clips: { ...SKELETON_CLIPS, attack: ['melee', 'Melee_Unarmed_Attack_Kick'] } },
  mage: { file: 'Skeleton_Mage.glb', hold: {}, clips: { ...SKELETON_CLIPS, attack: ['ranged', 'Ranged_Magic_Shoot'] } },
  brute: { file: 'Skeleton_Warrior.glb', hold: { r: 'Skeleton_Axe' }, clips: { ...SKELETON_CLIPS, attack: ['melee', 'Melee_2H_Attack_Chop'] } },
};
// Every KayKit character shares one 23-bone rig, so any clip fits any figure. More
// animation files (ranged, special, movement...) are in the kit's assets/kaykit-animations/.
const RIG_FILES = {
  general: 'Rig_Medium_General.glb',
  melee: 'Rig_Medium_CombatMelee.glb',
  ranged: 'Rig_Medium_CombatRanged.glb',
  moves: 'Rig_Medium_MovementAdvanced.glb',
  basic: 'Rig_Medium_MovementBasic.glb',
  special: 'Rig_Medium_Special.glb',
};
const LOOP = new Set(['idle', 'run', 'walk', 'back']); // everything else plays once; all but death fall back to idle

export function createFigures(scene) {
  const loader = new GLTFLoader();
  const load = (f) => loader.loadAsync(DIR + f);
  const models = {};
  const rigs = {};
  const weapons = {};
  const live = [];
  const files = [...new Set(Object.values(FIGURES).map((m) => m.file))];
  const ready = Promise.all([
    ...Object.entries(RIG_FILES).map(([k, f]) => load(f).then((g) => (rigs[k] = g.animations))),
    ...files.map((f) => load(f).then((g) => (models[f] = g.scene))),
    ...[...new Set(Object.values(FIGURES).flatMap((m) => Object.values(m.hold)))].map((w) => load(`weapons/${w}.gltf`).then((g) => (weapons[w] = g.scene))),
  ]);

  // id: the sim's unit id; kind: a FIGURES key. height in metres; facing in radians.
  function spawn(id, kind, { position, facing = 0, height = 1.7, tint } = {}) {
    const fig = FIGURES[kind];
    if (!fig) throw new Error(`no figure "${kind}" (add it to FIGURES in units.js)`);
    const model = cloneSkinned(models[fig.file]);
    const mats = [];
    const box = new THREE.Box3().setFromObject(model);
    // three.js drops the dot from bone names: "handslot.r" loads as "handslotr".
    for (const [hand, w] of Object.entries(fig.hold)) model.getObjectByName(`handslot${hand}`).add(weapons[w].clone());
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.material = o.material.clone(); // own copy, so a hit glow lights only this figure
      if (tint) o.material.color.multiply(new THREE.Color(tint));
      mats.push(o.material);
    });
    model.scale.setScalar(height / (box.max.y - box.min.y));
    const group = new THREE.Group();
    group.add(model);
    group.position.copy(position);
    group.rotation.y = facing;
    scene.add(group);

    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    mixer.addEventListener('finished', () => { if (f.animation !== 'death' && f.animation !== 'idle') f.play('idle'); });
    for (const [name, [rig, clipName]] of Object.entries({ ...DEFAULT_CLIPS, ...fig.clips })) {
      const clip = THREE.AnimationClip.findByName(rigs[rig], clipName);
      if (!clip) throw new Error(`${kind}: no clip ${clipName} in ${RIG_FILES[rig]}`);
      const a = mixer.clipAction(clip);
      if (!LOOP.has(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      actions[name] = a;
    }
    const f = {
      id, kind, group, height, mixer, animation: 'idle', glowMs: 0, glowFull: 1, glowAmount: 0,
      home: group.position.clone(),
      // A short emissive flash (KayKit: keep amount under ~0.25 or the figure goes flat).
      glow(amount, ms, color = 0xffffff) {
        f.glowAmount = amount; f.glowMs = f.glowFull = ms;
        for (const m of mats) m.emissive.set(color);
      },
      setGlow(v) { for (const m of mats) m.emissiveIntensity = v; },
      play(name) {
        const next = actions[name];
        if (!next) return;
        const cur = actions[f.animation];
        next.reset().play();
        if (cur !== next) cur.crossFadeTo(next, name === 'death' ? 0.08 : FADE, false);
        f.animation = name;
      },
      // Head and feet in world space, for framing checks.
      extent() { return [group.position.clone(), group.position.clone().add(new THREE.Vector3(0, height, 0))]; },
    };
    // Stagger idle loops so a line-up doesn't breathe in sync.
    actions.idle.play();
    actions.idle.time = (live.length * 0.37) % actions.idle.getClip().duration;
    mixer.update(0);
    live.push(f);
    return f;
  }

  return {
    ready,
    spawn,
    // dt: animation time (0 during hit-stop); realDt: wall time, so glows still fade.
    update(dt, realDt = dt) {
      for (const f of live) {
        f.mixer.update(dt);
        if (f.glowMs > 0) { f.glowMs = Math.max(0, f.glowMs - realDt * 1000); f.setGlow((f.glowAmount * f.glowMs) / f.glowFull); }
      }
    },
    get: (id) => live.find((f) => f.id === id),
    remove(id) {
      const i = live.findIndex((f) => f.id === id);
      if (i < 0) return;
      const [f] = live.splice(i, 1);
      scene.remove(f.group);
      f.mixer.stopAllAction();
    },
    clear() { for (const f of live.splice(0)) { scene.remove(f.group); f.mixer.stopAllAction(); } },
    list() { return live.map((f) => ({ id: f.id, kind: f.kind, model: FIGURES[f.kind].file, animation: f.animation, clipTime: +f.mixer.time.toFixed(3) })); },
    all: () => live,
  };
}
