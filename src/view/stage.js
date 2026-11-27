import * as THREE from 'three';

// The arena: a fixed side-on camera like a turn-based RPG, heroes on the left, skeletons
// on the right. Readable, not fancy (polish goes to the presses, the cut-in and the hit).
// The camera pulls back on narrow screens until the whole line-up fits.

function sky(top, bottom) {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Figure spots. Heroes face right (+x), skeletons face left. Up to three skeletons.
const SPOTS = {
  ren: { position: new THREE.Vector3(-1.15, 0, 0.5), facing: Math.PI / 2 },
  vesper: { position: new THREE.Vector3(-2.65, 0, -0.35), facing: Math.PI / 2 },
  foe1: { position: new THREE.Vector3(1.2, 0, 0.55), facing: -Math.PI / 2 },
  foe2: { position: new THREE.Vector3(2.05, 0, -0.55), facing: -Math.PI / 2 },
  foe3: { position: new THREE.Vector3(2.9, 0, 0.45), facing: -Math.PI / 2 },
};

function fightStage() {
  const group = new THREE.Group();
  // Lighting first: a warm key from the front-left, a cool fill from the sky, a rim from behind.
  const sun = new THREE.DirectionalLight(0xffe6c4, 2.8);
  sun.position.set(-6, 10, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: 1, far: 40 });
  sun.shadow.bias = -0.0005;
  const rim = new THREE.DirectionalLight(0x9db8ff, 1.1);
  rim.position.set(3, 6, -8);
  group.add(sun, rim, new THREE.HemisphereLight(0xa8bce8, 0x3a2c22, 1.3));

  const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 48), new THREE.MeshStandardMaterial({ color: 0x6b5d4c, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  // A paler fighting circle so the line-up reads against the floor.
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.1, 4.3, 64), new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.8 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0.35, 0.01, 0);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(4.1, 64), new THREE.MeshStandardMaterial({ color: 0x7d6d58, roughness: 0.95 }));
  inner.rotation.x = -Math.PI / 2;
  inner.position.set(0.35, 0.005, 0);
  inner.receiveShadow = true;
  group.add(ground, inner, ring);
  // A few broken pillars behind, for depth.
  const stone = new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.9 });
  for (const [x, z, h] of [[-4.5, -4.2, 2.6], [-1.6, -5.2, 1.4], [1.8, -5.0, 3.1], [5.0, -4.0, 1.9]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, h, 10), stone);
    p.position.set(x, h / 2, z);
    p.castShadow = p.receiveShadow = true;
    group.add(p);
  }
  return {
    group,
    background: sky('#3d4f78', '#d9b98e'),
    fog: new THREE.Fog(0xcfb08a, 14, 34),
    spots: SPOTS,
    // Side-on, a little above eye level.
    camera: { position: new THREE.Vector3(0.35, 2.4, 7.3), target: new THREE.Vector3(0.35, 1.0, 0), fov: 38 },
    // The line-up that must fit on screen (x from Vesper's back to the last skeleton).
    fit: { halfWidth: 3.75, halfHeight: 1.6 },
  };
}

const STAGES = { fight: fightStage };

export function createStage(scene, mode) {
  const st = STAGES[mode]();
  scene.add(st.group);
  scene.background = st.background;
  scene.fog = st.fog;
  return { ...st, dispose() { scene.remove(st.group); } };
}

// Point the camera at the stage. On a narrow (phone) screen, back off along the same line
// until fit.halfWidth fits across; the fixed side-on angle stays the same.
export function frameCamera(camera, st, aspect, shake = null) {
  const c = st.camera;
  const dir = c.position.clone().sub(c.target);
  const base = dir.length();
  const tan = Math.tan(THREE.MathUtils.degToRad(c.fov / 2));
  const need = Math.max(base, st.fit.halfWidth / (tan * aspect), st.fit.halfHeight / tan);
  camera.fov = c.fov;
  camera.aspect = aspect;
  camera.position.copy(c.target).add(dir.normalize().multiplyScalar(need));
  // Phones: the line-up sits a little high so the press area below stays clear.
  const lift = aspect < 1 ? 0.6 : 0;
  camera.position.y -= lift;
  const target = c.target.clone();
  target.y -= lift;
  if (shake) { camera.position.add(shake); target.add(shake); }
  camera.lookAt(target);
  camera.updateProjectionMatrix();
}
