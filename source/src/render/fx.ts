// Rounds, sparks, gold hit stars, explosions and flashes, drawn as instanced glowing quads.
import * as THREE from 'three';
import { CelFx } from './celfx';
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

/** 0.5.2 (idea 10): muzzle flashes and explosions light the courier and the room for a moment (game.ts turns
 *  the newest into real point lights). */
export const flashes: { x: number; y: number; z: number; col: number; i: number; d: number; life: number; boom: boolean }[] = [];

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

interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; col: THREE.Color; kind: 'spark' | 'star' | 'glow' | 'smoke' | 'ring' | 'bolt'; rot: number; grav: number; ex?: number; ez?: number }

export class Fx {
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
  }

  muzzle(x: number, y: number, z: number, col = 0xffd060) {
    flashes.push({ x, y: y + 0.3, z, col: 0xffb868, i: 9, d: 7, life: 0.07, boom: false });
    this.flashLight.position.set(x, y + 0.5, z); this.flashLight.color.setHex(col); this.flashK = 1;
    this.list.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.06, max: 0.06, size: 1.1, col: new THREE.Color(col), kind: 'glow', rot: 0, grav: 0 });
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
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = speed * (0.4 + Math.random()); this.list.push({ x, y, z, vx: Math.cos(a) * s, vy: 2 + Math.random() * 5, vz: Math.sin(a) * s, life: 0.3 + Math.random() * 0.3, max: 0.5, size: 0.16, col: new THREE.Color(col), kind: 'spark', rot: 0, grav: 16 }); }
  }
  ring(x: number, z: number, r: number, col: number, life = 0.35) {
    this.list.push({ x, y: 0.15, z, vx: 0, vy: 0, vz: 0, life, max: life, size: r, col: new THREE.Color(col), kind: 'ring', rot: 0, grav: 0 });
  }
  explode(x: number, z: number, size = 1) {
    flashes.push({ x, y: 1.6, z, col: 0xff9a40, i: 40 * size, d: 9 + 4 * size, life: 0.42, boom: true });
    this.boomLight.position.set(x, 2, z); this.boomK = Math.max(this.boomK, 0.8 * size);
    // one short hot flash under the cels, then the drawn blast does the rest
    this.list.push({ x, y: 1, z, vx: 0, vy: 0, vz: 0, life: 0.1, max: 0.1, size: 1.5 * size, col: new THREE.Color(0xffd080), kind: 'glow', rot: 0, grav: 0 });
    this.cel.boom(x, z, size);
    this.sparksAt(x, 1, z, Math.round(8 * size), 0xffe0a0, 10 * size);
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
    this.list.push({ x: bx, y: by, z: bz, vx: 0, vy: 0, vz: 0, life: 0.2, max: 0.2, size: 1.6, col: new THREE.Color(col), kind: 'glow', rot: 0, grav: 0 });
  }

  /** Draw this frame's rounds and particles. */
  draw(dt: number, cam: THREE.Camera, foeRounds: { x: number; z: number; r: number; col: number }[], myRounds: { x: number; z: number; vx: number; vz: number; col: number; big: boolean; y?: number }[], spawns: { x: number; z: number; k: number; col: number }[]) {
    this.camQ.copy(cam.quaternion);
    this.orbs.begin(); this.orbCores.begin(); this.tracers.begin(); this.sparks.begin(); this.stars.begin(); this.smoke.begin(); this.flatGlow.begin();
    for (const b of foeRounds) { this.orbs.add(b.x, 1.0, b.z, b.r * 4.2, b.r * 4.2, 0, b.col, 0.9); this.orbCores.add(b.x, 1.01, b.z, b.r * 2.1, b.r * 2.1, 0, 0xffffff, 0.95); this.flatGlow.add(b.x, 0.05, b.z, 2.2, 2.2, 0, b.col, 0.1); }
    for (const b of myRounds) { const a = Math.atan2(b.vx, b.vz); this.tracers.add(b.x, b.y ?? 1.15, b.z, b.big ? 0.5 : 0.32, b.big ? 1.8 : 1.4, a, b.col, 1.2); this.flatGlow.add(b.x, 0.05, b.z, 1.6, 2.6, a, b.col, 0.2); }
    for (const s of spawns) this.flatGlow.add(s.x, 0.1, s.z, 2.6 + s.k * 1.5, 2.6 + s.k * 1.5, s.k * 4, s.col, 0.5 + 0.5 * Math.sin(s.k * 30));
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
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
    }
    this.orbs.end(); this.orbCores.end(); this.tracers.end(); this.sparks.end(); this.stars.end(); this.smoke.end(); this.flatGlow.end();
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
    this.cel.update(dt);
    this.flashK = Math.max(0, this.flashK - dt * 18); this.flashLight.intensity = this.flashK * 14;
    this.boomK = Math.max(0, this.boomK - dt * 3); this.boomLight.intensity = this.boomK * 30;
  }

  clear() {
    this.list.length = 0; this.cel.clear();
    for (const c of this.chunks) { this.scene.remove(c.m); c.m.geometry.dispose(); }
    this.chunks.length = 0;
    for (const b of this.bolts) this.scene.remove(b.line);
    this.bolts.length = 0;
  }
}
