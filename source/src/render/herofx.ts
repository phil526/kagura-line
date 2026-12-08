// The hero's extras: the red scarf and coat tail (a little chain that trails behind), the aim ring under him,
// the faint laser from the carbine, Surge afterimages, the Pulse shockwave and low-health sparks.
import * as THREE from 'three';
import { glow } from './textures';
import { makeHero, poseBiped, type Rig } from './toon';
import { toonMat, inkMat } from './models';

const SEG = 6;
class Chain {
  pts: THREE.Vector3[] = []; prev: THREE.Vector3[] = [];
  meshes: THREE.Mesh[] = [];
  constructor(scene: THREE.Scene, private len: number, w: number, col: number, private stiff = 0.0) {
    for (let i = 0; i < SEG; i++) {
      this.pts.push(new THREE.Vector3()); this.prev.push(new THREE.Vector3());
      const k = 1 - i / SEG * 0.45;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * k, 0.03, len * 1.15), toonMat(col));
      const ink = new THREE.Mesh(new THREE.BoxGeometry(w * k + 0.025, 0.05, len * 1.15 + 0.02), inkMat()); ink.userData.ink = true; m.add(ink);
      scene.add(m); this.meshes.push(m);
    }
  }
  reset(p: THREE.Vector3) { for (let i = 0; i < SEG; i++) { this.pts[i].copy(p); this.prev[i].copy(p); this.pts[i].y -= i * this.len; this.prev[i].y -= i * this.len; } }
  step(anchor: THREE.Vector3, back: THREE.Vector3, wind: THREE.Vector3, dt: number, t: number) {
    this.pts[0].copy(anchor); this.prev[0].copy(anchor);
    const g = new THREE.Vector3(0, -9 * dt * dt, 0);
    for (let i = 1; i < SEG; i++) {
      const p = this.pts[i], q = this.prev[i];
      const v = p.clone().sub(q).multiplyScalar(0.9);
      q.copy(p);
      const flutter = Math.sin(t * 13 + i * 1.3) * 0.006 * i;
      p.add(v).add(g).addScaledVector(wind, dt * dt).addScaledVector(back, this.stiff * dt);
      p.y += flutter;
      if (p.y < 0.06) p.y = 0.06;
    }
    for (let k = 0; k < 3; k++) for (let i = 1; i < SEG; i++) {
      const a = this.pts[i - 1], b = this.pts[i];
      const d = b.clone().sub(a), l = d.length() || 1e-4;
      b.copy(a).addScaledVector(d, this.len / l);
    }
    for (let i = 0; i < SEG; i++) {
      const a = this.pts[i], b = this.pts[Math.min(SEG - 1, i + 1)];
      const m = this.meshes[i];
      m.position.copy(a).lerp(i < SEG - 1 ? b : a, 0.5);
      if (i < SEG - 1) m.lookAt(b);
      else m.quaternion.copy(this.meshes[i - 1].quaternion);
    }
  }
  set visible(v: boolean) { for (const m of this.meshes) m.visible = v; }
}

const SURGE_GHOST = new THREE.Color(0x60e0ff);
export class HeroFx {
  scarfA: Chain; scarfB: Chain;
  ring: THREE.Mesh; arrow: THREE.Mesh;
  laser: THREE.Line;
  ghosts: { rig: Rig; mat: THREE.MeshBasicMaterial }[] = [];
  history: { x: number; z: number; t: number; speed: number; aim: number; move: number; roll: number }[] = [];
  surgeT = 0;
  wave: THREE.Mesh; waveT = 0;
  private anchor = new THREE.Vector3(); private back = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private hero: Rig) {
    this.scarfA = new Chain(scene, 0.15, 0.11, 0x8c2228, 0.0);
    this.scarfB = new Chain(scene, 0.12, 0.09, 0x701a20, 0.0);
    // aim ring + arrow (flat on the floor)
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x60f0ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 40), ringMat); this.ring.rotation.x = -Math.PI / 2; scene.add(this.ring);
    const sh = new THREE.Shape(); sh.moveTo(-0.22, 0); sh.lineTo(0, 0.34); sh.lineTo(0.22, 0); sh.lineTo(0, 0.1); sh.closePath();
    const ag = new THREE.ShapeGeometry(sh); ag.rotateX(-Math.PI / 2); ag.rotateY(Math.PI); // arrow points along +z in its frame
    this.arrow = new THREE.Mesh(ag, ringMat.clone()); (this.arrow.material as THREE.MeshBasicMaterial).opacity = 0.8; scene.add(this.arrow);
    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]);
    this.laser = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x40f0ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.laser.frustumCulled = false; scene.add(this.laser);
    // Surge afterimages: four see-through copies that replay where he was a moment ago
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x60e0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const rig = makeHero(mat); rig.root.visible = false; scene.add(rig.root);
      this.ghosts.push({ rig, mat });
    }
    // Pulse shockwave: a glowing shell that swells out of his body
    this.wave = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshBasicMaterial({ color: 0x80f0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, map: glow() }));
    scene.add(this.wave);
  }

  reset() { this.hero.root.updateMatrixWorld(true); const n = this.hero.neck; if (n) { n.getWorldPosition(this.anchor); this.scarfA.reset(this.anchor); this.scarfB.reset(this.anchor); } this.history.length = 0; }
  surge() { this.surgeT = 2.6; }
  /** 0.10.0: a short trail of afterimages (blade lunge, grapple zip). */
  after(col: number, t = 0.35) { this.afterT = Math.max(this.afterT, t); this.afterCol.setHex(col); }
  afterT = 0; private afterCol = new THREE.Color();
  pulse() { this.waveT = 0.45; }

  update(dt: number, t: number, p: { x: number; z: number; vx: number; vz: number; aimYaw: number; shotYaw?: number; moveYaw: number; roll: number; dead: number; hp: number; maxHp: number }, speed: number, laserLen: number, visible: boolean) {
    const h = this.hero;
    h.root.updateMatrixWorld(true);
    // scarf: two tails from the back of the neck, blown back by running
    if (h.neck) {
      h.neck.getWorldPosition(this.anchor);
      const wind = new THREE.Vector3(-p.vx * 10, 4 + Math.sin(t * 3) * 2, -p.vz * 10);
      wind.x += Math.sin(t * 1.7) * 3; wind.z += Math.cos(t * 1.3) * 3;
      this.back.set(-Math.sin(h.root.rotation.y), 0, -Math.cos(h.root.rotation.y));
      this.scarfA.step(this.anchor, this.back, wind, dt, t);
      const a2 = this.anchor.clone().addScaledVector(new THREE.Vector3(Math.cos(h.root.rotation.y), 0, -Math.sin(h.root.rotation.y)), 0.08);
      this.scarfB.step(a2, this.back, wind.multiplyScalar(0.8), dt, t + 1);
    }

    this.scarfA.visible = this.scarfB.visible = visible && !h.model;   // the 3D courier wears his own scarf
    // aim ring + arrow
    const alive = p.dead === 0;
    this.ring.visible = this.arrow.visible = alive;
    this.ring.position.set(p.x, 0.05, p.z);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.3 + Math.sin(t * 4) * 0.08;
    this.arrow.position.set(p.x + Math.sin(p.aimYaw) * 0.95, 0.06, p.z + Math.cos(p.aimYaw) * 0.95);
    this.arrow.rotation.y = p.aimYaw;
    // laser from the muzzle
    const m = new THREE.Vector3(); h.muzzle.getWorldPosition(m);
    const pos = this.laser.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, m.x, m.y, m.z); const sy = p.shotYaw ?? p.aimYaw; pos.setXYZ(1, m.x + Math.sin(sy) * laserLen, m.y, m.z + Math.cos(sy) * laserLen); pos.needsUpdate = true;
    this.laser.visible = alive && p.roll <= 0 && visible;
    // afterimages
    this.history.unshift({ x: p.x, z: p.z, t, speed, aim: p.aimYaw, move: p.moveYaw, roll: p.roll });
    if (this.history.length > 40) this.history.pop();
    this.surgeT = Math.max(0, this.surgeT - dt); this.afterT = Math.max(0, this.afterT - dt);
    const aft = this.surgeT <= 0 && this.afterT > 0;
    this.ghosts.forEach((g, i) => {
      const k = this.surgeT > 0 ? Math.min(1, this.surgeT) : aft ? Math.min(1, this.afterT * 5) : 0;
      const hh = this.history[(i + 1) * (aft ? 2 : 4)];
      g.mat.color.set(aft ? this.afterCol : SURGE_GHOST);
      g.rig.root.visible = k > 0 && !!hh;
      if (!hh || k <= 0) return;
      g.mat.opacity = k * (0.32 - i * 0.06);
      poseBiped(g.rig, hh.t, hh.speed, hh.aim, hh.move, { roll: hh.roll > 0 ? hh.roll / 0.36 : 0 });
      g.rig.root.position.set(hh.x, 0, hh.z); g.rig.root.scale.copy(h.root.scale);
    });
    // visor flares during a Surge; the rim light glows harder
    for (const e of h.eyes ?? []) { const mm = e.material as THREE.MeshToonMaterial; mm.emissiveIntensity = this.surgeT > 0 ? 3 + Math.sin(t * 30) : 1; }
    // Pulse shockwave
    if (this.waveT > 0) {
      this.waveT -= dt; const k = 1 - Math.max(0, this.waveT) / 0.45;
      this.wave.visible = true; this.wave.position.set(p.x, 1.1, p.z); this.wave.scale.setScalar(0.6 + k * 6.2);
      (this.wave.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.55;
    } else this.wave.visible = false;
  }
}
