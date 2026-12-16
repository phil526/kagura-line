// Rounds, sparks, gold hit stars, explosions and flashes, drawn as instanced glowing quads.
import * as THREE from 'three';
import { CelFx } from './celfx';
import { OvaBoom } from './ovaboom';
import { glow, orb } from './textures';

/** A 4-point star, for the small gold hit stars. */
let starTex: THREE.Texture | null = null;
function star(): THREE.Texture {
  if (starTex) return starTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.translate(32, 32);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30); gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, '#fff3b0'); gr.addColorStop(1, 'rgba(255,200,60,0)');
  g.fillStyle = gr;
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = i % 2 ? 6 : 30; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fill();
  starTex = new THREE.CanvasTexture(c);
  return starTex;
}

/** 0.7.0 (VFX idea 1): a painted muzzle flash, three hot petals with an ink-dark edge, pointing up the canvas
 *  (laid flat along the barrel). */
let flashTex: THREE.Texture | null = null;
function flashShape(): THREE.Texture {
  if (flashTex) return flashTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d')!;
  const petal = (len: number, wid: number, ang: number, col: string) => {
    g.save(); g.translate(32, 112); g.rotate(ang); g.fillStyle = col;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(wid, -len * 0.45, 0, -len); g.quadraticCurveTo(-wid, -len * 0.45, 0, 0); g.fill(); g.restore();
  };
  for (const [l, w, a] of [[104, 15, 0], [52, 10, -0.7], [52, 10, 0.7], [34, 8, -1.3], [34, 8, 1.3]] as const) petal(l, w, a, 'rgba(255,160,60,0.9)');
  for (const [l, w, a] of [[80, 8, 0], [36, 5, -0.7], [36, 5, 0.7]] as const) petal(l, w, a, 'rgba(255,240,190,1)');
  const gr = g.createRadialGradient(32, 112, 0, 32, 112, 22); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = gr; g.fillRect(0, 84, 64, 44);
  flashTex = new THREE.CanvasTexture(c);
  return flashTex;
}
/** A hard little square, for data-glitch flecks and dissolve fragments. */
let sqTex: THREE.Texture | null = null;
function square(): THREE.Texture {
  if (sqTex) return sqTex;
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(2, 2, 12, 12);
  sqTex = new THREE.CanvasTexture(c); sqTex.magFilter = THREE.NearestFilter;
  return sqTex;
}
/** A soft vertical beam (bright at the foot, fading upward), for things arriving. */
let beamTex: THREE.Texture | null = null;
function beam(): THREE.Texture {
  if (beamTex) return beamTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  const h = g.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, 'rgba(255,255,255,0)'); h.addColorStop(0.35, 'rgba(255,255,255,0.5)'); h.addColorStop(0.5, 'rgba(255,255,255,1)'); h.addColorStop(0.65, 'rgba(255,255,255,0.5)'); h.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = h; g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = 'destination-in';
  const v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.7, 'rgba(0,0,0,0.7)'); v.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = v; g.fillRect(0, 0, 64, 256);
  beamTex = new THREE.CanvasTexture(c);
  return beamTex;
}
/** 0.8.0 (VFX ideas 1 and 4): a bullet hole: a dark pit with a ragged rim; the shader adds the glow that cools. */
let holeTex: THREE.Texture | null = null;
function holeShape(): THREE.Texture {
  if (holeTex) return holeTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.28, 'rgba(8,8,10,0.95)'); gr.addColorStop(0.45, 'rgba(30,28,26,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1.5;
  for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28, l = 12 + Math.random() * 14; g.beginPath(); g.moveTo(32 + Math.cos(a) * 6, 32 + Math.sin(a) * 6); g.lineTo(32 + Math.cos(a + 0.2) * l * 0.6, 32 + Math.sin(a + 0.2) * l * 0.6); g.lineTo(32 + Math.cos(a) * l, 32 + Math.sin(a) * l); g.stroke(); }
  holeTex = new THREE.CanvasTexture(c);
  return holeTex;
}
const HOLE_MAX = 260;
function makeHoles(): THREE.InstancedMesh {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('born', new THREE.InstancedBufferAttribute(new Float32Array(HOLE_MAX), 1));
  const mat = new THREE.MeshBasicMaterial({ map: holeShape(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const uT = { value: 0 };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uT = uT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float born; varying float vAge;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvAge = born;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT; varying float vAge;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      { float age = max(0.0, uT - vAge); float hot = exp(-age / 1.1); float rr = length(vMapUv - 0.5) * 2.0;
        float ringK = smoothstep(0.55, 0.15, rr) * smoothstep(0.0, 0.18, rr);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.85, 0.5), hot * hot), ringK * hot);
        diffuseColor.a = max(diffuseColor.a, ringK * hot); }`);
  };
  mat.customProgramCacheKey = () => 'kl-holes';
  const m = new THREE.InstancedMesh(geo, mat, HOLE_MAX); m.count = 0; m.frustumCulled = false; m.renderOrder = 2;
  m.userData.uT = uT;
  return m;
}
const BRASS = new THREE.MeshToonMaterial({ color: 0xc89a40, emissive: 0x302008 });
const SHELL_GEO = new THREE.CylinderGeometry(0.035, 0.035, 0.12, 6); SHELL_GEO.rotateZ(Math.PI / 2);
/** How many spent cases can lie on the deck at once (one instanced draw), and how long each stays. */
const SHELL_MAX = 96, SHELL_LIFE = 6;
export interface Shell { on: boolean; x: number; y: number; z: number; yaw: number; roll: number; sc: number; vx: number; vy: number; vz: number; life: number; spin: number }
/**
 * 0.14.0 (Philip: "a rifle with bullets not projectiles"): a rifle bullet as the reference video draws it: a short fat
 * dash of flat pale colour with a dark ink line round it and a hot tip, no glow ball. White here; the pool tints it.
 */
let bulletTex: THREE.Texture | null = null;
function bulletPic(): THREE.Texture {
  if (bulletTex) return bulletTex;
  const c = document.createElement('canvas'); c.width = 32; c.height = 128;
  const g = c.getContext('2d')!;
  const cap = (inset: number, top: number, bot: number) => { const r = 16 - inset; g.beginPath(); g.moveTo(inset, top + r); g.arc(16, top + r, r, Math.PI, 0); g.lineTo(32 - inset, bot - r * 0.5); g.quadraticCurveTo(16, bot + r * 0.6, inset, bot - r * 0.5); g.closePath(); g.fill(); };
  g.fillStyle = 'rgba(14,11,8,0.92)'; cap(1, 2, 124);            // ink
  g.fillStyle = '#d8d8d8'; cap(6, 8, 116);                        // body (the tail end a tone down)
  g.fillStyle = '#ffffff'; cap(6, 8, 78);                         // the bright front two thirds
  bulletTex = new THREE.CanvasTexture(c); bulletTex.colorSpace = THREE.SRGBColorSpace;
  return bulletTex;
}

/** 0.5.2 (idea 10): muzzle flashes and explosions light the courier and the room for a moment (game.ts turns
 *  the newest into real point lights). */
export const flashes: { x: number; y: number; z: number; col: number; i: number; d: number; life: number; boom: boolean }[] = [];

const _shM = new THREE.Matrix4(), _shQ = new THREE.Quaternion(), _shE = new THREE.Euler(), _shP = new THREE.Vector3(), _shS = new THREE.Vector3();

export class QuadPool {
  mesh: THREE.InstancedMesh;
  n = 0; max: number;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private s = new THREE.Vector3(); private p = new THREE.Vector3(); private c = new THREE.Color();
  constructor(scene: THREE.Scene, tex: THREE.Texture, max: number, private flat: boolean, additive = true) {
    const geo = new THREE.PlaneGeometry(1, 1);
    if (flat) geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, vertexColors: false });
    this.max = max;
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  /** Add one quad; `rot` is about the vertical (flat quads) or the view axis (camera-facing ones). */
  add(x: number, y: number, z: number, sx: number, sz: number, rot: number, col: THREE.Color | number, k = 1, camQ?: THREE.Quaternion) {
    if (this.n >= this.max) return;
    if (this.flat) this.q.setFromAxisAngle(Y, rot);
    else { this.q.copy(camQ!); if (rot) this.q.multiply(tmpQ.setFromAxisAngle(Z, rot)); }
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, sz, 1));
    if (this.flat) this.m.compose(this.p, this.q, this.s.set(sx, 1, sz));
    this.mesh.setMatrixAt(this.n, this.m);
    this.c.set(col as any).multiplyScalar(k);
    this.mesh.setColorAt(this.n, this.c);
    this.n++;
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
  reserve(max: number) { (this.mesh as any).count = max; }
}
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), tmpQ = new THREE.Quaternion();

interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; col: THREE.Color; kind: 'spark' | 'star' | 'glow' | 'smoke' | 'ring' | 'bolt' | 'mflash' | 'sq' | 'drop'; rot: number; grav: number; ex?: number; ez?: number; wait?: number; sx?: number }

export class Fx {
  private mflash: QuadPool; private squares: QuadPool; private beams: QuadPool; private inks: QuadPool; private drops: QuadPool;
  private shells: Shell[] = []; private shellI = 0; private shellMesh: THREE.InstancedMesh; private bullets: QuadPool;
  /** 0.7.0 (VFX idea 4): shockwaves and heat shimmer for the post pass (main.ts projects them to the screen). */
  waves: { x: number; z: number; t: number; life: number; size: number; shim: boolean }[] = [];
  private orbs: QuadPool; private orbCores: QuadPool; private tracers: QuadPool; private sparks: QuadPool; private stars: QuadPool; private smoke: QuadPool; private flatGlow: QuadPool;
  list: Spark[] = [];
  private chunks: { m: THREE.Mesh; vx: number; vy: number; vz: number; life: number; spin: THREE.Vector3 }[] = [];
  private bolts: { line: THREE.Line; life: number }[] = [];
  private camQ = new THREE.Quaternion();
  flashLight: THREE.PointLight;
  private flashK = 0;
  boomLight: THREE.PointLight;
  private boomK = 0;
  /** Inked flame clumps, shards and floor cracks (0.3.2). */
  cel: CelFx;
  /** 0.8.1: NIGHT SORTIE's explosions (painted flipbook fireball, smoke column, dust ring, debris). */
  ova: OvaBoom;
  private holes: THREE.InstancedMesh; private holeN = 0; time = 0;
  /** 0.8.0 (VFX idea 3): how wet the floor is at a point (0 dry .. 1 soaked); set by game.ts per zone. */
  wetAt: ((x: number, z: number) => number) | null = null;
  private reflect: QuadPool;
  /** The lights flashing right now (game.ts fills it from its flash lights). */
  lit: { x: number; z: number; col: number; i: number; k: number; boom: boolean }[] = [];

  constructor(private scene: THREE.Scene) {
    const MAX = 900;
    this.orbs = new QuadPool(scene, orb(), MAX, true);
    this.orbCores = new QuadPool(scene, orb(), MAX, true);
    this.tracers = new QuadPool(scene, glow(), 300, true);
    this.sparks = new QuadPool(scene, glow(), 600, false);
    this.stars = new QuadPool(scene, star(), 120, false);
    this.smoke = new QuadPool(scene, glow(), 200, false, false);
    (this.smoke.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55;
    this.flatGlow = new QuadPool(scene, glow(), 1200, true);
    this.flashLight = new THREE.PointLight(0xffd080, 0, 9, 2); scene.add(this.flashLight);
    this.boomLight = new THREE.PointLight(0xff8030, 0, 16, 2); scene.add(this.boomLight);
    this.cel = new CelFx(scene);
    this.ova = new OvaBoom(scene, true);
    // enemy rounds get a dark ink rim drawn under the glow (normal blending, drawn first)
    this.inks = new QuadPool(scene, orb(), MAX, true, false); this.inks.mesh.renderOrder = 4;
    this.mflash = new QuadPool(scene, flashShape(), 64, true);
    this.squares = new QuadPool(scene, square(), 400, false);
    this.beams = new QuadPool(scene, beam(), 24, false);
    this.drops = new QuadPool(scene, glow(), 300, false);
    this.holes = makeHoles(); scene.add(this.holes);
    this.reflect = new QuadPool(scene, glow(), 48, true); this.reflect.mesh.renderOrder = 1;
    // 0.14.0: spent brass lies on the deck for a few seconds (one instanced mesh, so a long burst costs one draw)
    this.shellMesh = new THREE.InstancedMesh(SHELL_GEO, BRASS, SHELL_MAX); this.shellMesh.count = 0; this.shellMesh.frustumCulled = false; scene.add(this.shellMesh);
    for (let i = 0; i < SHELL_MAX; i++) this.shells.push({ on: false, x: 0, y: 0, z: 0, yaw: 0, roll: 0, sc: 1, vx: 0, vy: 0, vz: 0, life: 0, spin: 0 });
    this.bullets = new QuadPool(scene, bulletPic(), 160, true, false); this.bullets.mesh.renderOrder = 6;
  }

  /** 0.8.0 (VFX ideas 1 and 4): a hole punched in a wall (facing nx, nz) that glows orange and cools to black, and stays. */
  hole(x: number, y: number, z: number, nx: number, nz: number, size = 0.32) {
    const i = this.holeN++ % HOLE_MAX, m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(nx, nz)).multiply(tmpQ.setFromAxisAngle(Z, Math.random() * 6.28));
    m.compose(new THREE.Vector3(x + nx * 0.02, y, z + nz * 0.02), q, new THREE.Vector3(size, size, 1));
    this.holes.setMatrixAt(i, m); this.holes.instanceMatrix.needsUpdate = true;
    const b = this.holes.geometry.getAttribute('born') as THREE.InstancedBufferAttribute; b.setX(i, this.time); b.needsUpdate = true;
    this.holes.count = Math.min(HOLE_MAX, this.holeN);
  }
  /** 0.8.0 (VFX idea 4): sparks thrown off along a direction (a round glancing off, or going on through). */
  ricochet(x: number, y: number, z: number, dx: number, dz: number, n: number, col = 0xffc060, speed = 9) {
    if (this.list.length > 1600) n = Math.min(n, 2);
    const a0 = Math.atan2(dx, dz);
    for (let i = 0; i < n; i++) { const a = a0 + (Math.random() - 0.5) * 0.9, s = speed * (0.5 + Math.random() * 0.7); this.list.push({ x, y, z, vx: Math.sin(a) * s, vy: 1 + Math.random() * 3.5, vz: Math.cos(a) * s, life: 0.18 + Math.random() * 0.22, max: 0.4, size: 0.12, col: new THREE.Color(col), kind: 'spark', rot: 0, grav: 18 }); }
  }
  /** 0.8.0 (VFX idea 8): motes drawn in from all round, the tell of a big charge. */
  suck(x: number, y: number, z: number, r: number, col: number, n = 3) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, rr = r * (0.7 + Math.random() * 0.5), h = (Math.random() - 0.5) * 1.6, life = 0.35 + Math.random() * 0.15;
      this.list.push({ x: x + Math.cos(a) * rr, y: y + h, z: z + Math.sin(a) * rr, vx: -Math.cos(a) * rr / life, vy: -h / life, vz: -Math.sin(a) * rr / life, life, max: life, size: 0.14 + Math.random() * 0.1, col: new THREE.Color(Math.random() < 0.3 ? 0xffffff : col), kind: 'glow', rot: 0, grav: 0 });
    }
  }
  /** 0.8.0 (VFX idea 10): a little fire left burning on the floor (smoulder spots call this). */
  embers(x: number, z: number, k = 1) {
    if (Math.random() < 0.5 * k) this.flame(x + (Math.random() - 0.5) * 0.5, 0.15, z + (Math.random() - 0.5) * 0.5);
    if (Math.random() < 0.12 * k) this.list.push({ x: x + (Math.random() - 0.5) * 0.4, y: 0.4, z: z + (Math.random() - 0.5) * 0.4, vx: 0.25, vy: 0.7 + Math.random() * 0.4, vz: -0.1, life: 2.4, max: 2.4, size: 0.5 + Math.random() * 0.4, col: new THREE.Color(0x3a3c42), kind: 'smoke', rot: Math.random() * 3, grav: -0.1 });
    if (Math.random() < 0.08 * k) this.sparksAt(x, 0.3, z, 1, 0xffb040, 2);
  }
  /** 0.8.0 (VFX idea 5): Spread fires a wide fan: two more flashes splayed out either side. */
  fan(x: number, y: number, z: number, yaw: number) {
    for (const o of [-0.32, 0.32]) { const a = yaw + o, size = 0.6 + Math.random() * 0.3; this.list.push({ x: x + Math.sin(a) * size * 0.6, y, z: z + Math.cos(a) * size * 0.6, vx: 0, vy: 0, vz: 0, life: 0.06, max: 0.06, size, sx: 0.55, col: new THREE.Color(0xffe0a0), kind: 'mflash', rot: a + Math.PI, grav: 0 }); }
    this.list.push({ x, y: 0.06, z, vx: 0, vy: 0, vz: 0, life: 0.08, max: 0.08, size: 1.3, col: new THREE.Color(0xffb050), kind: 'ring', rot: 0, grav: 0 });
  }
  /** 0.8.0 (VFX idea 5): what a special round leaves behind it: homing rounds a smoke trail, ricochets a spark trail. */
  trail(x: number, y: number, z: number, kind: 'smoke' | 'spark') {
    if (this.list.length > 1500) return;
    if (kind === 'smoke') this.list.push({ x, y, z, vx: (Math.random() - 0.5) * 0.3, vy: 0.25, vz: (Math.random() - 0.5) * 0.3, life: 0.55, max: 0.55, size: 0.22, col: new THREE.Color(0xc4d8cc), kind: 'smoke', rot: Math.random() * 3, grav: 0 });
    else this.list.push({ x, y, z, vx: (Math.random() - 0.5) * 1.5, vy: Math.random() * 1.5, vz: (Math.random() - 0.5) * 1.5, life: 0.25, max: 0.25, size: 0.1, col: new THREE.Color(Math.random() < 0.5 ? 0xffa040 : 0xffe090), kind: 'spark', rot: 0, grav: 8 });
  }
  /** 0.8.0 (VFX idea 6): rings that ripple out one after another (the Pulse). */
  ripple(x: number, z: number, r: number, col: number) {
    for (let k = 0; k < 4; k++) this.list.push({ x, y: 0.16, z, vx: 0, vy: 0, vz: 0, life: 0.4, max: 0.4, size: r * (0.45 + k * 0.2), col: new THREE.Color(col), kind: 'ring', rot: 0, grav: 0, wait: k * 0.06 });
  }
  muzzle(x: number, y: number, z: number, col = 0xffd060, yaw?: number) {
    flashes.push({ x, y: y + 0.3, z, col: 0xffb868, i: 9, d: 7, life: 0.07, boom: false });
    this.flashLight.position.set(x, y + 0.5, z); this.flashLight.color.setHex(col); this.flashK = 1;
    this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.06, max: 0.06, size: yaw === undefined ? 1.1 : 0.7, col: new THREE.Color(col), kind: 'glow', rot: 0, grav: 0 });
    if (yaw === undefined) return;
    // 0.7.0 (idea 1): a painted flash laid along the barrel (a new shape each shot), a wisp of smoke and a spent case
    const sx = (Math.random() < 0.5 ? -1 : 1) * (0.55 + Math.random() * 0.25), size = 0.8 + Math.random() * 0.45, off = size * 1.6 * 0.42;
    // the canvas points its petals up, which lies along -z on the floor: turned half round to face down the barrel
    this.list.push({ x: x + Math.sin(yaw) * off, y, z: z + Math.cos(yaw) * off, vx: 0, vy: 0, vz: 0, life: 0.055, max: 0.055, size, sx, col: new THREE.Color(0xffffff), kind: 'mflash', rot: yaw + Math.PI + (Math.random() - 0.5) * 0.25, grav: 0 });
    if (Math.random() < 0.22) this.list.push({ x: x + Math.sin(yaw) * 0.5, y, z: z + Math.cos(yaw) * 0.5, vx: Math.sin(yaw) * 0.8, vy: 0.7, vz: Math.cos(yaw) * 0.8, life: 0.4, max: 0.4, size: 0.2, col: new THREE.Color(0xc8ced4), kind: 'smoke', rot: Math.random() * 3, grav: -0.4 });
    const sh = this.shells[this.shellI++ % this.shells.length], side = yaw - Math.PI / 2;
    sh.sc = 1; this.lastShell = sh; sh.on = true;
    sh.x = x - Math.sin(yaw) * this.shellBack; sh.y = y - 0.02; sh.z = z - Math.cos(yaw) * this.shellBack; sh.yaw = yaw; sh.roll = 0;
    sh.vx = Math.sin(side) * (2.4 + Math.random()) - Math.sin(yaw) * 0.8; sh.vz = Math.cos(side) * (2.4 + Math.random()) - Math.cos(yaw) * 0.8; sh.vy = 2.5 + Math.random() * 1.5; sh.life = SHELL_LIFE; sh.spin = 14 + Math.random() * 10;
  }
  /** 0.7.0 (idea 5): a lick of flame off a dying machine. */
  flame(x: number, y: number, z: number) {
    this.list.push({ x: x + (Math.random() - 0.5) * 0.3, y, z: z + (Math.random() - 0.5) * 0.3, vx: 0, vy: 1.6 + Math.random(), vz: 0, life: 0.3, max: 0.3, size: 0.4 + Math.random() * 0.25, col: new THREE.Color(Math.random() < 0.5 ? 0xff8a20 : 0xffc040), kind: 'glow', rot: 0, grav: 0 });
  }
  /** Called on every explosion (game.ts hooks the rain and puddles to it). */
  onBoom?: (x: number, z: number, size: number) => void;
  /** 0.7.0 (idea 2): a round striking a wall: a gold star, grey chips and a puff of grit. */
  impact(x: number, y: number, z: number) {
    this.hit(x, y, z, 0xffd070);
    for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28, sp = 2 + Math.random() * 3; this.list.push({ x, y, z, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 3, vz: Math.sin(a) * sp, life: 0.45, max: 0.45, size: 0.09, col: new THREE.Color(0x9a9aa0), kind: 'sq', rot: Math.random() * 3, grav: 16 }); }
    this.list.push({ x, y, z, vx: 0, vy: 0.4, vz: 0, life: 0.45, max: 0.45, size: 0.35, col: new THREE.Color(0x8a8a88), kind: 'smoke', rot: Math.random() * 3, grav: 0 });
  }
  /** 0.7.0 (idea 10): data-glitch flecks round something arriving (or a fading echo). */
  glitch(x: number, z: number, col: number, n = 12, h = 1.6) {
    for (let i = 0; i < n; i++) this.list.push({ x: x + (Math.random() - 0.5) * 1.8, y: 0.3 + Math.random() * h, z: z + (Math.random() - 0.5) * 1.8, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 0.6, vz: 0, life: 0.18 + Math.random() * 0.2, max: 0.38, size: 0.08 + Math.random() * 0.16, sx: 1 + Math.random() * 3, col: new THREE.Color(Math.random() < 0.3 ? 0xffffff : col), kind: 'sq', rot: 0, grav: 0, wait: Math.random() * 0.15 });
  }
  /** 0.7.0 (idea 10): glowing fragments lifting off as the courier dissolves. */
  dissolveBits(x: number, z: number, n: number) {
    for (let i = 0; i < n; i++) this.list.push({ x: x + (Math.random() - 0.5) * 0.9, y: 0.2 + Math.random() * 1.9, z: z + (Math.random() - 0.5) * 0.9, vx: (Math.random() - 0.5) * 0.5, vy: 0.8 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.5, life: 0.9 + Math.random() * 0.8, max: 1.7, size: 0.06 + Math.random() * 0.1, col: new THREE.Color(Math.random() < 0.6 ? 0x7fe8ff : 0xffc060), kind: 'sq', rot: Math.random() * 3, grav: -0.6 });
  }
  /** 0.7.0 (idea 7): water thrown up (footfalls, rolls, blasts near puddles). */
  spray(x: number, z: number, n: number, power = 1) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = (0.8 + Math.random() * 2) * power; this.list.push({ x, y: 0.08, z, vx: Math.cos(a) * sp, vy: (2 + Math.random() * 2.5) * power, vz: Math.sin(a) * sp, life: 0.5, max: 0.5, size: 0.07 + Math.random() * 0.06, col: new THREE.Color(0xa8c4dc), kind: 'drop', rot: 0, grav: 14 }); }
  }
  /** 0.7.0 (idea 4): push loose smoke and sparks away from a blast. */
  push(x: number, z: number, r: number, power: number) {
    for (const p of this.list) { if (p.kind !== 'smoke' && p.kind !== 'spark' && p.kind !== 'drop') continue; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < r && d > 0.01) { const k = (1 - d / r) * power; p.vx += (dx / d) * k; p.vz += (dz / d) * k; } }
  }
  /** Small gold stars where a round hits (Philip's rule: small gold stars, no big white bursts). */
  hit(x: number, y: number, z: number, col = 0xffc840) {
    this.list.push({ x, y, z, vx: 0, vy: 0.8, vz: 0, life: 0.16, max: 0.16, size: 0.55, col: new THREE.Color(col), kind: 'star', rot: Math.random() * 3, grav: 0 });
    for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28, s = 3 + Math.random() * 4; this.list.push({ x, y, z, vx: Math.cos(a) * s, vy: 1 + Math.random() * 3, vz: Math.sin(a) * s, life: 0.2, max: 0.2, size: 0.14, col: new THREE.Color(0xffd070), kind: 'spark', rot: 0, grav: 14 }); }
  }
  /** 0.6.0: a bright glint at a muzzle, the half-second warning before a shot. */
  glint(x: number, y: number, z: number) {
    this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.3, max: 0.3, size: 1.1, col: new THREE.Color(0xfff2c8), kind: 'star', rot: Math.random() * 3, grav: 0 });
  }
  sparksAt(x: number, y: number, z: number, n: number, col: number, speed = 6) {
    if (this.list.length > 1600) n = Math.min(n, 2);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = speed * (0.4 + Math.random()); this.list.push({ x, y, z, vx: Math.cos(a) * s, vy: 2 + Math.random() * 5, vz: Math.sin(a) * s, life: 0.3 + Math.random() * 0.3, max: 0.5, size: 0.16, col: new THREE.Color(col), kind: 'spark', rot: 0, grav: 16 }); }
  }
  ring(x: number, z: number, r: number, col: number, life = 0.35) {
    this.list.push({ x, y: 0.15, z, vx: 0, vy: 0, vz: 0, life, max: life, size: r, col: new THREE.Color(col), kind: 'ring', rot: 0, grav: 0 });
  }
  explode(x: number, z: number, size = 1) {
    flashes.push({ x, y: 1.6, z, col: 0xff9a40, i: 40 * size, d: 9 + 4 * size, life: 0.42, boom: true });
    this.boomLight.position.set(x, 2, z); this.boomK = Math.max(this.boomK, 0.8 * size);
    // 0.8.1: the blast itself is NIGHT SORTIE's (ovaboom.ts)
    this.ova.explode(x, z, size);
    this.ring(x, z, 2.9 * size, 0xffc080, 0.4);
    // idea 4: a shockwave across the screen, heat shimmer over the spot, and loose bits shoved outward
    this.waves.push({ x, z, t: 0, life: 0.45 + 0.1 * size, size: 4 + 3 * size, shim: false });
    this.waves.push({ x, z, t: 0, life: 1.4, size: 1.6 + size, shim: true });
    this.push(x, z, 4 + 3 * size, 6 * size);
    this.onBoom?.(x, z, size);
  }
  /** A puff of dark smoke (damaged machines, a hurt hero). */
  puff(x: number, y: number, z: number, size = 0.6) {
    this.list.push({ x, y, z, vx: (Math.random() - 0.5) * 0.6, vy: 1.2 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.6, life: 1 + Math.random() * 0.5, max: 1.5, size, col: new THREE.Color(0x202024), kind: 'smoke', rot: Math.random() * 3, grav: -0.3 });
  }
  /** Lumps of a broken part flying off (uses the part's own material). */
  chunk(x: number, y: number, z: number, mat: THREE.Material, s = 0.25) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mat);
    m.position.set(x, y, z); this.scene.add(m);
    const a = Math.random() * 6.28, v = 3 + Math.random() * 4;
    this.chunks.push({ m, vx: Math.cos(a) * v, vy: 4 + Math.random() * 4, vz: Math.sin(a) * v, life: 1.4, spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, 0) });
  }
  /** A jagged electric arc between two points. */
  bolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, col = 0x80f0ff) {
    const pts: THREE.Vector3[] = []; const n = 8;
    for (let i = 0; i <= n; i++) { const t = i / n, j = i === 0 || i === n ? 0 : 0.5; pts.push(new THREE.Vector3(ax + (bx - ax) * t + (Math.random() - 0.5) * j, ay + (by - ay) * t + (Math.random() - 0.5) * j, az + (bz - az) * t + (Math.random() - 0.5) * j)); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending }));
    this.scene.add(line); this.bolts.push({ line, life: 0.18 });
    // 0.7.0 (idea 6): a white-hot core along the same path, two forks off it, and a blue flicker in the room
    const core = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(p => p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.06, 0.02, (Math.random() - 0.5) * 0.06)))), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending }));
    this.scene.add(core); this.bolts.push({ line: core, life: 0.12 });
    if (this.bolts.length < 60) for (let f = 0; f < 2; f++) {
      const from = pts[2 + Math.floor(Math.random() * (n - 3))], fp = [from.clone()];
      const dir = new THREE.Vector3(bx - ax, by - ay, bz - az).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6));
      for (let k = 1; k <= 3; k++) fp.push(from.clone().addScaledVector(dir, k * 0.35).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.25)));
      const fl = new THREE.Line(new THREE.BufferGeometry().setFromPoints(fp), new THREE.LineBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending }));
      this.scene.add(fl); this.bolts.push({ line: fl, life: 0.1 });
    }
    flashes.push({ x: (ax + bx) / 2, y: 1.6, z: (az + bz) / 2, col: 0x7fc8ff, i: 14, d: 9, life: 0.09, boom: false });
    this.list.push({ x: bx, y: by, z: bz, vx: 0, vy: 0, vz: 0, life: 0.2, max: 0.2, size: 1.6, col: new THREE.Color(col), kind: 'glow', rot: 0, grav: 0 });
  }

  /** 0.9.0 (weapons): a straight tracer line that fades (Line Rifle, Grapple cable flash). */
  streak(ax: number, ay: number, az: number, bx: number, by: number, bz: number, col = 0xfff4d0, life = 0.16) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz)]), new THREE.LineBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending }));
    this.scene.add(line); this.bolts.push({ line, life });
    const n = Math.min(24, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8));
    for (let i = 0; i <= n; i++) { const t = i / n; this.list.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, z: az + (bz - az) * t, vx: 0, vy: 0.2, vz: 0, life: life * 1.6, max: life * 1.6, size: 0.32, col: new THREE.Color(col), kind: 'glow', rot: 0, grav: 0 }); }
  }
  /** 0.9.0 (Tether Blade): a bright crescent swept round the hero, fading fast. */
  slash(x: number, z: number, yaw: number, r: number, arc: number, col = 0xbff4ff, anime = false) {
    // 0.10.0 (VFX 5): the anime smear: a dark ink edge round the outside and a white-hot inner edge
    if (anime) for (const [r0, r1, c, add, life] of [[r * 0.98, r * 1.1, 0x06070c, false, 0.12], [r * 0.82, r * 0.97, 0xffffff, true, 0.1]] as const) {
      const gg = new THREE.RingGeometry(r0, r1, 28, 1, 0, arc); gg.rotateX(-Math.PI / 2);
      const mm = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide }));
      mm.rotation.y = yaw - Math.PI / 2 - arc / 2; mm.position.set(x, add ? 1.02 : 0.98, z); this.scene.add(mm); this.slashes.push({ m: mm, life });
    }
    const geo = new THREE.RingGeometry(r * 0.55, r, 28, 1, 0, arc); geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    // RingGeometry sweeps from +x; turned so the arc is centred on the yaw
    m.rotation.y = yaw - Math.PI / 2 - arc / 2; m.position.set(x, 1.0, z); this.scene.add(m);
    this.slashes.push({ m, life: 0.16 });
    for (let i = 0; i < 10; i++) { const a = yaw + (Math.random() - 0.5) * arc, rr = r * (0.6 + Math.random() * 0.4); this.list.push({ x: x + Math.sin(a) * rr, y: 1, z: z + Math.cos(a) * rr, vx: Math.sin(a) * 3, vy: 0.5, vz: Math.cos(a) * 3, life: 0.2, max: 0.2, size: 0.14, col: new THREE.Color(col), kind: 'spark', rot: 0, grav: 4 }); }
  }
  private slashes: { m: THREE.Mesh; life: number }[] = [];
  lastShell: Shell | null = null;
  /** How far behind the muzzle the spent case leaves the gun (the rifle's port is well back from its long barrel). */
  shellBack = 0.35;

  // ------------------------------------------------------------------ 0.10.0: weapon VFX (Philip: "Add all 10")
  private ribbons: { m: THREE.Mesh; life: number; max: number; vx: number; vz: number; grow: number }[] = [];
  /** A flat glowing band along a path (lines are one pixel wide in WebGL; this has real width). */
  ribbon(pts: THREE.Vector3[], w: number, col: number, life: number, drift: [number, number] = [0, 0], op = 1, grow = 0) {
    if (pts.length < 2 || this.ribbons.length > 90) return;
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const taper = i === 0 || i === pts.length - 1 ? 0.35 : 1, ox = -dz * w * 0.5 * taper, oz = dx * w * 0.5 * taper;
      pos.push(pts[i].x + ox, pts[i].y, pts[i].z + oz, pts[i].x - ox, pts[i].y, pts[i].z - oz);
      if (i) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.frustumCulled = false; m.userData.op = op; m.renderOrder = 5;
    this.scene.add(m); this.ribbons.push({ m, life, max: life, vx: drift[0], vz: drift[1], grow });
  }
  /** A jagged path between two points (for lightning). */
  zig(ax: number, ay: number, az: number, bx: number, by: number, bz: number, n = 8, j = 0.45): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) { const t = i / n, k = i === 0 || i === n ? 0 : j; pts.push(new THREE.Vector3(ax + (bx - ax) * t + (Math.random() - 0.5) * k, ay + (by - ay) * t + (Math.random() - 0.5) * k * 0.4, az + (bz - az) * t + (Math.random() - 0.5) * k)); }
    return pts;
  }
  /** Each heavy weapon's own muzzle flash, painted petals like the carbine's. */
  gunFlash(style: 'cone' | 'spike' | 'star' | 'puff', x: number, y: number, z: number, yaw: number, col = 0xffd060) {
    const at = (d: number) => [x + Math.sin(yaw) * d, z + Math.cos(yaw) * d] as const;
    const P = (size: number, sx: number, off: number, c: number, life: number, rot = 0) => { const [px, pz] = at(off); this.list.push({ x: px, y, z: pz, vx: 0, vy: 0, vz: 0, life, max: life, size, sx, col: new THREE.Color(c), kind: 'mflash', rot: yaw + Math.PI + rot, grav: 0 }); };
    if (style === 'cone') {
      P(1.7, 1.15, 0.95, 0xffffff, 0.07); P(1.2, 0.7, 0.7, 0xffd890, 0.09, 0.4); P(1.2, 0.7, 0.7, 0xffd890, 0.09, -0.4);
      this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.08, max: 0.08, size: 2.2, col: new THREE.Color(0xffc060), kind: 'glow', rot: 0, grav: 0 });
      // a ring of smoke blown out sideways
      for (let i = 0; i < 7; i++) { const a = yaw + (i / 6 - 0.5) * 2.4, [px, pz] = at(0.6); this.list.push({ x: px, y, z: pz, vx: Math.sin(a) * 2.4, vy: 0.4, vz: Math.cos(a) * 2.4, life: 0.55, max: 0.55, size: 0.32, col: new THREE.Color(0xb8bcc4), kind: 'smoke', rot: Math.random() * 3, grav: -0.2 }); }
      flashes.push({ x, y: y + 0.3, z, col: 0xffb868, i: 18, d: 9, life: 0.09, boom: false });
    } else if (style === 'spike') {
      P(2.8, 0.26, 1.7, 0xffffff, 0.07); P(1.3, 0.55, 0.55, col, 0.08);
      this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.16, max: 0.16, size: 1.0, col: new THREE.Color(0xffffff), kind: 'star', rot: yaw, grav: 0 });
      flashes.push({ x, y: y + 0.3, z, col: 0xfff2c8, i: 14, d: 9, life: 0.08, boom: false });
    } else if (style === 'star') {
      this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.05, max: 0.05, size: 0.5, col: new THREE.Color(0xfff0b0), kind: 'star', rot: Math.random() * 3, grav: 0 });
      P(0.55, 0.5, 0.3, 0xffe8a0, 0.04);
    } else {
      P(0.9, 0.9, 0.4, col, 0.07);
      this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.1, max: 0.1, size: 1.2, col: new THREE.Color(col), kind: 'glow', rot: 0, grav: 0 });
      { const [px, pz] = at(0.4); this.list.push({ x: px, y, z: pz, vx: Math.sin(yaw) * 0.8, vy: 0.6, vz: Math.cos(yaw) * 0.8, life: 0.6, max: 0.6, size: 0.4, col: new THREE.Color(0xc8ced4), kind: 'smoke', rot: Math.random() * 3, grav: -0.3 }); }
      flashes.push({ x, y: y + 0.3, z, col, i: 10, d: 7, life: 0.08, boom: false });
    }
  }
  /** A glint that builds before a shot (line rifle). */
  chargeGlint(x: number, y: number, z: number, size: number, col = 0xffffff) { this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.04, max: 0.04, size, col: new THREE.Color(col), kind: 'star', rot: Math.random() * 0.4, grav: 0 }); }
  /** Molten drips off a plasma cut. */
  drips(x: number, y: number, z: number, n = 2) { for (let i = 0; i < n; i++) this.list.push({ x: x + (Math.random() - 0.5) * 0.4, y, z: z + (Math.random() - 0.5) * 0.4, vx: (Math.random() - 0.5) * 0.6, vy: Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.6, life: 0.5, max: 0.5, size: 0.08, col: new THREE.Color(Math.random() < 0.5 ? 0xffa030 : 0xffe080), kind: 'spark', rot: 0, grav: 9 }); }

  // scorch and cut marks on the floor: white hot, then orange, then charred; they fade after a while
  private scorchM: THREE.InstancedMesh | null = null; private scorchD: { x: number; z: number; s: number; t: number; hot: THREE.Color; cold: THREE.Color }[] = []; private scorchI = 0;
  scorch(x: number, z: number, size: number, hot = 0xfff2d0, mid = 0xff7a20) {
    if (!this.scorchM) {
      const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
      this.scorchM = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: glow(), transparent: true, depthWrite: false, opacity: 0.9 }), 96);
      this.scorchM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(96 * 3), 3);
      this.scorchM.count = 0; this.scorchM.frustumCulled = false; this.scorchM.renderOrder = 1; this.scene.add(this.scorchM);
    }
    const d = { x, z, s: size, t: 0, hot: new THREE.Color(hot), cold: new THREE.Color(mid) };
    if (this.scorchD.length < 96) this.scorchD.push(d); else this.scorchD[this.scorchI++ % 96] = d;
  }
  private _sm = new THREE.Matrix4(); private _sc = new THREE.Color(); private _char = new THREE.Color(0x14100c);
  private updateScorch(dt: number) {
    const M = this.scorchM; if (!M) return;
    let n = 0;
    for (const d of this.scorchD) {
      d.t += dt; if (d.t > 10) continue;
      const k = d.t;
      if (k < 0.2) this._sc.copy(d.hot).lerp(d.cold, k / 0.2); else if (k < 1.6) this._sc.copy(d.cold).lerp(this._char, (k - 0.2) / 1.4); else this._sc.copy(this._char);
      const s = d.s * (k > 8 ? 1 - (k - 8) / 2 : 1);
      this._sm.makeScale(s, 1, s).setPosition(d.x, 0.035 + (n % 7) * 0.0015, d.z);
      M.setMatrixAt(n, this._sm); M.setColorAt(n, this._sc); n++;
    }
    M.count = n; M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true;
  }

  // EMP: a see-through dome of hexagons
  private domes: { m: THREE.Mesh; t: number; life: number; r: number }[] = [];
  dome(x: number, z: number, r: number, col: number) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(col) }, uA: { value: 1 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uCol; uniform float uA; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vec2 p=vUv*vec2(30.,9.); p.x+=mod(floor(p.y),2.)*0.5; vec2 f=abs(fract(p)-0.5); float e=max(f.x*1.1+f.y*0.55,f.y*1.15); float edge=smoothstep(0.42,0.5,e); float fr=1.-abs(dot(normalize(vN),normalize(vV))); gl_FragColor=vec4(uCol*(edge*1.1+0.08+fr*0.9)*uA,1.); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    m.position.set(x, 0.05, z); m.renderOrder = 6; this.scene.add(m);
    this.domes.push({ m, t: 0, life: 0.7, r });
  }
  private updateDomes(dt: number) {
    for (let i = this.domes.length - 1; i >= 0; i--) {
      const d = this.domes[i]; d.t += dt; const k = Math.min(1, d.t / d.life);
      d.m.scale.setScalar(d.r * (0.25 + 0.75 * (1 - (1 - Math.min(1, k * 2.5)) ** 3)));
      (d.m.material as THREE.ShaderMaterial).uniforms.uA.value = (1 - k) ** 1.4 * (0.6 + 0.4 * Math.sin(d.t * 60) ** 2);
      if (k >= 1) { this.scene.remove(d.m); d.m.geometry.dispose(); (d.m.material as THREE.Material).dispose(); this.domes.splice(i, 1); }
    }
  }
  private updateRibbons(dt: number) {
    for (let i = this.ribbons.length - 1; i >= 0; i--) {
      const r = this.ribbons[i]; r.life -= dt;
      const k = Math.max(0, r.life / r.max);
      (r.m.material as THREE.MeshBasicMaterial).opacity = r.m.userData.op * k;
      r.m.position.x += r.vx * dt; r.m.position.z += r.vz * dt;
      if (r.grow) r.m.scale.y = 1 + (1 - k) * r.grow;
      if (r.life <= 0) { this.scene.remove(r.m); r.m.geometry.dispose(); (r.m.material as THREE.Material).dispose(); this.ribbons.splice(i, 1); }
    }
  }
  /** 0.9.0 (Plasma Cutter): one frame of the cutting flame, blue-white at the nozzle going orange at the tips. */
  jet(x: number, y: number, z: number, yaw: number, len: number, half: number) {
    if (this.list.length > 1500) return;
    for (let i = 0; i < 4; i++) {
      const a = yaw + (Math.random() - 0.5) * half * 1.6, sp = len * (2.6 + Math.random() * 1.4), life = 0.22 + Math.random() * 0.1;
      this.list.push({ x, y, z, vx: Math.sin(a) * sp, vy: (Math.random() - 0.3) * 0.6, vz: Math.cos(a) * sp, life, max: life, size: 0.28 + Math.random() * 0.3, col: new THREE.Color(Math.random() < 0.55 ? 0x9fe8ff : Math.random() < 0.5 ? 0xffffff : 0xffa850), kind: 'glow', rot: 0, grav: -1 });
    }
  }
  /** Draw this frame's rounds and particles. */
  draw(dt: number, cam: THREE.Camera, foeRounds: { x: number; z: number; vx: number; vz: number; r: number; col: number }[], myRounds: { x: number; z: number; vx: number; vz: number; col: number; big: boolean; y?: number; bul?: boolean }[], spawns: { x: number; z: number; k: number; col: number }[]) {
    this.camQ.copy(cam.quaternion);
    this.time += dt; (this.holes.userData.uT as { value: number }).value = this.time;
    // 0.8.0 (VFX idea 3): flashes and blasts shine back off the wet deck and puddles, a long streak toward the camera
    this.reflect.begin();
    if (this.wetAt) for (const f of this.lit) {
      const w = this.wetAt(f.x, f.z); if (w <= 0.02 || f.k <= 0.01) continue;
      const dx = cam.position.x - f.x, dz = cam.position.z - f.z, a = Math.atan2(dx, dz), l = Math.min(1.6, f.i / 25);
      const len = (f.boom ? 5 : 2.2) * l + 0.6;
      this.reflect.add(f.x + Math.sin(a) * len * 0.35, 0.035, f.z + Math.cos(a) * len * 0.35, (f.boom ? 1.6 : 0.6) * l + 0.2, len, a, f.col, w * f.k * (f.boom ? 0.9 : 0.5));
    }
    this.reflect.end();
    this.orbs.begin(); this.orbCores.begin(); this.tracers.begin(); this.sparks.begin(); this.stars.begin(); this.smoke.begin(); this.flatGlow.begin();
    this.inks.begin(); this.mflash.begin(); this.squares.begin(); this.beams.begin(); this.drops.begin();
    // 0.7.0 (idea 8): enemy rounds: an ink rim, the coloured glow, a hot white core and a short fading trail
    for (const b of foeRounds) {
      const l = Math.hypot(b.vx, b.vz) || 1, ux = b.vx / l, uz = b.vz / l;
      this.inks.add(b.x, 0.99, b.z, b.r * 3.4, b.r * 3.4, 0, 0x000000, 1);
      for (let k = 1; k <= 3; k++) this.orbs.add(b.x - ux * k * b.r * 1.3, 1.0, b.z - uz * k * b.r * 1.3, b.r * (4 - k * 0.8), b.r * (4 - k * 0.8), 0, b.col, 0.5 - k * 0.12, this.camQ);
      this.orbs.add(b.x, 1.0, b.z, b.r * 4.2, b.r * 4.2, 0, b.col, 0.9, this.camQ); this.orbCores.add(b.x, 1.01, b.z, b.r * 2.1, b.r * 2.1, 0, 0xffffff, 0.95, this.camQ); this.flatGlow.add(b.x, 0.05, b.z, 2.2, 2.2, 0, b.col, 0.1);
    }
    // idea 2: our tracers get a bright head and a longer faint tail
    this.bullets.begin();
    for (const b of myRounds) {
      const a = Math.atan2(b.vx, b.vz), y = b.y ?? 1.15, l = Math.hypot(b.vx, b.vz) || 1;
      if (b.bul) {
        // 0.14.0: rifle bullets: a flat inked dash centred on the round, a thin pale line behind it, a faint
        // touch of its colour on the deck
        const len = b.big ? 1.4 : 1.1, w = b.big ? 0.38 : 0.3;
        this.bullets.add(b.x, y, b.z, w, len, a + Math.PI, b.col, 1.15);
        this.tracers.add(b.x - (b.vx / l) * (len * 0.5 + 0.7), y, b.z - (b.vz / l) * (len * 0.5 + 0.7), 0.1, 1.6, a, b.col, 0.3);
        this.flatGlow.add(b.x, 0.05, b.z, 0.9, 1.6, a, b.col, 0.09);
        continue;
      }
      this.tracers.add(b.x, y, b.z, b.big ? 0.5 : 0.32, b.big ? 1.8 : 1.4, a, b.col, 1.2);
      this.tracers.add(b.x - (b.vx / l) * 1.4, y, b.z - (b.vz / l) * 1.4, b.big ? 0.3 : 0.16, 2.6, a, b.col, 0.45);
      this.orbCores.add(b.x + (b.vx / l) * 0.35, y, b.z + (b.vz / l) * 0.35, 0.3, 0.3, 0, 0xfff8e0, 1, this.camQ);
      this.flatGlow.add(b.x, 0.05, b.z, 1.6, 2.6, a, b.col, 0.2);
    }
    // idea 10: things arriving come down a beam of light
    for (const s of spawns) {
      this.flatGlow.add(s.x, 0.1, s.z, 2.6 + s.k * 1.5, 2.6 + s.k * 1.5, s.k * 4, s.col, 0.5 + 0.5 * Math.sin(s.k * 30));
      const w = 0.6 + Math.sin(s.k * Math.PI) * 0.9;
      this.beams.add(s.x, 3.2, s.z, w, 7, 0, s.col, 0.35 + s.k * 0.6, this.camQ); this.beams.add(s.x, 3.2, s.z, w * 0.35, 7, 0, 0xffffff, 0.3 + s.k * 0.5, this.camQ);
      if (Math.random() < 0.25) this.glitch(s.x, s.z, s.col, 1, 2);
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (p.wait && p.wait > 0) { p.wait -= dt; continue; }
      p.life -= dt;
      if (p.life <= 0) { this.list.splice(i, 1); continue; }
      p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.kind === 'spark') { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      const k = p.life / p.max;
      if (p.kind === 'spark') this.sparks.add(p.x, p.y, p.z, p.size, p.size, 0, p.col, k * 2, this.camQ);
      else if (p.kind === 'glow') this.sparks.add(p.x, p.y, p.z, p.size * (1.2 - k * 0.4), p.size * (1.2 - k * 0.4), 0, p.col, k * 1.5, this.camQ);
      else if (p.kind === 'star') this.stars.add(p.x, p.y, p.z, p.size * (0.6 + k * 0.6), p.size * (0.6 + k * 0.6), p.rot + (1 - k) * 2, p.col, 1.4, this.camQ);
      else if (p.kind === 'smoke') { p.vx *= 0.97; p.vz *= 0.97; this.smoke.add(p.x, p.y, p.z, p.size * (1.6 - k * 0.6), p.size * (1.6 - k * 0.6), p.rot, p.col, 1, this.camQ); }
      else if (p.kind === 'ring') this.flatGlow.add(p.x, p.y, p.z, p.size * 2 * (1.1 - k * 0.3), p.size * 2 * (1.1 - k * 0.3), 0, p.col, k * 0.9);
      else if (p.kind === 'mflash') this.mflash.add(p.x, p.y, p.z, p.size * (p.sx ?? 0.6), p.size * 1.6, p.rot, p.col, 1.3);
      else if (p.kind === 'sq') { if (p.grav === 0 && Math.random() < 0.3) continue; this.squares.add(p.x, p.y, p.z, p.size * (p.sx ?? 1), p.size, p.rot, p.col, Math.min(1, k * 2) * 1.4, this.camQ); if (p.y < 0.06 && p.grav > 0) { p.y = 0.06; p.vy = 0; p.vx *= 0.5; p.vz *= 0.5; } }
      else if (p.kind === 'drop') { if (p.y < 0.04) { p.life = 0; continue; } this.drops.add(p.x, p.y, p.z, p.size, p.size * 1.8, 0, p.col, 0.8, this.camQ); }
    }
    this.orbs.end(); this.orbCores.end(); this.tracers.end(); this.sparks.end(); this.stars.end(); this.smoke.end(); this.flatGlow.end();
    this.inks.end(); this.mflash.end(); this.squares.end(); this.beams.end(); this.drops.end(); this.bullets.end();
    let nsh = 0;
    for (const sh of this.shells) {
      if (!sh.on) continue;
      sh.life -= dt;
      if (sh.life <= 0) { sh.on = false; continue; }
      if (sh.spin !== 0) {
        sh.vy -= 18 * dt; sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.z += sh.vz * dt; sh.roll += sh.spin * dt; sh.yaw += sh.spin * 0.3 * dt;
        if (sh.y < 0.04) {
          sh.y = 0.04;
          if (Math.abs(sh.vy) < 1.2) { sh.vy = 0; sh.vx = sh.vz = 0; sh.spin = 0; }   // at rest: it lies where it stopped
          else { sh.vy *= -0.4; sh.vx *= 0.5; sh.vz *= 0.5; sh.spin *= 0.5; }
        }
      }
      // the last half second it blinks away, as arcade litter does
      if (sh.life < 0.5 && Math.floor(sh.life * 24) % 2 === 0) continue;
      _shQ.setFromEuler(_shE.set(sh.roll, sh.yaw, 0, 'YXZ'));
      this.shellMesh.setMatrixAt(nsh++, _shM.compose(_shP.set(sh.x, sh.y, sh.z), _shQ, _shS.setScalar(sh.sc)));
    }
    this.shellMesh.count = nsh; this.shellMesh.instanceMatrix.needsUpdate = true;
    for (let i = this.waves.length - 1; i >= 0; i--) { const w = this.waves[i]; w.t += dt; if (w.t >= w.life) this.waves.splice(i, 1); }
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i]; c.life -= dt;
      c.vy -= 18 * dt; c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.position.z += c.vz * dt;
      if (c.m.position.y < 0.1) { c.m.position.y = 0.1; c.vy *= -0.35; c.vx *= 0.6; c.vz *= 0.6; c.spin.multiplyScalar(0.5); }
      c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt;
      if (c.life <= 0) { this.scene.remove(c.m); c.m.geometry.dispose(); this.chunks.splice(i, 1); }
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]; b.life -= dt;
      (b.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, b.life / 0.18);
      if (b.life <= 0) { this.scene.remove(b.line); b.line.geometry.dispose(); (b.line.material as THREE.Material).dispose(); this.bolts.splice(i, 1); }
    }
    for (let i = this.slashes.length - 1; i >= 0; i--) { const q = this.slashes[i]; q.life -= dt; (q.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, q.life / 0.16) * 0.85; q.m.scale.setScalar(1 + (0.16 - q.life) * 0.8); if (q.life <= 0) { this.scene.remove(q.m); q.m.geometry.dispose(); (q.m.material as THREE.Material).dispose(); this.slashes.splice(i, 1); } }
    this.cel.update(dt); this.ova.update(dt);
    this.updateRibbons(dt); this.updateDomes(dt); this.updateScorch(dt);
    this.flashK = Math.max(0, this.flashK - dt * 18); this.flashLight.intensity = this.flashK * 14;
    this.boomK = Math.max(0, this.boomK - dt * 3); this.boomLight.intensity = this.boomK * 30;
  }

  clear() {
    this.list.length = 0; this.cel.clear(); this.ova.clear(); this.waves.length = 0; this.holeN = 0; this.holes.count = 0;
    for (const sh of this.shells) sh.on = false;
    this.shellMesh.count = 0;
    for (const c of this.chunks) { this.scene.remove(c.m); c.m.geometry.dispose(); }
    this.chunks.length = 0;
    for (const b of this.bolts) this.scene.remove(b.line);
    this.bolts.length = 0;
    for (const q of this.slashes) this.scene.remove(q.m); this.slashes.length = 0;
    for (const r of this.ribbons) this.scene.remove(r.m); this.ribbons.length = 0;
    for (const d of this.domes) this.scene.remove(d.m); this.domes.length = 0;
    this.scorchD.length = 0; if (this.scorchM) this.scorchM.count = 0;
  }
}
