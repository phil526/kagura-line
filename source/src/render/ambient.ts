// Weather and life in a floor: rain and splashes (docks), leaks (transit), drifting dust (servers), puddle
// ripples, steam from the vents, scraps of paper in the wind, and marks left on the floor (scorch, scuffs,
// footprints, rubble) that stay for the rest of the floor.
import * as THREE from 'three';
import { glow } from './textures';
import { QuadPool } from './fx';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s: number; rot: number; vr: number }

let markTex: THREE.Texture | null = null;
function marks(): THREE.Texture {
  if (markTex) return markTex;
  // 2x2 atlas: scorch, scuff, footprint, rubble
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const rg = (x: number, y: number, r: number, a: number) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(10,8,6,${a})`); gr.addColorStop(0.6, `rgba(20,16,12,${a * 0.6})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  rg(32, 32, 30, 0.9); for (let i = 0; i < 10; i++) { const a = i * 0.63; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(a) * 30, 32 + Math.sin(a) * 30); g.stroke(); }
  rg(96, 32, 10, 0.85); g.fillStyle = 'rgba(255,220,160,0.25)'; g.fillRect(93, 29, 6, 6);
  g.fillStyle = 'rgba(8,10,14,0.55)'; g.beginPath(); g.ellipse(26, 96, 7, 12, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(26, 112, 6, 5, 0, 0, 7); g.fill();
  g.beginPath(); g.ellipse(40, 90, 7, 12, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(40, 106, 6, 5, 0, 0, 7); g.fill();
  for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(${40 + i * 5},${36 + i * 4},${30 + i * 3},0.9)`; g.fillRect(70 + Math.random() * 44, 70 + Math.random() * 44, 4 + Math.random() * 8, 4 + Math.random() * 6); }
  markTex = new THREE.CanvasTexture(c);
  return markTex;
}

export class Ambient {
  private rain: THREE.LineSegments; private rainN = 0; private drops: { x: number; y: number; z: number; v: number }[] = [];
  private splash: QuadPool; private steam: QuadPool; private dust: QuadPool; private paper: QuadPool;
  private ps: { splash: P[]; steam: P[]; dust: P[]; paper: P[] } = { splash: [], steam: [], dust: [], paper: [] };
  private marks: THREE.InstancedMesh; private markN = 0; private markMax = 360;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private camQ = new THREE.Quaternion();
  private zone = 'docks'; private vents: { x: number; z: number }[] = []; private puddles: { x: number; z: number; r: number }[] = [];
  private stepT = 0; private stepSide = 1;

  constructor(private scene: THREE.Scene) {
    const max = 900;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 6), 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9ab8d8, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.rain.frustumCulled = false; scene.add(this.rain);
    for (let i = 0; i < max; i++) this.drops.push({ x: 0, y: 0, z: 0, v: 0 });
    this.splash = new QuadPool(scene, glow(), 300, true);
    this.steam = new QuadPool(scene, glow(), 200, false, false);
    (this.steam.mesh.material as THREE.MeshBasicMaterial).opacity = 0.32;
    this.dust = new QuadPool(scene, glow(), 160, false);
    this.paper = new QuadPool(scene, glow(), 30, false, false);
    const pm = this.paper.mesh.material as THREE.MeshBasicMaterial; pm.map = null; pm.needsUpdate = true; pm.side = THREE.DoubleSide;
    const mg = new THREE.PlaneGeometry(1, 1); mg.rotateX(-Math.PI / 2);
    const uv = mg.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
    const mm = new THREE.MeshBasicMaterial({ map: marks(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    mm.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vMapUv + cell * 0.5;');
    };
    this.marks = new THREE.InstancedMesh(mg, mm, this.markMax);
    mg.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(this.markMax * 2), 2));
    this.marks.count = 0; this.marks.frustumCulled = false; this.marks.renderOrder = 1; scene.add(this.marks);
  }

  reset(zone: string, vents: { x: number; z: number }[], puddles: { x: number; z: number; r: number }[]) {
    this.zone = zone; this.vents = vents; this.puddles = puddles;
    this.rainN = zone === 'docks' ? 900 : zone === 'transit' ? 160 : 0;
    for (const d of this.drops) d.y = -1;
    this.markN = 0; this.marks.count = 0;
    this.ps = { splash: [], steam: [], dust: [], paper: [] };
  }

  /** 0.7.0: the effects layer, for water thrown up by feet and blasts. */
  fx?: { spray(x: number, z: number, n: number, power?: number): void };
  /** 0.7.0 (VFX ideas 4 and 7): a blast clears the rain round it for a moment, shoves the steam and dust, and throws
   *  water up off the wet decks and any puddle it lands in. */
  blast(x: number, z: number, size: number) {
    const r = 3 + size * 3;
    for (const d of this.drops) { const dx = d.x - x, dz = d.z - z, l = Math.hypot(dx, dz); if (l < r && l > 0.01) { d.x = x + (dx / l) * r; d.z = z + (dz / l) * r; } }
    for (const list of [this.ps.steam, this.ps.dust, this.ps.paper]) for (const p of list) { const dx = p.x - x, dz = p.z - z, l = Math.hypot(dx, dz); if (l < r * 1.5 && l > 0.01) { p.vx += (dx / l) * 6 * size; p.vz += (dz / l) * 6 * size; } }
    const wet = this.zone === 'docks' || this.puddles.some(p => Math.hypot(p.x - x, p.z - z) < p.r + size * 1.5);
    if (wet && this.fx) this.fx.spray(x, z, Math.round(14 * size), 1.2 + size * 0.4);
  }

  /** A mark on the floor: 0 scorch, 1 scuff, 2 footprints, 3 rubble. */
  mark(kind: number, x: number, z: number, size: number, rot = Math.random() * 6.28) {
    const i = this.markN % this.markMax;
    this.q.setFromAxisAngle(Y, rot);
    this.m4.compose(new THREE.Vector3(x, 0.031 + (i % 7) * 0.0004, z), this.q, new THREE.Vector3(size, 1, size));
    this.marks.setMatrixAt(i, this.m4);
    const cell = this.marks.geometry.getAttribute('cell') as THREE.InstancedBufferAttribute;
    cell.setXY(i, kind % 2, kind < 2 ? 1 : 0); cell.needsUpdate = true;
    this.markN++; this.marks.count = Math.min(this.markMax, this.markN);
    this.marks.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, t: number, cam: THREE.Camera, hx: number, hz: number, moving: number, moveYaw: number) {
    this.camQ.copy(cam.quaternion);
    // ---- rain: streaks in a box round the hero, splashes where they land
    const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
    let n = 0;
    const leak = this.zone === 'transit';
    for (let i = 0; i < this.rainN; i++) {
      const d = this.drops[i];
      if (d.y <= 0) {
        if (d.y > -0.5 && d.v > 0 && Math.random() < 0.35) this.ps.splash.push({ x: d.x, y: 0.06, z: d.z, vx: 0, vy: 0, vz: 0, life: 0.25, max: 0.25, s: 0.35, rot: 0, vr: 0 });
        d.x = hx + (Math.random() - 0.5) * (leak ? 18 : 30); d.z = hz + (Math.random() - 0.6) * (leak ? 14 : 26); d.y = 6 + Math.random() * 6; d.v = leak ? 9 : 16 + Math.random() * 6;
        if (leak) { d.x = Math.round(d.x / 3) * 3 + 0.3; d.z = Math.round(d.z / 3) * 3 + 0.7; d.y = 3 + Math.random() * 3; }
      }
      d.y -= d.v * dt;
      const len = leak ? 0.25 : 0.7;
      pos.setXYZ(n++, d.x, d.y, d.z); pos.setXYZ(n++, d.x - (leak ? 0 : 0.12), d.y + len, d.z - (leak ? 0 : 0.05));
    }
    this.rain.geometry.setDrawRange(0, n); pos.needsUpdate = true;
    // puddle ripples
    for (const p of this.puddles) if (Math.random() < dt * (this.zone === 'docks' ? 5 : 1.5)) this.ps.splash.push({ x: p.x + (Math.random() - 0.5) * p.r, y: 0.05, z: p.z + (Math.random() - 0.5) * p.r * 0.6, vx: 0, vy: 0, vz: 0, life: 0.9, max: 0.9, s: 0.9, rot: 0, vr: 0 });
    // steam from the vents
    for (const v of this.vents) if (Math.random() < dt * 14 && Math.hypot(v.x - hx, v.z - hz) < 26) this.ps.steam.push({ x: v.x + (Math.random() - 0.5) * 0.3, y: 0.2, z: v.z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 0.4, vy: 1.4 + Math.random(), vz: (Math.random() - 0.5) * 0.4, life: 1.6, max: 1.6, s: 0.6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 2 });
    // dust in the server stacks (and a little everywhere)
    if (this.ps.dust.length < (this.zone === 'servers' ? 140 : 50) && Math.random() < 0.7) this.ps.dust.push({ x: hx + (Math.random() - 0.5) * 26, y: 0.3 + Math.random() * 3, z: hz + (Math.random() - 0.6) * 20, vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.3) * 0.2, vz: (Math.random() - 0.5) * 0.3, life: 4 + Math.random() * 3, max: 7, s: 0.07 + Math.random() * 0.06, rot: 0, vr: 0 });
    // scraps of paper blowing across (docks and transit)
    if (this.zone !== 'servers' && this.ps.paper.length < 10 && Math.random() < dt * 1.2) this.ps.paper.push({ x: hx - 16, y: 0.3 + Math.random() * 1.5, z: hz + (Math.random() - 0.5) * 18, vx: 4 + Math.random() * 3, vy: 0, vz: (Math.random() - 0.5) * 2, life: 9, max: 9, s: 0.22, rot: Math.random() * 6, vr: 4 + Math.random() * 6 });
    // wet footprints behind the hero on the docks
    if (this.zone === 'docks' && moving > 2) { this.stepT -= dt; if (this.stepT <= 0) { this.stepT = 0.3; this.stepSide *= -1; this.mark(2, hx + Math.cos(moveYaw) * 0.12 * this.stepSide, hz - Math.sin(moveYaw) * 0.12 * this.stepSide, 0.55, moveYaw); this.fx?.spray(hx + Math.cos(moveYaw) * 0.12 * this.stepSide, hz - Math.sin(moveYaw) * 0.12 * this.stepSide, 3, 0.5); } }
    // 0.7.0 (idea 7): splashing through puddles anywhere
    else if (moving > 2 && this.fx && this.puddles.some(p => Math.hypot(p.x - hx, p.z - hz) < p.r)) { this.stepT -= dt; if (this.stepT <= 0) { this.stepT = 0.28; this.fx.spray(hx, hz, 4, 0.6); } }
    // draw
    this.splash.begin(); this.steam.begin(); this.dust.begin(); this.paper.begin();
    const step = (list: P[], f: (p: P, k: number) => void, drag = 1) => {
      for (let i = list.length - 1; i >= 0; i--) { const p = list[i]; p.life -= dt; if (p.life <= 0) { list.splice(i, 1); continue; } p.vx *= drag; p.vz *= drag; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt; f(p, p.life / p.max); }
    };
    step(this.ps.splash, (p, k) => this.splash.add(p.x, p.y, p.z, p.s * (1.6 - k), p.s * (1.6 - k), 0, 0x9ab8d8, k * 0.6));
    step(this.ps.steam, (p, k) => this.steam.add(p.x, p.y, p.z, p.s * (2.4 - k * 1.4), p.s * (2.4 - k * 1.4), p.rot, 0xb8c4cc, Math.min(1, k * 2), this.camQ), 0.99);
    step(this.ps.dust, (p, k) => this.dust.add(p.x, p.y, p.z, p.s, p.s, 0, this.zone === 'servers' ? 0x60ffd0 : 0xffe0b0, Math.sin(k * Math.PI) * 0.7 * (0.6 + 0.4 * Math.sin(t * 3 + p.x)), this.camQ));
    step(this.ps.paper, (p) => { p.y = Math.max(0.05, p.y + Math.sin(t * 3 + p.z) * dt * 0.8); this.paper.add(p.x, p.y, p.z, p.s, p.s * 0.75, p.rot, 0xd8d0c0, 1, this.camQ); });
    this.splash.end(); this.steam.end(); this.dust.end(); this.paper.end();
  }
}
const Y = new THREE.Vector3(0, 1, 0);
