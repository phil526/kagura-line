// 0.8.1: explosions in the NIGHT SORTIE style (Philip: "more like the mecha game we are building").
// The same painted Blender flipbook fireball (assets/fx/boom.png, 4x4 frames: white-hot, yellow, orange, then
// hard-edged dark smoke breaking up), side lobes a beat later, hot fire puffs, a painted smoke column (puff.png),
// a dust ring thrown out along the floor, sparks, and for big machines a cross glint, a beat, the blast, smaller
// pops and burning debris that arcs out trailing smoke.
import * as THREE from 'three';
import { glow } from './textures';
import boomUrl from '../../assets/fx/boom.png';
import puffUrl from '../../assets/fx/puff.png';

const loader = new THREE.TextureLoader();
function sheetTex(url: string) { const t = loader.load(url); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
function canvas(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
/** The OVA cross glint: two long thin rays and a hot core, for a machine's core going critical. */
const crossTex = () => canvas(256, (g, s) => {
  const c = s / 2;
  for (const [w, h] of [[s, 12], [12, s * 0.85]] as const) { const gr = g.createLinearGradient(c - w / 2, c - h / 2, c + w / 2, c + h / 2); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(c - w / 2, c - h / 2, w, h); }
  const r = g.createRadialGradient(c, c, 0, c, c, s * 0.09); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, s, s);
});
/** A soft lumpy puff for hot fire. */
const softPuff = () => canvas(128, (g, n) => {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 22; i++) {
    const a = r() * 6.28, d = r() * 26, x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d, rad = 18 + r() * 22;
    const gr = g.createRadialGradient(x - rad * 0.25, y - rad * 0.25, 0, x, y, rad), l = 225 + Math.floor(r() * 30);
    gr.addColorStop(0, `rgba(${l},${l},${l},0.34)`); gr.addColorStop(0.6, `rgba(${l - 40},${l - 38},${l - 30},0.16)`); gr.addColorStop(1, 'rgba(160,160,170,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.29); g.fill();
  }
  const im = g.getImageData(0, 0, n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const d = Math.hypot(x - n / 2, y - n / 2) / (n / 2); im.data[(y * n + x) * 4 + 3] *= Math.max(0, Math.min(1, (1 - d) * 2.2)); }
  g.putImageData(im, 0, 0);
});

const VS = `
attribute float aSize; attribute vec4 aCol; attribute float aRot; attribute float aAge; attribute float aVar;
varying vec4 vCol; varying float vRot; varying float vAge; varying float vVar;
uniform float uScale;
void main(){
  vCol = aCol; vRot = aRot; vAge = aAge; vVar = aVar;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D tMap; uniform vec3 uTint; uniform float uGrid, uFrames, uHot, uLinear;
varying vec4 vCol; varying float vRot; varying float vAge; varying float vVar;
void main(){
  vec2 uv = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  uv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y) + 0.5;
  if (uGrid > 0.5) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    float f = uFrames > 0.5 ? min(floor(vAge * uFrames), uFrames - 1.0) : floor(vVar * uGrid * uGrid);
    float cx = mod(f, uGrid), cy = floor(f / uGrid);
    uv = vec2((cx + uv.x) / uGrid, 1.0 - (cy + uv.y) / uGrid);
  }
  vec4 t = texture2D(tMap, uv);
  vec3 lin = pow(t.rgb * vCol.rgb, vec3(2.2)) * uTint;
  // the hottest painted bands go over 1 so the bloom picks them up
  if (uHot > 0.0) lin *= 1.0 + uHot * smoothstep(0.55, 0.95, dot(t.rgb, vec3(0.3, 0.55, 0.15)));
  // on Low there is no post pass: hand the screen sRGB instead of linear light
  vec3 outc = uLinear > 0.5 ? lin : pow(min(lin, vec3(1.0)), vec3(1.0 / 2.2));
  gl_FragColor = vec4(outc, t.a * vCol.a);
  if (gl_FragColor.a < 0.01) discard;
}`;

interface P { v: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s0: number; s1: number; r: number; g: number; b: number; r1: number; g1: number; b1: number; a: number; drag: number; grav: number; rot: number; spin: number }

class Particles {
  points: THREE.Points; private ps: P[] = []; private pos: Float32Array; private size: Float32Array; private col: Float32Array; private rot: Float32Array; private age: Float32Array; private vr: Float32Array;
  mat: THREE.ShaderMaterial; fixedRot: number | null = null;
  constructor(scene: THREE.Scene, tex: THREE.Texture, private max: number, additive: boolean, order: number, grid = 0, frames = 0, hot = 0) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.size = new Float32Array(max); this.col = new Float32Array(max * 4); this.rot = new Float32Array(max); this.age = new Float32Array(max); this.vr = new Float32Array(max);
    g.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1)); g.setAttribute('aVar', new THREE.BufferAttribute(this.vr, 1));
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { tMap: { value: tex }, uScale: { value: 400 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uGrid: { value: grid }, uFrames: { value: frames }, uHot: { value: hot }, uLinear: { value: 1 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = order;
    scene.add(this.points);
  }
  get count() { return this.ps.length; }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c0: number, c1: number, a = 1, drag = 1.5, grav = 0, spin = 0) {
    if (this.ps.length >= this.max) this.ps.shift();
    this.ps.push({ x, y, z, vx, vy, vz, life, max: life, s0, s1, r: ((c0 >> 16) & 255) / 255, g: ((c0 >> 8) & 255) / 255, b: (c0 & 255) / 255, r1: ((c1 >> 16) & 255) / 255, g1: ((c1 >> 8) & 255) / 255, b1: (c1 & 255) / 255, a, drag, grav, rot: this.fixedRot ?? Math.random() * 6.28, spin, v: Math.random() * 0.999 });
  }
  update(dt: number) {
    const ps = this.ps; let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; p.life -= dt; if (p.life <= 0) continue;
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k + p.grav * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      if (p.y < 0.05 && p.grav < 0) { p.y = 0.05; p.vy *= -0.3; }
      ps[w++] = p;
    }
    ps.length = w;
    for (let i = 0; i < w; i++) {
      const p = ps[i], t = 1 - p.life / p.max;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.size[i] = p.s0 + (p.s1 - p.s0) * Math.sqrt(t);
      const fadeIn = Math.min(1, t * 12), fadeOut = Math.min(1, (1 - t) * 2.5);
      this.col[i * 4] = p.r + (p.r1 - p.r) * t; this.col[i * 4 + 1] = p.g + (p.g1 - p.g) * t; this.col[i * 4 + 2] = p.b + (p.b1 - p.b) * t; this.col[i * 4 + 3] = p.a * fadeIn * fadeOut;
      this.rot[i] = p.rot; this.age[i] = t; this.vr[i] = p.v;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, w);
    for (const n of ['position', 'aSize', 'aCol', 'aRot', 'aAge', 'aVar']) (g.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() { this.ps.length = 0; }
}

/** World scale against NIGHT SORTIE: its mechs stand ~2.5x taller than our machines. */
const S = 0.42;

export class OvaBoom {
  private boom: Particles; private cel: Particles; private fire: Particles; private glow: Particles; private cross: Particles;
  private all: Particles[];
  private later: { t: number; fn: () => void }[] = []; private clock = 0;
  private chunks: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; hot: number }[] = [];
  constructor(scene: THREE.Scene, hi: boolean) {
    this.cel = new Particles(scene, sheetTex(puffUrl), hi ? 500 : 260, false, 6, 2, 0); this.cel.fixedRot = 0;
    this.cel.mat.uniforms.uTint.value.set(0.8, 0.85, 1.0);
    this.fire = new Particles(scene, softPuff(), 500, true, 7);
    this.fire.mat.uniforms.uTint.value.set(2.4, 2.0, 1.6);
    this.boom = new Particles(scene, sheetTex(boomUrl), hi ? 70 : 40, false, 7, 4, 16, 1.1); this.boom.fixedRot = 0;
    this.glow = new Particles(scene, glow(), 900, true, 8);
    this.glow.mat.uniforms.uTint.value.set(3, 3, 3);
    this.cross = new Particles(scene, crossTex(), 16, true, 9); this.cross.fixedRot = 0;
    this.cross.mat.uniforms.uTint.value.set(1.8, 1.8, 1.8);
    this.all = [this.cel, this.fire, this.boom, this.glow, this.cross];
  }
  /** Pixels per world unit at distance 1 (main.ts sets it from the canvas height and the camera's fov). */
  setScale(s: number) { for (const p of this.all) p.mat.uniforms.uScale.value = s; }
  /** True while the post pass takes linear light (High); false on Low. */
  setLinear(on: boolean) { for (const p of this.all) p.mat.uniforms.uLinear.value = on ? 1 : 0; }
  after(s: number, fn: () => void) { this.later.push({ t: this.clock + s, fn }); }
  update(dt: number) {
    this.clock += dt;
    if (this.later.length) { const due = this.later.filter(l => l.t <= this.clock); this.later = this.later.filter(l => l.t > this.clock); for (const l of due) l.fn(); }
    // burning debris: arcs out, trails smoke, bounces once, kicks up a puff
    for (const c of this.chunks) {
      c.t -= dt; c.vy -= 22 * S * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.y < 0.1) { c.y = 0.1; if (c.vy < -2) { c.vy *= -0.3; c.vx *= 0.5; c.vz *= 0.5; this.cel.emit(c.x, 0.15, c.z, 0, 0.3, 0, 0.9, 0.5 * S, 1.4 * S, 0xa8a0a0, 0x5a5460, 0.7, 2); } else { c.vx *= 0.8; c.vz *= 0.8; c.vy = 0; } }
      this.glow.emit(c.x, c.y, c.z, 0, 0, 0, 0.06, (0.55 * c.hot + 0.2) * S * 1.6, 0.2 * S, 0xffd080, 0xff5010, 1);
      if (Math.random() < 0.7) this.cel.emit(c.x, c.y, c.z, c.vx * 0.05, 0.3, c.vz * 0.05, 0.7 + Math.random() * 0.5, 0.35 * S * 1.5, 1.3 * S * 1.5, 0x3a3236, 0x2a2630, 0.75, 1.5, 0.1);
    }
    this.chunks = this.chunks.filter(c => c.t > 0);
    for (const p of this.all) p.update(dt);
  }
  sparks(x: number, y: number, z: number, n: number, col = 0xffb040) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, sp = (6 + Math.random() * 10) * S; this.glow.emit(x, y, z, Math.cos(a) * sp, (3 + Math.random() * 7) * S, Math.sin(a) * sp, 0.3 + Math.random() * 0.4, 0.45 * S * 1.4, 0.15 * S, col, 0xff4010, 1, 2, -18 * S); }
  }
  /** The blast: flash, painted fireball + lobes, fire puffs, a smoke column, a dust ring, sparks. */
  explode(x: number, z: number, size = 1, dust = true) {
    const s = size * S, y = 0;
    this.glow.emit(x, y + 0.5 * s, z, 0, 0, 0, 0.16, 6 * s, 10 * s, 0xfff0c0, 0xff8030, 1);
    const life = 0.95 + size * 0.25;
    this.boom.emit(x, y + 0.6 * s + 0.4, z, 0, 1.2 * S, 0, life, 8 * s, 9.5 * s, 0xffffff, 0xffffff, 1, 0.5, 0.6 * S);
    const lobes = Math.round(1 + size * 1.6);
    for (let i = 0; i < lobes; i++) {
      const a = Math.random() * 6.28, o = (0.8 + Math.random()) * s;
      this.after(0.04 + Math.random() * 0.16, () => this.boom.emit(x + Math.cos(a) * o, y + (0.3 + Math.random()) * s + 0.3, z + Math.sin(a) * o, Math.cos(a) * s, 1.6 * S, Math.sin(a) * s, life * 0.85, 4 * s, 5.2 * s, 0xffffff, 0xffffff, 1, 0.8, 0.4 * S));
    }
    for (let i = 0; i < 4 * size; i++) {
      const a = Math.random() * 6.28, sp = (3 + Math.random() * 6) * s;
      this.fire.emit(x + Math.cos(a) * 0.5 * s, y + (0.3 + Math.random()) * s, z + Math.sin(a) * 0.5 * s, Math.cos(a) * sp, (2 + Math.random() * 4 * size) * S, Math.sin(a) * sp, 0.35 + Math.random() * 0.25, 1.2 * s, 2.4 * s, 0xffe070, 0xc83018, 1, 3.5, 1 * S);
    }
    // the smoke column left behind, painted (kept a little lighter than the mecha game's: our floors are dark)
    for (let i = 0; i < 3 * size; i++) {
      const a = Math.random() * 6.28, sp = (0.5 + Math.random() * 1.5) * s;
      this.after(0.35 + Math.random() * 0.3, () => this.cel.emit(x + Math.cos(a) * s, y + 1.5 * s + Math.random() * 2 * s, z + Math.sin(a) * s, Math.cos(a) * sp, (1.6 + Math.random() * 1.6) * S, Math.sin(a) * sp, 2.4 + Math.random() * 1.4, 2.6 * s, 5 * s, 0x5a4e58, 0x34303a, 0.85, 1.2, 0.35 * S));
    }
    if (dust) {
      // a ring of dust and grit thrown out along the deck
      const n = Math.round(8 + size * 6);
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + Math.random() * 0.3, sp = (13 + Math.random() * 5) * s; this.cel.emit(x + Math.cos(a) * s, 0.2, z + Math.sin(a) * s, Math.cos(a) * sp, (0.4 + Math.random() * 0.6) * S, Math.sin(a) * sp, 0.9 + Math.random() * 0.4, 1.3 * s, 3.6 * s, 0xd0ccd0, 0x8a8690, 0.42, 3.2, 0.1 * S); }
    }
    this.sparks(x, y + 0.5 * s + 0.4, z, Math.round(8 * size));
    // big ones throw burning debris
    if (size >= 1.2) {
      const nc = Math.round(2 + size * 2);
      for (let i = 0; i < nc; i++) { const a = Math.random() * 6.28, sp = (6 + Math.random() * 8) * S; this.chunks.push({ x, y: 1, z, vx: Math.cos(a) * sp, vy: (8 + Math.random() * 9) * S, vz: Math.sin(a) * sp, t: 1.2 + Math.random() * 0.8, hot: Math.random() }); }
    }
  }
  /** A machine's core goes critical: a flash and a cross of light (the blast follows a beat later). */
  critical(x: number, z: number, size: number) {
    const s = size * S;
    this.glow.emit(x, 1.2, z, 0, 0, 0, 0.2, 2 * s, 4 * s, 0xffffff, 0x9fe0ff, 0.8);
    this.cross.emit(x, 1.4, z, 0, 0, 0, 0.36, 9 * s, 14 * s, 0xffffff, 0xffd090, 1, 0, 0, 0);
    this.cross.emit(x, 1.4, z, 0, 0, 0, 0.26, 4 * s, 8 * s, 0xffe8b0, 0xff8040, 0.9, 0, 0, 0);
    this.sparks(x, 1.2, z, Math.round(6 * size), 0xfff0c0);
  }
  /** Smaller pops round a big blast, one after another. */
  pops(x: number, z: number, size: number, n: number) {
    for (let i = 0; i < n; i++) this.after(0.22 + i * 0.17 + Math.random() * 0.08, () => this.explode(x + (Math.random() - 0.5) * 2.5 * size * S, z + (Math.random() - 0.5) * 2.5 * size * S, 0.45 + size * 0.15, false));
  }
  clear() { for (const p of this.all) p.clear(); this.chunks = []; this.later = []; }
}
