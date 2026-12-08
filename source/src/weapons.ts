// 0.9.0 (Philip: "Add them all. And also add a shop that you can buy them from with currency that you get in the game"):
// ten heavy weapons for one extra slot beside the carbine, bought in the ARMOURY with credits that machines drop.
// The carbine stays the main gun with endless rounds; the heavy weapon has its own ammo and a swap button
// (R / TAB, pad Y, the touch SWAP pad). Arsenal fires the heavy weapon and runs what it leaves in the world:
// lobbed charges, sticky mines, the grapple, the blade's dash and the credit chips.
import * as THREE from 'three';
import type { Foe, Game } from './game';
import { toon } from './render/toon';
import { audio } from './audio/audio';
import { C, CELL } from './world';
import { angDiff } from './render/toon';

export type WeaponId = 'scatter' | 'cutter' | 'blade' | 'emp' | 'arc' | 'line' | 'twin' | 'cable' | 'grapple' | 'mines';
export interface WeaponDef { name: string; desc: string; price: number; max: number; unit: string; col: number; hold?: boolean }
/** Shop order: cheapest first. */
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  twin: { name: 'TWIN SIDEARMS', desc: 'Two fast pistols. Keep firing straight through a roll.', price: 150, max: 160, unit: 'ROUNDS', col: 0xffd070 },
  scatter: { name: 'SCATTERGUN', desc: 'Pump shotgun. Huge knockback up close, knocks armour plates off.', price: 200, max: 18, unit: 'SHELLS', col: 0xffb060 },
  mines: { name: 'STICKY MINES', desc: 'Drop up to five. They blow when a machine walks over one.', price: 250, max: 8, unit: 'MINES', col: 0xffa030 },
  emp: { name: 'EMP GRENADES', desc: 'Thrown. Stuns every machine in the blast and exposes weak points.', price: 250, max: 6, unit: 'GRENADES', col: 0x7fd8ff },
  grapple: { name: 'GRAPPLE HOOK', desc: 'Pulls small machines to you, or zips you to big ones and walls.', price: 300, max: 14, unit: 'CASTS', col: 0xc8e0e8 },
  cable: { name: 'CABLE LAUNCHER', desc: 'Lobs a bouncing charge over cover. Good against turrets.', price: 350, max: 10, unit: 'CHARGES', col: 0xffc050 },
  line: { name: 'LINE RIFLE', desc: 'Slow marksman rifle. One shot goes through a whole row.', price: 400, max: 12, unit: 'ROUNDS', col: 0xfff2c8 },
  cutter: { name: 'PLASMA CUTTER', desc: 'Hold to burn a short cone. Melts shields and cuts through crates.', price: 450, max: 100, unit: 'FUEL', col: 0x8fe8ff, hold: true },
  arc: { name: 'ARC CASTER', desc: 'Hold for a lightning beam that jumps to two more machines.', price: 500, max: 100, unit: 'CHARGE', col: 0x60e8ff, hold: true },
  blade: { name: 'TETHER BLADE', desc: 'Sword on a cable. Slash on the move; a slash knocks rounds back.', price: 550, max: 40, unit: 'SWINGS', col: 0xbff4ff },
};
const LINE_CHARGE = 0.2;
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export const refillPrice = (id: WeaponId) => Math.round(WEAPONS[id].price * 0.25 / 5) * 5;

/** What the courier owns and carries between floors (main.ts keeps it in the save). */
export interface Loadout { credits: number; owned: string[]; heavy: WeaponId | ''; ammo: Record<string, number> }

/** Credits each machine is worth (champions ×3). */
export const CREDIT: Record<string, number> = { crawler: 2, gull: 3, picket: 4, turret: 6, hauler: 10, boss: 150 };

interface Lob { kind: 'emp' | 'cable'; x: number; z: number; y: number; vx: number; vz: number; vy: number; t: number; obj: THREE.Object3D; bounce: number; fuse: number }
interface Mine { x: number; z: number; arm: number; obj: THREE.Group; light: THREE.Mesh }
interface Hook { x: number; z: number; tx: number; tz: number; t: number; dur: number; foe: Foe | null; zip: boolean; line: THREE.Mesh; head: THREE.Mesh; back: boolean }
const CABLE_N = 20;
interface Chip { x: number; z: number; y: number; vx: number; vz: number; vy: number; t: number; v: number; obj: THREE.Mesh }

const CHIP_GEO = new THREE.CylinderGeometry(0.13, 0.13, 0.05, 6);
const CHIP_MAT = new THREE.MeshBasicMaterial({ color: 0xffc848 });
const _m = new THREE.Vector3();
const ZAP_INK = new THREE.MeshBasicMaterial({ color: 0x40c8ff, side: THREE.BackSide });

export class Arsenal {
  cd = 0; side = 1; charge = 0;
  dash = 0; dashX = 0; dashZ = 0;
  lobs: Lob[] = []; mines: Mine[] = []; hook: Hook | null = null; chips: Chip[] = [];
  private beamT = 0; private holdT = 0; private chipSnd = 0; private heatT = 0;
  /** Machines lit up with an electric outline (arc caster, EMP) and what their ink was before. */
  private zapped = new Map<Foe, { t: number; emp: boolean; mats: [THREE.Mesh, THREE.Material | THREE.Material[]][]; sparkT: number }>();
  private marker: THREE.Group; private arcLine: THREE.Line; aimD = 7.5;
  /** Set when credits arrive, so the HUD can pulse. */
  gained = 0;
  constructor(private g: Game) {
    // 0.10.0 (VFX 9): where a lobbed charge will land: a ring and cross on the floor, and a dotted arc to it
    this.marker = new THREE.Group();
    const mm = new THREE.MeshBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const r1 = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 36), mm); r1.rotation.x = -Math.PI / 2; this.marker.add(r1);
    for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.3), mm); t.rotation.set(-Math.PI / 2, 0, (i * Math.PI) / 2); t.position.set(Math.sin((i * Math.PI) / 2) * 0.5, 0, Math.cos((i * Math.PI) / 2) * 0.5); this.marker.add(t); }
    this.marker.position.y = 0.05; this.marker.visible = false; g.scene.add(this.marker);
    const pts = Array.from({ length: 24 }, () => new THREE.Vector3());
    this.arcLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0x7fe0ff, dashSize: 0.22, gapSize: 0.18, transparent: true, opacity: 0.6 }));
    this.arcLine.frustumCulled = false; this.arcLine.visible = false; g.scene.add(this.arcLine);
  }
  /** A thick lightning beam: a wide blue band and a white core along the same jagged path. */
  private thickBolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number) {
    const pts = this.g.fx.zig(ax, ay, az, bx, by, bz, Math.max(4, Math.round(Math.hypot(bx - ax, bz - az) / 0.7)), 0.5);
    this.g.fx.ribbon(pts, w, 0x3aa8ff, 0.09, [0, 0], 0.9); this.g.fx.ribbon(pts, w * 0.35, 0xffffff, 0.07);
    this.g.flashAt((ax + bx) / 2, (az + bz) / 2, 0x60c8ff, 8);
  }
  /** Light a machine up with an electric outline for a while (its ink turns blue and flickers). */
  private zap(f: Foe, t: number, emp: boolean) {
    const z = this.zapped.get(f);
    if (z) { z.t = Math.max(z.t, t); z.emp ||= emp; return; }
    const mats: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    f.rig.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.ink) { mats.push([m, m.material]); m.material = ZAP_INK; } });
    this.zapped.set(f, { t, emp, mats, sparkT: 0 });
  }
  private updateZapped(dt: number) {
    const g = this.g;
    ZAP_INK.color.setHex(Math.random() < 0.3 ? 0xffffff : 0x40c8ff);
    for (const [f, z] of this.zapped) {
      z.t -= dt; z.sparkT -= dt;
      if (z.t <= 0 || f.dead) { for (const [m, mat] of z.mats) m.material = mat; this.zapped.delete(f); continue; }
      if (z.emp && z.sparkT <= 0) {
        // electricity crawling over the body
        z.sparkT = 0.07 + Math.random() * 0.08;
        const h = f.type === 'hauler' ? 2.2 : f.type === 'boss' ? 3 : 1.4, a = Math.random() * 6.28, r = f.r * 0.9;
        const ax = f.x + Math.cos(a) * r, az = f.z + Math.sin(a) * r, b = a + (Math.random() - 0.5) * 2;
        g.fx.ribbon(g.fx.zig(ax, 0.3 + Math.random() * h, az, f.x + Math.cos(b) * r, 0.3 + Math.random() * h, f.z + Math.sin(b) * r, 4, 0.35), 0.07, 0x9fe8ff, 0.08);
        if (Math.random() < 0.3) g.fx.sparksAt(ax, 0.8, az, 1, 0x9fe8ff, 3);
      }
    }
  }
  private updateMarker() {
    const g = this.g, p = g.p, id = this.id;
    const on = this.active && (id === 'emp' || id === 'cable') && p.dead === 0;
    this.marker.visible = this.arcLine.visible = on;
    if (!on) return;
    const m = g.hero.muzzle.getWorldPosition(_m), yaw = p.shotYaw, dist = Math.max(3.8, Math.min(11, this.aimD));
    const tx = m.x + Math.sin(yaw) * dist, tz = m.z + Math.cos(yaw) * dist;
    this.marker.position.set(tx, 0.05, tz); this.marker.rotation.y = g.time * 1.5;
    const col = id === 'emp' ? 0x7fe0ff : 0xffc050;
    ((this.marker.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(col);
    (this.arcLine.material as THREE.LineDashedMaterial).color.setHex(col);
    const a = this.arcLine.geometry.getAttribute('position') as THREE.BufferAttribute, T = 0.55 + dist * 0.02, vy = (0.1 - m.y) / T + 0.5 * 20 * T;
    for (let i = 0; i < 24; i++) { const t = (i / 23) * T; a.setXYZ(i, m.x + (tx - m.x) * (i / 23), m.y + vy * t - 10 * t * t, m.z + (tz - m.z) * (i / 23)); }
    a.needsUpdate = true; this.arcLine.computeLineDistances();
  }

  get load(): Loadout { return this.g.load; }
  get id(): WeaponId | '' { return this.load.heavy; }
  get ammo(): number { return this.id ? this.load.ammo[this.id] ?? 0 : 0; }
  set ammo(v: number) { if (this.id) this.load.ammo[this.id] = Math.max(0, v); }
  /** The heavy weapon is in hand and has something to fire. */
  get active(): boolean { return this.g.p.useHeavy && !!this.id && this.ammo > 0; }

  clear() {
    for (const l of this.lobs) this.g.scene.remove(l.obj);
    for (const m of this.mines) this.g.scene.remove(m.obj);
    for (const c of this.chips) { this.g.scene.remove(c.obj); this.load.credits += c.v; }
    if (this.hook) { this.g.scene.remove(this.hook.line, this.hook.head); this.hook = null; }
    this.lobs = []; this.mines = []; this.chips = []; this.dash = 0;
    for (const [, z] of this.zapped) for (const [m, mat] of z.mats) m.material = mat; this.zapped.clear();
  }

  // ------------------------------------------------------------ credits
  /** Machines spill gold chips that fly to the courier. */
  spill(x: number, z: number, value: number) {
    const n = Math.max(1, Math.min(6, Math.ceil(value / 3)));
    let left = value;
    for (let i = 0; i < n; i++) {
      const v = i === n - 1 ? left : Math.floor(value / n); left -= v;
      const a = Math.random() * 6.28, s = 2 + Math.random() * 3;
      const obj = new THREE.Mesh(CHIP_GEO, CHIP_MAT); obj.position.set(x, 1, z); this.g.scene.add(obj);
      this.chips.push({ x, z, y: 1, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: 4 + Math.random() * 3, t: 0, v, obj });
    }
  }
  private updateChips(dt: number) {
    const p = this.g.p;
    this.chipSnd -= dt; this.gained = Math.max(0, this.gained - dt);
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i]; c.t += dt;
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
      if (c.t > 0.45 && (d < 4.5 || c.t > 1.3 || p.magnet > 0)) {
        const sp = Math.min(d, dt * (10 + c.t * 14));
        c.x += (dx / (d || 1)) * sp; c.z += (dz / (d || 1)) * sp; c.y += (1.2 - c.y) * Math.min(1, dt * 8);
      } else {
        c.vy -= 18 * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
        if (c.y < 0.12) { c.y = 0.12; c.vy *= -0.4; c.vx *= 0.6; c.vz *= 0.6; }
      }
      c.obj.position.set(c.x, c.y, c.z); c.obj.rotation.x += dt * 9; c.obj.rotation.z += dt * 5;
      if (d < 0.7 && c.t > 0.3) {
        this.load.credits += c.v; this.gained = 0.5;
        if (this.chipSnd <= 0) { audio.play('pickup', 0.35, 1.5 + Math.random() * 0.3); this.chipSnd = 0.06; }
        this.g.scene.remove(c.obj); this.chips.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------ firing
  /** Fire the heavy weapon this frame (main step calls it instead of the carbine while the heavy is in hand). */
  fire(dt: number, firing: boolean, aimDist: number) {
    const g = this.g, p = g.p, id = this.id as WeaponId, d = WEAPONS[id];
    this.cd -= dt; this.aimD = aimDist;
    if (!firing || (p.roll > 0 && id !== 'twin')) { this.holdT = 0; this.charge = 0; return; }
    const m = g.hero.muzzle.getWorldPosition(_m), yaw = p.shotYaw, dx = Math.sin(yaw), dz = Math.cos(yaw);
    if (d.hold) {
      // fuel weapons burn while held
      this.holdT += dt; this.ammo = this.ammo - dt * (id === 'cutter' ? 13 : 15);
      if (id === 'cutter') this.cutter(dt, m, yaw); else this.arcBeam(dt, m, yaw);
      p.recoil = Math.max(p.recoil, 0.35);
      if (this.ammo <= 0) this.empty();
      return;
    }
    if (this.cd > 0) return;
    switch (id) {
      case 'scatter': {
        this.cd = 0.62; p.recoil = 1.8; g.shake = Math.max(g.shake, 0.32);
        for (let i = 0; i < 8; i++) {
          const a = yaw + (Math.random() - 0.5) * 0.56, s = 30 + Math.random() * 8;
          g.myRounds.push({ x: m.x, z: m.z, y: m.y, vx: Math.sin(a) * s, vz: Math.cos(a) * s, r: 0.2, dmg: 9, life: 0.27, col: 0xffd890, pierce: 0, big: false });
          // 0.10.0 (VFX 7): each pellet leaves a short tracer streak
          const L = 2.6 + Math.random() * 2.2; g.fx.ribbon([new THREE.Vector3(m.x + Math.sin(a) * 0.5, m.y, m.z + Math.cos(a) * 0.5), new THREE.Vector3(m.x + Math.sin(a) * L, m.y, m.z + Math.cos(a) * L)], 0.07, 0xffe0a0, 0.07);
        }
        // (VFX 2) a wide painted cone and a smoke ring; (7) a big shell, dust kicked up off the deck, plates knocked loose up close
        g.fx.muzzle(m.x, m.y, m.z, 0xffc060, yaw); if (g.fx.lastShell) g.fx.lastShell.scale.setScalar(1.9);
        g.fx.gunFlash('cone', m.x, m.y, m.z, yaw);
        for (let i = 0; i < 4; i++) g.fx.puff(m.x + dx * (1 + i * 0.5) + (Math.random() - 0.5) * 0.8, 0.25, m.z + dz * (1 + i * 0.5) + (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.3);
        for (const f of g.foes) {
          if (f.dead || f.enter > 0 || f.plates >= 3 || !(f.type === 'hauler' || f.type === 'picket' || f.type === 'turret' || f.champion)) continue;
          const rx = f.x - m.x, rz = f.z - m.z, d = Math.hypot(rx, rz);
          if (d < 4.5 + f.r && Math.abs(angDiff(yaw, Math.atan2(rx, rz))) < 0.4 && Math.random() < 0.55) { f.plates++; g.plateOff(f, rx / d, rz / d); g.fx.sparksAt(f.x, 1.3, f.z, 10, 0xffe0a0, 8); }
        }
        audio.play('shotBig'); audio.play('boom', 0.18, 2.2); setTimeout(() => audio.play('clank', 0.5, 1.3), 260);
        break;
      }
      case 'twin': {
        this.cd = 0.075; this.side = -this.side; p.recoil = 0.7;
        const ox = Math.cos(yaw) * 0.12 * this.side, oz = -Math.sin(yaw) * 0.12 * this.side, a = yaw + (Math.random() - 0.5) * 0.06, s = 42;
        const cvx = p.roll > 0 ? 0 : p.vx, cvz = p.roll > 0 ? 0 : p.vz;
        g.myRounds.push({ x: m.x + ox, z: m.z + oz, y: m.y, vx: Math.sin(a) * s + cvx, vz: Math.cos(a) * s + cvz, r: 0.16, dmg: 7, life: 0.6, col: 0xffe080, pierce: 0, big: false });
        g.fx.muzzle(m.x + ox, m.y, m.z + oz, 0xffd060); g.fx.gunFlash('star', m.x + ox, m.y, m.z + oz, yaw); audio.play('shot', 0.6, 1.35 + Math.random() * 0.1);
        break;
      }
      case 'line': {
        // 0.10.0 (VFX 6): a glint builds at the barrel for a moment before the shot
        this.charge += dt;
        g.fx.chargeGlint(m.x, m.y, m.z, 0.25 + this.charge * 4, 0xfff2c8);
        if (this.charge < LINE_CHARGE) return;
        this.charge = 0;
        this.cd = 0.95; p.recoil = 1.8; g.shake = Math.max(g.shake, 0.25);
        let len = 0; while (len < 32 && !g.level.blocksShot(m.x + dx * len, m.z + dz * len)) len += 0.25;
        for (const f of g.foes) {
          if (f.dead || f.enter > 0) continue;
          const rx = f.x - m.x, rz = f.z - m.z, along = rx * dx + rz * dz;
          if (along < 0 || along > len + f.r) continue;
          if (Math.abs(rx * dz - rz * dx) < f.r + 0.35) { g.damage(f, 90, dx, dz); g.fx.hit(f.x, 1.2, f.z, 0xfff2c8); g.fx.ova.critical(f.x, f.z, f.type === 'hauler' || f.type === 'boss' ? 1 : 0.6); }
        }
        const ex = m.x + dx * len, ez = m.z + dz * len;
        // the beam hangs in the air, then two edges peel away from it either side
        const A = new THREE.Vector3(m.x, m.y, m.z), Bp = new THREE.Vector3(ex, m.y, ez), sx = -dz, sz = dx;
        g.fx.ribbon([A, Bp], 0.22, 0xffffff, 0.12); g.fx.ribbon([A, Bp], 0.55, 0xfff2c8, 0.45, [0, 0], 0.55);
        g.fx.ribbon([A, Bp], 0.1, 0xfff2c8, 0.5, [sx * 1.6, sz * 1.6], 0.7); g.fx.ribbon([A, Bp], 0.1, 0xffd890, 0.5, [-sx * 1.6, -sz * 1.6], 0.7);
        g.fx.streak(m.x, m.y, m.z, ex, m.y, ez, 0xfff2c8, 0.2); g.fx.muzzle(m.x, m.y, m.z, 0xfff0c0); g.fx.gunFlash('spike', m.x, m.y, m.z, yaw);
        g.fx.sparksAt(ex, 1.1, ez, 6, 0xfff2c8, 6); g.fx.hole(ex - dx * 0.1, 1.1, ez - dz * 0.1, -dx, -dz, 0.36);
        g.fx.waves.push({ x: m.x + dx, z: m.z + dz, t: 0, life: 0.3, size: 2, shim: false });
        audio.play('shotBig', 1, 0.75); audio.play('rail', 0.4, 1.6);
        break;
      }
      case 'blade': this.slash(m, yaw); break;
      case 'emp': case 'cable': this.throwLob(id, m, yaw, aimDist); break;
      case 'grapple': this.castHook(m, yaw); break;
      case 'mines': this.dropMine(); break;
    }
    this.ammo = this.ammo - 1;
    if (this.ammo <= 0) this.empty();
  }
  private empty() {
    const g = this.g; g.p.useHeavy = false; g.say(`${WEAPONS[this.id as WeaponId].unit} EMPTY`, '#ffa060'); audio.play('clank', 0.6, 0.6);
  }

  /** Plasma Cutter: a short cone that burns everything in it; ignores the android shields. */
  private cutter(dt: number, m: THREE.Vector3, yaw: number) {
    const g = this.g, R = 4.4, half = 0.42, dx = Math.sin(yaw), dz = Math.cos(yaw);
    g.fx.jet(m.x, m.y, m.z, yaw, R, half);
    // 0.10.0 (VFX 3): a white-hot core, the air shimmering in front, glowing cut marks on the deck that cool
    g.fx.ribbon([new THREE.Vector3(m.x + dx * 0.1, m.y, m.z + dz * 0.1), new THREE.Vector3(m.x + dx * 1.6, m.y, m.z + dz * 1.6), new THREE.Vector3(m.x + dx * 2.6, m.y + 0.05, m.z + dz * 2.6)], 0.3, 0x9fefff, 0.05, [0, 0], 0.8);
    this.heatT -= dt;
    if (this.heatT <= 0) {
      this.heatT = 0.09;
      g.fx.waves.push({ x: m.x + dx * 2.2, z: m.z + dz * 2.2, t: 0, life: 0.35, size: 1.6, shim: true });
      const a = yaw + (Math.random() - 0.5) * half * 1.6, d = 1.4 + Math.random() * (R - 1.6);
      let free = true; for (let s = 0.5; s < d; s += 0.5) if (g.level.blocksShot(m.x + Math.sin(a) * s, m.z + Math.cos(a) * s)) { free = false; break; }
      if (free) g.fx.scorch(m.x + Math.sin(a) * d, m.z + Math.cos(a) * d, 0.35 + Math.random() * 0.35);
    }
    if (Math.random() < dt * 30) g.fx.sparksAt(m.x + Math.sin(yaw) * R * 0.8, 1, m.z + Math.cos(yaw) * R * 0.8, 1, 0x9fe8ff, 3);
    this.beamT -= dt;
    if (this.beamT <= 0) { this.beamT = 0.12; audio.play('hiss', 0.45, 1.4 + Math.random() * 0.2); }
    for (const f of g.foes) {
      if (f.dead || f.enter > 0) continue;
      const rx = f.x - m.x, rz = f.z - m.z, d = Math.hypot(rx, rz);
      if (d > R + f.r || Math.abs(angDiff(yaw, Math.atan2(rx, rz))) > half + f.r / Math.max(1, d)) continue;
      g.damage(f, 78 * dt, 0, 0);
      if (f.guard) f.guard.visible = false;
      if (Math.random() < dt * 20) g.fx.sparksAt(f.x, 1.1, f.z, 2, 0xffa850, 4);
      if (Math.random() < dt * 14) { g.fx.drips(f.x, 1.2, f.z, 2); }
      if (Math.random() < dt * 4) g.fx.scorch(f.x + (Math.random() - 0.5) * f.r, f.z + (Math.random() - 0.5) * f.r, 0.5);
    }
    for (const pr of g.level.props) {
      if (pr.dead) continue;
      const rx = pr.x - m.x, rz = pr.z - m.z, d = Math.hypot(rx, rz);
      if (d < R + 0.6 && Math.abs(angDiff(yaw, Math.atan2(rx, rz))) < half + 0.3) { g.hitProp(pr, 60 * dt); if (Math.random() < dt * 12) g.fx.drips(pr.x, 0.9, pr.z, 2); if (Math.random() < dt * 3) g.fx.scorch(pr.x, pr.z, 0.7); }
    }
    g.flashAt(m.x + Math.sin(yaw) * 1.2, m.z + Math.cos(yaw) * 1.2, 0x7fd8ff, 6);
  }

  /** Arc Caster: a held lightning beam to the machine nearest the aim, jumping to two more. */
  private arcBeam(dt: number, m: THREE.Vector3, yaw: number) {
    const g = this.g, R = 9.5;
    let best: Foe | null = null, bs = 1e9;
    for (const f of g.foes) {
      if (f.dead || f.enter > 0) continue;
      const rx = f.x - m.x, rz = f.z - m.z, d = Math.hypot(rx, rz), off = Math.abs(angDiff(yaw, Math.atan2(rx, rz)));
      if (d > R || off > 0.55 || !g.level.sees(m.x, m.z, f.x, f.z)) continue;
      const score = d + off * 8; if (score < bs) { bs = score; best = f; }
    }
    this.beamT -= dt;
    const draw = this.beamT <= 0; if (draw) this.beamT = 0.07;
    if (!best) {
      if (draw) { let len = 0; while (len < 6 && !g.level.blocksShot(m.x + Math.sin(yaw) * len, m.z + Math.cos(yaw) * len)) len += 0.25; this.thickBolt(m.x, m.y, m.z, m.x + Math.sin(yaw) * len, m.y, m.z + Math.cos(yaw) * len, 0.18); audio.play('zap', 0.25, 1.4); }
      return;
    }
    const chain: Foe[] = [best];
    for (let k = 0; k < 2; k++) {
      const prev = chain[chain.length - 1];
      const nx = g.foes.filter(o => !o.dead && o.enter <= 0 && !chain.includes(o) && Math.hypot(o.x - prev.x, o.z - prev.z) < 4.8).sort((a, b) => Math.hypot(a.x - prev.x, a.z - prev.z) - Math.hypot(b.x - prev.x, b.z - prev.z))[0];
      if (nx) chain.push(nx); else break;
    }
    chain.forEach((f, i) => { g.damage(f, (i === 0 ? 62 : 36) * dt, 0, 0); if (f.type !== 'boss') f.stun = Math.max(f.stun, 0.25); this.zap(f, 0.35, false); });
    if (draw) {
      let a = { x: m.x, y: m.y, z: m.z };
      chain.forEach((f, i) => { this.thickBolt(a.x, a.y, a.z, f.x, 1.1, f.z, i === 0 ? 0.32 : 0.2); a = { x: f.x, y: 1.1, z: f.z }; if (Math.random() < 0.18) g.fx.scorch(f.x + (Math.random() - 0.5) * 0.6, f.z + (Math.random() - 0.5) * 0.6, 0.6, 0xe8ffff, 0x3a8cff); });
      if (Math.random() < 0.3) g.fx.bolt(m.x, m.y, m.z, chain[0].x, 1.1, chain[0].z, 0x60e8ff);
      audio.play('zap', 0.45, 0.9 + Math.random() * 0.3);
    }
  }

  /** Tether Blade: a wide slash in front; it knocks foe rounds back and, on the move, lunges. */
  private slash(m: THREE.Vector3, yaw: number) {
    const g = this.g, p = g.p, R = 3.1, half = 1.2;
    this.cd = 0.42;
    p.meleeT = 0.26; p.meleeYaw = yaw; p.meleeCd = 0.3;
    const moving = Math.hypot(p.vx, p.vz) > 3;
    if (moving) { this.dash = 0.16; this.dashX = Math.sin(yaw); this.dashZ = Math.cos(yaw); p.inv = Math.max(p.inv, 0.2); }
    g.fx.slash(p.x, p.z, yaw, R, half * 2, 0xbff4ff, true);
    g.hfx.after(0xbff4ff, moving ? 0.3 : 0.15);
    audio.play('whoosh', 0.9, 1.5); audio.play('servo', 0.25, 1.8);
    let hits = 0;
    for (const f of g.foes) {
      if (f.dead || f.enter > 0) continue;
      const rx = f.x - p.x, rz = f.z - p.z, d = Math.hypot(rx, rz);
      if (d > R + f.r || Math.abs(angDiff(yaw, Math.atan2(rx, rz))) > half) continue;
      g.damage(f, 60, rx / (d || 1), rz / (d || 1)); g.fx.hit(f.x, 1.1, f.z, 0xbff4ff); hits++;
      if (!g.ink) g.ink = { col: '#bff4ff', t: 0, life: 0.13, x: f.x, z: f.z };
    }
    // rounds in the arc go back the way they came
    for (let i = g.rounds.length - 1; i >= 0; i--) {
      const b = g.rounds[i], rx = b.x - p.x, rz = b.z - p.z, d = Math.hypot(rx, rz);
      if (d > R + 0.4 || Math.abs(angDiff(yaw, Math.atan2(rx, rz))) > half + 0.2) continue;
      g.rounds.splice(i, 1);
      const s = Math.hypot(b.vx, b.vz) * 1.4 + 8;
      g.myRounds.push({ x: b.x, z: b.z, y: 1.15, vx: Math.sin(yaw) * s, vz: Math.cos(yaw) * s, r: 0.2, dmg: 22, life: 0.8, col: 0xbff4ff, pierce: 1, big: true });
      g.fx.sparksAt(b.x, 1.1, b.z, 3, 0xbff4ff, 5);
      g.fx.ribbon([new THREE.Vector3(b.x, 1.15, b.z), new THREE.Vector3(b.x + Math.sin(yaw) * 3.2, 1.15, b.z + Math.cos(yaw) * 3.2)], 0.12, 0xffffff, 0.18);
      g.say('DEFLECT', '#bff4ff', p.x, p.z, 0.4);
    }
    if (hits) { audio.play('hitMetal', 0.9, 0.8); g.hitstop = Math.max(g.hitstop, 0.03); }
  }

  /** EMP grenades and cable charges: lobbed to where you aim (the cursor, or 7.5 m ahead). */
  private throwLob(kind: 'emp' | 'cable', m: THREE.Vector3, yaw: number, aimDist: number) {
    const g = this.g;
    this.cd = kind === 'emp' ? 0.7 : 0.8;
    const dist = Math.max(3.8, Math.min(11, aimDist)), T = 0.55 + dist * 0.02;
    const obj = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(kind === 'emp' ? 0.16 : 0.13, 10, 8), toon(kind === 'emp' ? 0x30363c : 0x4a3c24, 0x000000)); obj.add(core);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: kind === 'emp' ? 0x7fe0ff : 0xffb040 })); lamp.position.y = 0.12; obj.add(lamp);
    obj.position.set(m.x, m.y, m.z); g.scene.add(obj);
    this.lobs.push({ kind, x: m.x, z: m.z, y: m.y, vx: Math.sin(yaw) * dist / T, vz: Math.cos(yaw) * dist / T, vy: (0.1 - m.y) / T + 0.5 * 20 * T, t: 0, obj, bounce: kind === 'cable' ? 1 : 0, fuse: kind === 'emp' ? 0.25 : 0 });
    g.p.recoil = 0.8; audio.play('whoosh', 0.6, 2); audio.play('thud', 0.3, 2);
  }
  private updateLobs(dt: number) {
    const g = this.g;
    for (let i = this.lobs.length - 1; i >= 0; i--) {
      const l = this.lobs[i];
      if (l.y > 0.12) {
        l.t += dt; l.vy -= 20 * dt;
        const nx = l.x + l.vx * dt, nz = l.z + l.vz * dt;
        // only real walls stop a lob (it sails over crates and barriers)
        const c = g.level.at(Math.floor(nx / CELL), Math.floor(nz / CELL));
        if (c === C.WALL) { l.vx *= -0.3; l.vz *= -0.3; } else { l.x = nx; l.z = nz; }
        l.y += l.vy * dt;
        if (l.y <= 0.12) {
          l.y = 0.12; audio.at('thud', l.x, l.z, 0.5, 1.6);
          if (l.bounce > 0) { l.bounce--; l.vy = 5.5; l.vx *= 0.45; l.vz *= 0.45; l.y = 0.13; }
        }
        l.obj.position.set(l.x, l.y + 0.1, l.z); l.obj.rotation.x += dt * 12;
        continue;
      }
      l.fuse -= dt;
      ((l.obj.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(Math.floor(l.fuse * 30) % 2 ? 0xffffff : (l.kind === 'emp' ? 0x7fe0ff : 0xffb040));
      if (l.fuse > 0) continue;
      g.scene.remove(l.obj); this.lobs.splice(i, 1);
      if (l.kind === 'emp') this.empBlast(l.x, l.z);
      else { g.fx.ova.critical(l.x, l.z, 0.6); g.fx.explode(l.x, l.z, 1.05); g.fx.scorch(l.x, l.z, 2.6, 0xfff0c0, 0xff7a20); g.amb2.mark(0, l.x, l.z, 2.8); audio.at('boom', l.x, l.z); g.shake = Math.max(g.shake, 0.45); this.blastFoes(l.x, l.z, 3.3, 70); }
    }
  }
  private empBlast(x: number, z: number) {
    const g = this.g, R = 4.8;
    g.fx.ring(x, z, R, 0x7fe0ff, 0.45); g.fx.ring(x, z, R * 0.6, 0xffffff, 0.3); g.fx.ripple(x, z, R, 0x7fe0ff);
    // 0.10.0 (VFX 8): a dome of hexagons, the room's lamps stutter, electricity crawls over every machine caught
    g.fx.dome(x, z, R, 0x7fe0ff); g.fx.scorch(x, z, 2.4, 0xe8ffff, 0x3a8cff);
    g.flickerT = 0.7; g.flickX = x; g.flickZ = z;
    g.fx.waves.push({ x, z, t: 0, life: 0.5, size: R + 1, shim: false });
    g.flashAt(x, z, 0x7fe0ff, 30);
    audio.at('zap', x, z, 1, 0.6); audio.play('pulse', 0.6, 1.3);
    for (const f of g.foes) {
      if (f.dead || f.enter > 0 || Math.hypot(f.x - x, f.z - z) > R + f.r) continue;
      g.fx.bolt(x, 0.8, z, f.x, 1.1, f.z, 0x7fe0ff);
      if (f.type !== 'boss') f.stun = Math.max(f.stun, 3.2); else f.open = Math.max(f.open, 0.6);
      this.zap(f, f.type === 'boss' ? 0.8 : 3.2, true);
      if (f.guard) f.guard.visible = false;
      g.damage(f, 25, 0, 0);
    }
    g.rounds = g.rounds.filter(b => Math.hypot(b.x - x, b.z - z) > R);
  }
  /** A blast that hurts machines and props but not the courier (his own charges and mines). */
  private blastFoes(x: number, z: number, r: number, dmg: number) {
    const g = this.g;
    for (const o of g.foes) if (!o.dead && Math.hypot(o.x - x, o.z - z) < r + o.r) { const d = Math.hypot(o.x - x, o.z - z) || 1; g.damage(o, dmg, 0, 0); if (o.type !== 'boss' && o.type !== 'turret') { o.vx += ((o.x - x) / d) * 6; o.vz += ((o.z - z) / d) * 6; } }
    for (const pr of g.level.props) if (!pr.dead && Math.hypot(pr.x - x, pr.z - z) < r + 0.8) g.hitProp(pr, dmg);
  }

  /** Sticky mines: dropped at his feet; armed after a beat, a machine stepping close sets one off. */
  private dropMine() {
    const g = this.g, p = g.p;
    this.cd = 0.35;
    if (this.mines.length >= 5) { const old = this.mines.shift()!; this.detonate(old); }
    const obj = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.12, 10), toon(0x2c3036, 0x000000)); body.position.y = 0.07; obj.add(body);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa030 })); light.position.y = 0.15; obj.add(light);
    const x = p.x - Math.sin(p.aimYaw) * 0.6, z = p.z - Math.cos(p.aimYaw) * 0.6;
    // 0.10.0 (VFX 9): the trigger ring pulses on the floor and a thin laser tripwire runs across it
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.52, 40), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; obj.add(ring);
    const wire = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.035), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    wire.rotation.set(-Math.PI / 2, 0, 0); wire.position.y = 0.16; const wg = new THREE.Group(); wg.rotation.y = p.aimYaw; wg.add(wire); obj.add(wg);
    obj.position.set(x, 0, z); g.scene.add(obj);
    this.mines.push({ x, z, arm: 0.6, obj, light });
    audio.play('clank', 0.5, 1.6); audio.play('tick', 0.6, 0.8);
  }
  private updateMines(dt: number) {
    const g = this.g;
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const mn = this.mines[i]; mn.arm -= dt;
      (mn.light.material as THREE.MeshBasicMaterial).color.setHex(mn.arm > 0 ? 0x553010 : Math.floor(g.time * 4) % 2 ? 0xffa030 : 0x803808);
      { const ring = mn.obj.children[2] as THREE.Mesh, wire = (mn.obj.children[3] as THREE.Group).children[0] as THREE.Mesh, on = mn.arm <= 0 ? 1 : 0;
        const ph = (g.time * 1.6) % 1; ring.scale.setScalar(0.85 + ph * 0.15); (ring.material as THREE.MeshBasicMaterial).opacity = on * (0.25 + 0.45 * (1 - ph));
        (wire.material as THREE.MeshBasicMaterial).opacity = on * (0.5 + 0.3 * Math.sin(g.time * 30 + mn.x)); }
      if (mn.arm > 0) continue;
      if (g.foes.some(f => !f.dead && f.enter <= 0 && f.type !== 'gull' && Math.hypot(f.x - mn.x, f.z - mn.z) < 1.5 + f.r)) { this.mines.splice(i, 1); this.detonate(mn); }
    }
  }
  private detonate(mn: Mine) {
    const g = this.g;
    g.scene.remove(mn.obj);
    g.fx.ova.critical(mn.x, mn.z, 0.55); g.fx.explode(mn.x, mn.z, 0.95); g.fx.scorch(mn.x, mn.z, 2.4, 0xfff0c0, 0xff7a20); g.amb2.mark(0, mn.x, mn.z, 2.6); audio.at('boom', mn.x, mn.z); g.shake = Math.max(g.shake, 0.4);
    this.blastFoes(mn.x, mn.z, 3, 90);
  }

  /** Grapple: a hook on a cable. Small machines get dragged in; big ones and walls drag him across. */
  private castHook(m: THREE.Vector3, yaw: number) {
    const g = this.g, dx = Math.sin(yaw), dz = Math.cos(yaw);
    this.cd = 0.5;
    if (this.hook) return;
    let len = 0, hit: Foe | null = null;
    while (len < 11 && !g.level.blocksShot(m.x + dx * len, m.z + dz * len)) {
      for (const f of g.foes) if (!f.dead && f.enter <= 0 && Math.hypot(f.x - (m.x + dx * len), f.z - (m.z + dz * len)) < f.r + 0.3) { hit = f; break; }
      if (hit) break;
      len += 0.25;
    }
    const big = !!hit && (hit.type === 'hauler' || hit.type === 'turret' || hit.type === 'boss' || hit.champion);
    const wall = !hit && len < 11;
    const tx = hit ? hit.x : m.x + dx * len, tz = hit ? hit.z : m.z + dz * len;
    // 0.10.0 (VFX 10): a cable with real width that whips on the way out and sags slack on the way back
    const line = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xc8d4dc, side: THREE.DoubleSide }));
    { const pos = new Float32Array(CABLE_N * 2 * 3), idx: number[] = []; for (let i = 0; i < CABLE_N - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      line.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); line.geometry.setIndex(idx); }
    line.frustumCulled = false;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 6), toon(0xc8d0d8, 0x202830)); head.rotation.set(Math.PI / 2, 0, 0);
    g.scene.add(line, head);
    this.hook = { x: m.x, z: m.z, tx, tz, t: 0, dur: Math.max(0.08, len / 40), foe: hit, zip: big || wall, line, head, back: false };
    audio.play('whoosh', 0.7, 2.4); audio.play('clack', 0.8, 0.7);
  }
  private updateHook(dt: number) {
    const g = this.g, h = this.hook, p = g.p;
    if (!h) return;
    h.t += dt;
    const m = g.hero.muzzle.getWorldPosition(_m);
    let hx: number, hz: number;
    if (!h.back) {
      const k = Math.min(1, h.t / h.dur); hx = m.x + (h.tx - m.x) * k; hz = m.z + (h.tz - m.z) * k;
      if (k >= 1) {
        h.back = true; h.t = 0;
        audio.at('hitMetal', h.tx, h.tz, 0.8, 1.2); g.fx.sparksAt(h.tx, 1.1, h.tz, 10, 0xffe0a0, 6); g.fx.ring(h.tx, h.tz, 0.9, 0xd8e8f0, 0.2); g.fx.chargeGlint(h.tx, 1.1, h.tz, 1.3, 0xffffff);
        if (h.foe && !h.zip) { g.damage(h.foe, 15, 0, 0); if (h.foe.type !== 'boss') h.foe.stun = Math.max(h.foe.stun, 1.6); g.say('GOT ONE', '#d8e8f0', h.foe.x, h.foe.z, 0.6); }
        else if (h.zip && h.foe) g.damage(h.foe, 15, 0, 0);
        if (h.zip) { p.inv = Math.max(p.inv, 0.4); audio.play('roll', 1, 1.4); g.hfx.after(0xd8e8f0, 0.55); }
      }
    } else if (h.zip) {
      // he is pulled along the cable to just short of the hook
      const dx = h.tx - p.x, dz = h.tz - p.z, d = Math.hypot(dx, dz), stop = h.foe ? h.foe.r + 0.9 : 0.9;
      if (d > stop && h.t < 0.6) { const s = Math.min(d - stop, dt * 22); [p.x, p.z] = g.moveCircle(p.x, p.z, (dx / d) * s, (dz / d) * s, 0.42); p.inv = Math.max(p.inv, 0.1); if (Math.random() < 0.6) g.fx.trail(p.x, 1, p.z, 'spark'); }
      else { this.dropHook(); return; }
      hx = h.foe ? h.foe.x : h.tx; hz = h.foe ? h.foe.z : h.tz;
    } else {
      // the machine is dragged in
      const f = h.foe;
      if (!f || f.dead) { this.dropHook(); return; }
      const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz);
      if (d > 1.4 && h.t < 0.6) { const s = Math.min(d - 1.4, dt * 20); f.x += (dx / d) * s; f.z += (dz / d) * s; f.vx = f.vz = 0; }
      else { this.dropHook(); return; }
      hx = f.x; hz = f.z;
    }
    { // the cable: a travelling whip going out, a slack wave settling coming back
      const a = h.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const dx = hx - m.x, dz = hz - m.z, L = Math.hypot(dx, dz) || 1, sx = -dz / L, sz = dx / L, w = 0.028;
      const amp = !h.back ? 0.32 * (1 - Math.min(1, h.t / h.dur)) + 0.05 : 0.28 * Math.exp(-h.t * 7);
      for (let i = 0; i < CABLE_N; i++) {
        const s = i / (CABLE_N - 1), env = Math.sin(s * Math.PI), off = amp * env * Math.sin(s * 9 - h.t * 46);
        const x = m.x + dx * s + sx * off, y = m.y + (1.1 - m.y) * s - env * amp * 0.6, z = m.z + dz * s + sz * off;
        a.setXYZ(i * 2, x + sx * w, y, z + sz * w); a.setXYZ(i * 2 + 1, x - sx * w, y, z - sz * w);
      }
      a.needsUpdate = true;
    }
    h.head.position.set(hx, 1.1, hz); h.head.rotation.set(Math.PI / 2, 0, -Math.atan2(hx - m.x, hz - m.z)); h.head.rotation.order = 'YXZ'; h.head.rotation.y = Math.atan2(hx - m.x, hz - m.z);
  }
  private dropHook() { if (!this.hook) return; this.g.scene.remove(this.hook.line, this.hook.head); this.hook.line.geometry.dispose(); this.hook = null; }

  update(dt: number) {
    this.dash = Math.max(0, this.dash - dt);
    this.updateChips(dt);
    this.updateLobs(dt);
    this.updateMines(dt);
    this.updateHook(dt);
    this.updateZapped(dt);
    this.updateMarker();
  }
}
