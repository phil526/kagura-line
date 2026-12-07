// The run: the player, foes, rounds, pick-ups and the room-by-room climb of one floor.
import * as THREE from 'three';
import { type PlayerInput } from './input';
import { C, CELL, Level, type Prop, type Room } from './world';
import { zoneOf, type Zone } from './zones';
import { LevelView } from './render/level';
import { Fx } from './render/fx';
import { angDiff, makeBoss, makeCrawler, makeGull, makeHauler, makeHero, makePicket, makeTurret, poseBiped, toon, type FoeRig, type Rig } from './render/toon';
import { blob } from './render/textures';
import { audio } from './audio/audio';

export type FoeType = 'gull' | 'crawler' | 'picket' | 'hauler' | 'turret' | 'boss';
interface FoeDef { hp: number; r: number; speed: number; score: number; surge: number }
const DEFS: Record<FoeType, FoeDef> = {
  crawler: { hp: 24, r: 0.55, speed: 7.2, score: 100, surge: 6 },
  gull: { hp: 32, r: 0.6, speed: 3.6, score: 150, surge: 8 },
  picket: { hp: 50, r: 0.5, speed: 3.2, score: 200, surge: 9 },
  hauler: { hp: 240, r: 1.2, speed: 2.1, score: 600, surge: 18 },
  turret: { hp: 110, r: 0.8, speed: 0, score: 300, surge: 12 },
  boss: { hp: 3200, r: 2.2, speed: 1.6, score: 10000, surge: 0 },
};
const ROUND_COL = { pink: 0xff4fa0, amber: 0xffa030, violet: 0xa060ff, cyan: 0x40e8ff, red: 0xff3030 };

export interface Foe {
  type: FoeType; x: number; z: number; vx: number; vz: number; yaw: number;
  hp: number; maxHp: number; r: number; rig: FoeRig; room: Room | null;
  t: number; cd: number; state: string; st: number; stun: number; flash: number;
  dead: boolean; deathT: number; champion: boolean; burst: number; aim: number; phase: number; shadow: THREE.Mesh;
}
interface Round { x: number; z: number; vx: number; vz: number; r: number; dmg: number; life: number; col: number; pierce: number; big: boolean; hit?: Set<Foe>; accel?: number; turn?: number }
interface Pickup { x: number; z: number; kind: 'hp' | 'rapid' | 'spread' | 'pierce'; t: number; obj: THREE.Object3D }
interface Spawn { x: number; z: number; type: FoeType; t: number; champion: boolean }

export interface GameEvents {
  radio(lines: string[], who?: 'op' | 'hero'): void;
  banner(text: string, sub?: string): void;
  floorDone(): void;
  dead(): void;
  won(): void;
}

export class Game {
  scene = new THREE.Scene();
  level!: Level; view!: LevelView; zone!: Zone;
  fx: Fx;
  hero: Rig; heroShadow: THREE.Mesh;
  p = { x: 0, z: 0, vx: 0, vz: 0, hp: 100, maxHp: 100, aimYaw: 0, moveYaw: 0, roll: 0, rollCd: 0, rx: 0, rz: 0, inv: 0, fireCd: 0, pulseCd: 0, surge: 0, dead: 0, recoil: 0, power: '' as '' | 'rapid' | 'spread' | 'pierce', powerT: 0, hurtT: 0 };
  foes: Foe[] = [];
  rounds: Round[] = []; myRounds: Round[] = [];
  pickups: Pickup[] = [];
  spawns: Spawn[] = [];
  waves: FoeType[][] = []; waveRoom: Room | null = null; waveNo = 0; waveTotal = 0;
  floor = 0; score = 0; chain = 0; chainT = 0; best = 0;
  time = 0; slow = 0; shake = 0;
  lights: THREE.PointLight[] = [];
  amb: THREE.AmbientLight; key: THREE.DirectionalLight;
  flowField: Int16Array | null = null; flowT = 0;
  liftT = 0; leaving = false;
  status = '';
  boss: Foe | null = null;

  constructor(public ev: GameEvents, public quality: 'high' | 'low') {
    this.fx = new Fx(this.scene);
    this.amb = new THREE.AmbientLight(0xffffff, 1); this.scene.add(this.amb);
    this.key = new THREE.DirectionalLight(0xffffff, 0.6); this.key.position.set(-6, 20, 8); this.scene.add(this.key);
    const nLights = quality === 'high' ? 6 : 3;
    for (let i = 0; i < nLights; i++) { const l = new THREE.PointLight(0xffffff, 0, 15, 1.6); this.scene.add(l); this.lights.push(l); }
    this.hero = makeHero(); this.scene.add(this.hero.root);
    this.heroShadow = this.shadow(1.3);
  }

  private shadow(s: number) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.04; this.scene.add(m); return m;
  }

  // ------------------------------------------------------------------ floors
  startFloor(n: number, keepHp = false) {
    if (this.view) { this.scene.remove(this.view.group); this.view.dispose(); }
    for (const f of this.foes) { this.scene.remove(f.rig.root); this.scene.remove(f.shadow); }
    for (const pk of this.pickups) this.scene.remove(pk.obj);
    this.foes = []; this.rounds = []; this.myRounds = []; this.pickups = []; this.spawns = []; this.waves = []; this.waveRoom = null; this.boss = null;
    this.fx.clear();
    this.floor = n;
    const z = zoneOf(n);
    this.zone = z.zone;
    this.level = new Level(z.zone, 1000 + n * 7919 + Math.floor(Math.random() * 100000), z.boss, n);
    this.view = new LevelView(this.level);
    this.scene.add(this.view.group);
    this.scene.fog = new THREE.FogExp2(new THREE.Color(...z.zone.fog), z.zone.fogDensity);
    this.scene.background = new THREE.Color(...z.zone.fog).multiplyScalar(0.4);
    this.amb.color.setRGB(...z.zone.ambient); this.amb.intensity = 0.85;
    this.key.color.setRGB(...z.zone.keyLight); this.key.intensity = 0.9;
    Object.assign(this.p, { x: this.level.start.x, z: this.level.start.z, vx: 0, vz: 0, roll: 0, rollCd: 0, inv: 1.5, dead: 0, aimYaw: Math.PI, moveYaw: Math.PI });
    if (!keepHp) this.p.hp = this.p.maxHp; else this.p.hp = Math.min(this.p.maxHp, this.p.hp + 40);
    this.leaving = false; this.liftT = 0;
    this.flowField = null;
    // turrets placed in the bigger fight rooms (later floors)
    const lines = z.local === 0 && !z.boss ? z.zone.radio : z.boss ? ['That is the Warden Core. It is what turned them.', 'Break its rings, then hit the core. Roll through the patterns.'] : [`${z.zone.name}, deck ${z.local + 1}. Clear each room; the doors open when it is quiet.`];
    this.ev.banner(`FLOOR ${n + 1}`, z.boss ? 'THE CROWN — WARDEN CORE' : z.zone.name);
    setTimeout(() => this.ev.radio(lines), 1200);
  }

  // ------------------------------------------------------------------ main step
  update(dt: number, inp: PlayerInput) {
    if (this.slow > 0) { this.slow -= dt; dt *= 0.35; }
    this.time += dt;
    this.updatePlayer(dt, inp);
    this.updateRooms(dt);
    this.updateSpawns(dt);
    this.aimLines = [];
    this.updateFoes(dt);
    this.drawLasers();
    this.updateRounds(dt);
    this.updatePickups(dt);
    this.updateLights();
    this.view.update(dt, this.time);
    if (this.chainT > 0) { this.chainT -= dt; if (this.chainT <= 0) this.chain = 0; }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    // draw
    const spawnFx = this.spawns.map(s => ({ x: s.x, z: s.z, k: 1 - s.t / 0.9, col: s.champion ? 0xffd040 : 0xff3a6a }));
    this.fx.draw(dt, this.cam, this.rounds, this.myRounds, spawnFx);
  }
  cam!: THREE.Camera;

  // ------------------------------------------------------------------ player
  private moveCircle(x: number, z: number, dx: number, dz: number, r: number): [number, number] {
    const lv = this.level;
    const test = (px: number, pz: number) => {
      for (let a = 0; a < 8; a++) { const ang = (a / 8) * Math.PI * 2; if (lv.solid(px + Math.cos(ang) * r, pz + Math.sin(ang) * r)) return true; }
      return lv.solid(px, pz);
    };
    let nx = x + dx, nz = z;
    if (test(nx, nz)) nx = x;
    nz = z + dz;
    if (test(nx, nz)) nz = z;
    return [nx, nz];
  }

  private updatePlayer(dt: number, inp: PlayerInput) {
    const p = this.p;
    if (p.dead > 0) { p.dead += dt; poseBiped(this.hero, this.time, 0, p.aimYaw, p.moveYaw, { dead: p.dead }); this.placeHero(); if (p.dead > 2) { this.ev.dead(); p.dead = -1; } return; }
    if (p.dead < 0) return;
    p.inv = Math.max(0, p.inv - dt); p.rollCd = Math.max(0, p.rollCd - dt); p.fireCd -= dt; p.pulseCd = Math.max(0, p.pulseCd - dt); p.recoil = Math.max(0, p.recoil - dt * 8); p.hurtT = Math.max(0, p.hurtT - dt);
    if (p.powerT > 0) { p.powerT -= dt; if (p.powerT <= 0) p.power = ''; }
    const ml = Math.hypot(inp.mx, inp.mz);
    if (Math.hypot(inp.ax, inp.az) > 0.2) p.aimYaw = Math.atan2(inp.ax, inp.az);
    if (ml > 0.15) p.moveYaw = Math.atan2(inp.mx, inp.mz);
    // roll
    if (inp.roll && p.roll <= 0 && p.rollCd <= 0) {
      const dx = ml > 0.15 ? inp.mx / ml : Math.sin(p.aimYaw), dz = ml > 0.15 ? inp.mz / ml : Math.cos(p.aimYaw);
      p.roll = 0.36; p.rx = dx; p.rz = dz; p.rollCd = 0.62; p.moveYaw = Math.atan2(dx, dz);
      audio.play('roll');
    }
    let vx: number, vz: number;
    if (p.roll > 0) { p.roll -= dt; vx = p.rx * 13; vz = p.rz * 13; }
    else { const sp = 6.4; p.vx += (inp.mx * sp - p.vx) * Math.min(1, dt * 14); p.vz += (inp.mz * sp - p.vz) * Math.min(1, dt * 14); vx = p.vx; vz = p.vz; }
    [p.x, p.z] = this.moveCircle(p.x, p.z, vx * dt, vz * dt, 0.42);
    // fire
    if (inp.fire && p.roll <= 0 && p.fireCd <= 0) this.fire();
    if (inp.pulse && p.pulseCd <= 0) this.pulse();
    if (inp.surge && p.surge >= 100) this.surge();
    const speed = p.roll > 0 ? 0 : Math.hypot(vx, vz);
    poseBiped(this.hero, this.time, speed, p.aimYaw, p.moveYaw, { roll: p.roll > 0 ? p.roll / 0.36 : 0, recoil: p.recoil });
    this.placeHero();
    // blink while invulnerable after a hit
    this.hero.root.visible = !(p.hurtT > 0 && Math.floor(this.time * 20) % 2 === 0);
  }
  private placeHero() { this.hero.root.position.set(this.p.x, 0, this.p.z); this.heroShadow.position.set(this.p.x, 0.04, this.p.z); }

  private fire() {
    const p = this.p;
    const rate = p.power === 'rapid' ? 0.065 : 0.115;
    p.fireCd = rate; p.recoil = 1;
    const m = new THREE.Vector3(); this.hero.muzzle.getWorldPosition(m);
    const angs = p.power === 'spread' ? [-0.18, 0, 0.18] : [(Math.random() - 0.5) * 0.04];
    for (const a of angs) {
      const yaw = p.aimYaw + a, s = 36;
      this.myRounds.push({ x: m.x, z: m.z, vx: Math.sin(yaw) * s, vz: Math.cos(yaw) * s, r: 0.18, dmg: p.power === 'pierce' ? 14 : 10, life: 0.7, col: p.power === 'pierce' ? 0x80f0ff : 0xffe070, pierce: p.power === 'pierce' ? 4 : 0, big: p.power === 'pierce' });
    }
    this.fx.muzzle(m.x, m.y, m.z);
    audio.play(p.power === 'pierce' ? 'shotBig' : 'shot');
  }

  private pulse() {
    const p = this.p;
    p.pulseCd = 7;
    audio.play('pulse');
    this.fx.ring(p.x, p.z, 6.5, 0x80f0ff, 0.45);
    this.fx.ring(p.x, p.z, 3.5, 0xffffff, 0.3);
    this.rounds = this.rounds.filter(b => { const k = Math.hypot(b.x - p.x, b.z - p.z) > 6.5; if (!k) this.fx.sparksAt(b.x, 1, b.z, 1, 0x80f0ff, 2); return k; });
    for (const f of this.foes) {
      if (f.dead) continue;
      const d = Math.hypot(f.x - p.x, f.z - p.z);
      if (d < 6.5 + f.r) {
        this.damage(f, 20, (f.x - p.x) / (d || 1), (f.z - p.z) / (d || 1));
        if (f.type !== 'boss') f.stun = 1.6;
        this.fx.bolt(p.x, 1.2, p.z, f.x, 1, f.z);
      }
    }
    this.shake = Math.max(this.shake, 0.35);
  }

  private surge() {
    const p = this.p;
    p.surge = 0; this.slow = 0.6; this.shake = 1;
    audio.play('surge');
    this.fx.ring(p.x, p.z, 16, 0xffb040, 0.8); this.fx.ring(p.x, p.z, 9, 0xffffff, 0.5);
    for (const b of this.rounds) this.fx.sparksAt(b.x, 1, b.z, 1, 0xffd070, 2);
    this.rounds = [];
    let prev = { x: p.x, z: p.z };
    const targets = this.foes.filter(f => !f.dead && Math.hypot(f.x - p.x, f.z - p.z) < 18).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (const f of targets) {
      this.fx.bolt(prev.x, 1.2, prev.z, f.x, 1.1, f.z, 0xffd060);
      this.damage(f, f.type === 'boss' ? 400 : 160, 0, 0);
      prev = f;
    }
    this.ev.banner('SURGE', '');
  }

  hurt(dmg: number, fromX: number, fromZ: number) {
    const p = this.p;
    if (p.inv > 0 || p.roll > 0 || p.dead) return;
    p.hp -= dmg; p.inv = 0.7; p.hurtT = 0.7;
    const d = Math.hypot(p.x - fromX, p.z - fromZ) || 1;
    [p.x, p.z] = this.moveCircle(p.x, p.z, ((p.x - fromX) / d) * 0.6, ((p.z - fromZ) / d) * 0.6, 0.42);
    this.shake = Math.max(this.shake, 0.5);
    audio.play('hurt');
    this.fx.sparksAt(p.x, 1.2, p.z, 8, 0xff4040, 5);
    this.onHurt?.(dmg);
    if (p.hp <= 0) { p.hp = 0; p.dead = 0.001; audio.play('boom'); this.fx.explode(p.x, p.z, 0.6); this.ev.radio(['Courier? Courier, respond! ... Signal lost.']); }
  }
  onHurt?: (d: number) => void;

  // ------------------------------------------------------------------ rooms and waves
  private updateRooms(dt: number) {
    const lv = this.level, p = this.p;
    const r = lv.roomAt(p.x, p.z, 1.2);
    if (r && !r.entered) {
      r.entered = true;
      if (r.kind === 'fight' || r.kind === 'lift' || r.kind === 'boss') this.lockdown(r);
    }
    // waves
    if (this.waveRoom) {
      const alive = this.foes.filter(f => !f.dead && f.room === this.waveRoom).length + this.spawns.length;
      if (alive <= (this.waveNo < this.waveTotal ? 1 : 0)) {
        if (this.waveNo < this.waveTotal) this.spawnWave(this.waveRoom);
        else if (alive === 0) this.clearRoom(this.waveRoom);
      }
      this.status = this.waveRoom ? `LOCKDOWN · WAVE ${this.waveNo}/${this.waveTotal} · ${alive} HOSTILE${alive === 1 ? '' : 'S'}` : '';
    }
    // lift
    if (lv.lift.active && !this.leaving && Math.hypot(p.x - lv.lift.x, p.z - lv.lift.z) < 1.6 && p.dead === 0) {
      this.leaving = true; audio.play('lift');
      this.ev.floorDone();
    }
  }

  private lockdown(r: Room) {
    const lv = this.level;
    if (r.doorIn >= 0) { lv.doors[r.doorIn].open = false; }
    audio.play('door'); audio.play('alarm');
    this.waveRoom = r; this.waveNo = 0;
    const z = zoneOf(this.floor);
    const depth = this.floor; // 0..6
    if (r.kind === 'boss') { this.waves = [['boss']]; }
    else {
      const nW = r.kind === 'lift' ? 2 + (depth > 2 ? 1 : 0) : 1 + (r.w * r.h > 90 ? 1 : 0) + (depth > 3 ? 1 : 0);
      const pool = z.zone.foes;
      this.waves = [];
      for (let w = 0; w < nW; w++) {
        const budget = 4 + depth * 1.2 + w * 1.5 + (r.w * r.h) / 40;
        const list: FoeType[] = [];
        let b = budget;
        while (b > 0) {
          let t = pool[Math.floor(lv.rand() * pool.length)] as FoeType;
          if (t === 'hauler' && (depth < 1 || list.includes('hauler'))) t = 'gull';
          if (t === 'turret' && list.filter(q => q === 'turret').length >= 1) t = 'picket';
          const cost = t === 'crawler' ? 0.8 : t === 'hauler' ? 4 : t === 'turret' ? 2.5 : 1.4;
          if (t === 'crawler') { list.push('crawler', 'crawler'); b -= cost * 2; } else { list.push(t); b -= cost; }
        }
        this.waves.push(list);
      }
    }
    this.waveTotal = this.waves.length;
    this.spawnWave(r);
  }

  private spawnWave(r: Room) {
    const list = this.waves[this.waveNo++];
    if (!list) return;
    const cells = this.level.spawnCells(r, this.p.x, this.p.z, 7);
    const used = new Set<number>();
    for (const t of list) {
      if (!cells.length) break;
      let k = Math.floor(this.level.rand() * cells.length), tries = 0;
      while (used.has(k) && tries++ < 20) k = Math.floor(this.level.rand() * cells.length);
      used.add(k);
      const [x, z] = cells[k];
      const champion = t !== 'boss' && t !== 'crawler' && this.floor >= 1 && this.level.rand() < 0.08;
      this.spawns.push({ x, z, type: t, t: 0.9 + this.level.rand() * 0.4, champion });
    }
    audio.play('spawn');
  }

  private clearRoom(r: Room) {
    r.cleared = true; this.waveRoom = null; this.status = '';
    if (r.doorOut >= 0) { this.level.doors[r.doorOut].open = true; audio.play('door'); }
    if (r.kind === 'lift') { this.level.lift.active = true; this.ev.radio(['Deck is clear. The lift is live: step on the pad.']); }
    else if (r.kind !== 'boss') { const lines = ['Room clear. Door is open, keep climbing.', 'Clear. Next door is unlocked.', 'Quiet again. Move up.', 'That is all of them. Door open.']; this.ev.radio([lines[Math.floor(Math.random() * lines.length)]]); }
    this.score += 250;
  }

  private updateSpawns(dt: number) {
    for (let i = this.spawns.length - 1; i >= 0; i--) {
      const s = this.spawns[i]; s.t -= dt;
      if (s.t <= 0) { this.spawns.splice(i, 1); this.addFoe(s.type, s.x, s.z, this.waveRoom, s.champion); this.fx.ring(s.x, s.z, 1.6, 0xff3a6a, 0.3); }
    }
  }

  addFoe(type: FoeType, x: number, z: number, room: Room | null, champion = false): Foe {
    const rig = type === 'gull' ? makeGull() : type === 'crawler' ? makeCrawler() : type === 'picket' ? makePicket() : type === 'hauler' ? makeHauler() : type === 'turret' ? makeTurret() : makeBoss();
    const d = DEFS[type];
    const scale = 1 + Math.min(0.6, this.floor * 0.08);
    const hp = d.hp * (type === 'boss' ? 1 : scale) * (champion ? 3 : 1);
    if (champion) rig.root.scale.setScalar(1.3);
    this.scene.add(rig.root);
    const f: Foe = { type, x, z, vx: 0, vz: 0, yaw: Math.atan2(this.p.x - x, this.p.z - z), hp, maxHp: hp, r: d.r * (champion ? 1.3 : 1), rig, room, t: Math.random() * 3, cd: 1 + Math.random() * 1.2, state: 'idle', st: 0, stun: 0, flash: 0, dead: false, deathT: 0, champion, burst: 0, aim: 0, phase: 0, shadow: this.shadow(d.r * 2.6 * (champion ? 1.3 : 1)) };
    rig.root.position.set(x, 0, z);
    this.foes.push(f);
    if (type === 'boss') { this.boss = f; audio.song('boss'); }
    if (champion) this.ev.banner('CHAMPION', type.toUpperCase());
    return f;
  }

  // ------------------------------------------------------------------ foes
  private foeShoot(f: Foe, yaw: number, speed: number, col: number, r = 0.22, dmg = 12, extra: Partial<Round> = {}) {
    const m = new THREE.Vector3(); f.rig.muzzle.getWorldPosition(m);
    this.rounds.push({ x: m.x, z: m.z, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, r, dmg, life: 5, col, pierce: 0, big: false, ...extra });
  }

  private updateFoes(dt: number) {
    const p = this.p, lv = this.level;
    this.flowT -= dt;
    if (this.flowT <= 0) { this.flowField = lv.flow(p.x, p.z); this.flowT = 0.25; }
    const tier = Math.min(1, this.floor / 6);
    for (let i = this.foes.length - 1; i >= 0; i--) {
      const f = this.foes[i];
      if (f.dead) {
        f.deathT += dt;
        f.rig.root.position.y -= dt * 2; f.rig.root.rotation.z += dt * 4;
        if (f.deathT > 0.4) { this.scene.remove(f.rig.root); this.scene.remove(f.shadow); this.foes.splice(i, 1); }
        continue;
      }
      f.t += dt; f.flash = Math.max(0, f.flash - dt * 8);
      const dx = p.x - f.x, dz = p.z - f.z, dist = Math.hypot(dx, dz), toP = Math.atan2(dx, dz);
      const sees = dist < 22 && lv.sees(f.x, f.z, p.x, p.z);
      const def = DEFS[f.type];
      let mvx = 0, mvz = 0, speed = def.speed;
      if (f.stun > 0) { f.stun -= dt; speed = 0; if (Math.random() < dt * 8) this.fx.sparksAt(f.x, 1.2, f.z, 1, 0x80f0ff, 3); }
      const chase = () => { const [ax, az] = this.flowDir(f.x, f.z); mvx = ax; mvz = az; };
      const keepAt = (want: number) => {
        if (!sees || dist > want + 2) chase();
        else if (dist < want - 2) { mvx = -dx / dist; mvz = -dz / dist; }
        else { const s = Math.sin(f.t * 0.7 + i) > 0 ? 1 : -1; mvx = (dz / dist) * s * 0.8; mvz = (-dx / dist) * s * 0.8; }
      };
      const alive = p.dead === 0;
      switch (f.type) {
        case 'crawler': {
          chase();
          if (sees && dist < 6) { mvx = dx / dist; mvz = dz / dist; }
          f.cd -= dt;
          if (dist < f.r + 0.65 && f.cd <= 0 && alive && f.stun <= 0) { f.cd = 0.9; this.hurt(10 + tier * 4, f.x, f.z); audio.play('bite'); }
          break;
        }
        case 'gull': {
          keepAt(8);
          f.cd -= dt;
          if (f.cd <= 0 && sees && alive && f.stun <= 0) {
            f.cd = 2.2 - tier * 0.6;
            const n = f.champion ? 5 : 3, spread = 0.28;
            for (let k = 0; k < n; k++) this.foeShoot(f, toP + (k - (n - 1) / 2) * spread, 7 + tier * 2, ROUND_COL.pink);
            audio.play('foeShot', 0.8);
          }
          break;
        }
        case 'picket': {
          keepAt(9);
          f.cd -= dt;
          if (f.burst > 0) {
            speed *= 0.2; f.st -= dt;
            if (f.st <= 0) { f.st = 0.11; f.burst--; this.foeShoot(f, f.aim + (Math.random() - 0.5) * 0.06, 12 + tier * 3, ROUND_COL.amber, 0.2, 12); audio.play('foeShot', 0.7, 1.3); }
          } else if (f.cd <= 0 && sees && alive && f.stun <= 0) {
            f.state = 'aim'; f.st -= dt;
            if (f.st < -0.55) { f.cd = 2.6 - tier * 0.6; f.burst = f.champion ? 7 : 4; f.st = 0; f.aim = toP; f.state = ''; }
            speed = 0;
          } else f.st = 0;
          break;
        }
        case 'hauler': {
          f.cd -= dt;
          if (f.state === 'charge') {
            speed = 11; mvx = Math.sin(f.aim); mvz = Math.cos(f.aim); f.st -= dt;
            if (dist < f.r + 0.6 && alive) { this.hurt(24, f.x, f.z); f.st = 0; }
            if (f.st <= 0) { f.state = ''; f.cd = 2.5; }
          } else if (f.state === 'wind') {
            speed = 0; f.st -= dt; f.aim = toP;
            if (f.st <= 0) { f.state = 'charge'; f.st = 0.9; audio.play('door', 0.6, 1.6); }
          } else {
            chase();
            if (f.cd <= 0 && sees && alive && f.stun <= 0) {
              if (f.phase++ % 2 === 0) {
                const n = f.champion ? 22 : 16; const off = Math.random();
                for (let k = 0; k < n; k++) this.foeShoot(f, (k + off) / n * Math.PI * 2, 6 + tier * 1.5, ROUND_COL.violet, 0.26, 14);
                audio.play('foeRing'); f.cd = 3.2 - tier * 0.6;
              } else if (dist < 14) { f.state = 'wind'; f.st = 0.8; audio.play('charge'); f.cd = 3; }
              else f.cd = 1;
            }
          }
          break;
        }
        case 'turret': {
          speed = 0; f.cd -= dt;
          if (f.state === 'spray') {
            f.st -= dt; f.aim += dt * 2.6;
            if ((f.burst -= dt) <= 0) { f.burst = 0.13 - tier * 0.03; for (const o of [0, Math.PI]) this.foeShoot(f, f.aim + o, 6.5 + tier * 1.5, ROUND_COL.amber, 0.22, 10); audio.play('foeShot', 0.4, 1.6); }
            if (f.st <= 0) { f.state = ''; f.cd = 2; }
          } else if (f.cd <= 0 && sees && alive && f.stun <= 0) { f.state = 'spray'; f.st = 2.6; f.aim = toP; }
          break;
        }
        case 'boss': this.bossThink(f, dt, dist, toP, tier); speed = DEFS.boss.speed; { const cx = (this.level.rooms[1].x0 + this.level.rooms[1].w / 2) * CELL, cz = (this.level.rooms[1].z0 + this.level.rooms[1].h / 2) * CELL; mvx = Math.sin(f.t * 0.3) * 0.6 + (cx - f.x) * 0.05; mvz = Math.cos(f.t * 0.23) * 0.5 + (cz - f.z) * 0.05; } break;
      }
      if (f.stun > 0) speed = 0;
      // move with separation from other foes
      for (const o of this.foes) { if (o === f || o.dead) continue; const ox = f.x - o.x, oz = f.z - o.z, od = Math.hypot(ox, oz); if (od < f.r + o.r && od > 0.01) { mvx += (ox / od) * 0.8; mvz += (oz / od) * 0.8; } }
      const ml = Math.hypot(mvx, mvz);
      if (ml > 1) { mvx /= ml; mvz /= ml; }
      f.vx += (mvx * speed - f.vx) * Math.min(1, dt * 6); f.vz += (mvz * speed - f.vz) * Math.min(1, dt * 6);
      if (f.type === 'gull') { f.x += f.vx * dt; f.z += f.vz * dt; if (lv.solid(f.x, f.z)) { f.x -= f.vx * dt; f.z -= f.vz * dt; } }
      else [f.x, f.z] = this.moveCircle(f.x, f.z, f.vx * dt, f.vz * dt, Math.min(0.9, f.r * 0.8));
      // face
      const want = f.type === 'crawler' || f.type === 'hauler' ? (Math.hypot(f.vx, f.vz) > 0.5 && f.state !== 'wind' ? Math.atan2(f.vx, f.vz) : toP) : toP;
      f.yaw += angDiff(f.yaw, want) * Math.min(1, dt * (f.type === 'hauler' ? 3 : 8));
      this.poseFoe(f, dt);
    }
  }

  private bossThink(f: Foe, dt: number, dist: number, toP: number, tier: number) {
    const hpK = f.hp / f.maxHp;
    const phase = hpK > 0.66 ? 0 : hpK > 0.33 ? 1 : 2;
    if (phase > f.phase) { f.phase = phase; this.ev.radio([phase === 1 ? 'It is adapting. Watch for the spiral.' : 'Last ring is down! It is calling for help. Finish it!']); this.fx.explode(f.x, f.z, 1.2); audio.play('boom'); f.cd = 2; f.state = ''; }
    f.cd -= dt;
    if (this.p.dead) return;
    if (f.state === 'spiral') {
      f.st -= dt; f.aim += dt * (1.6 + phase * 0.5);
      if ((f.burst -= dt) <= 0) { f.burst = 0.09; const arms = 3 + phase; for (let k = 0; k < arms; k++) this.foeShoot(f, f.aim + (k / arms) * Math.PI * 2, 6.5, k % 2 ? ROUND_COL.pink : ROUND_COL.violet, 0.26, 12); audio.play('foeShot', 0.35, 0.8); }
      if (f.st <= 0) { f.state = ''; f.cd = 1.4; }
      return;
    }
    if (f.state === 'lance') {
      f.st -= dt;
      if ((f.burst -= dt) <= 0) { f.burst = 0.05; this.foeShoot(f, f.aim + (Math.random() - 0.5) * 0.05, 15, ROUND_COL.cyan, 0.24, 16); }
      if (f.st <= 0) { f.state = ''; f.cd = 1.2; }
      return;
    }
    if (f.cd > 0) return;
    const pick = Math.floor(Math.random() * (phase === 0 ? 2 : phase === 1 ? 3 : 4));
    if (pick === 0) {
      for (let ring = 0; ring < 2 + phase; ring++) setTimeout(() => { if (f.dead) return; const n = 24 + phase * 6, off = Math.random(); for (let k = 0; k < n; k++) this.foeShoot(f, (k + off) / n * Math.PI * 2, 5.5 + ring * 0.8, ring % 2 ? ROUND_COL.pink : ROUND_COL.violet, 0.28, 14); audio.play('foeRing'); }, ring * 380);
      f.cd = 2.4;
    } else if (pick === 1) { f.state = 'spiral'; f.st = 3; f.aim = toP; f.burst = 0; }
    else if (pick === 2) { f.state = 'lance'; f.st = 0.7; f.aim = toP; f.burst = 0.6; audio.play('charge'); this.ev.radio(['Lance! Get out of its line!']); }
    else {
      const room = this.level.rooms[1];
      const cells = this.level.spawnCells(room, this.p.x, this.p.z, 6);
      for (let k = 0; k < 3; k++) { const c = cells[Math.floor(Math.random() * cells.length)]; if (c) this.spawns.push({ x: c[0], z: c[1], type: k === 0 ? 'gull' : 'crawler', t: 1, champion: false }); }
      f.cd = 3;
    }
  }

  private flowDir(x: number, z: number): [number, number] {
    const lv = this.level, ff = this.flowField;
    if (!ff) return [0, 0];
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const here = ff[lv.idx(cx, cz)];
    let best = here < 0 ? 9999 : here, bx = 0, bz = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const v = ff[lv.idx(cx + dx, cz + dz)];
      if (v >= 0 && v < best) { best = v; bx = dx; bz = dz; }
    }
    if (best === 0 || (!bx && !bz)) { const ddx = this.p.x - x, ddz = this.p.z - z, d = Math.hypot(ddx, ddz) || 1; return [ddx / d, ddz / d]; }
    // aim at the next cell's centre
    const tx = (cx + bx + 0.5) * CELL - x, tz = (cz + bz + 0.5) * CELL - z, d = Math.hypot(tx, tz) || 1;
    return [tx / d, tz / d];
  }

  private poseFoe(f: Foe, dt: number) {
    const r = f.rig, t = f.t;
    r.root.position.set(f.x, 0, f.z);
    r.root.rotation.y = f.yaw;
    f.shadow.position.set(f.x, 0.04, f.z);
    const sp = Math.hypot(f.vx, f.vz);
    switch (f.type) {
      case 'gull': r.legs[0].position.y = 1.5 + Math.sin(t * 3) * 0.12; r.spin!.rotation.y += dt * 25; r.legs[0].rotation.z = -f.vx * 0.04; r.legs[0].rotation.x = f.vz * 0.04; break;
      case 'crawler': r.legs.forEach((l, k) => { const side = l.userData.side, ph = t * 18 + k * 2.1; l.rotation.y = Math.sin(ph) * 0.4 * Math.min(1, sp / 3); l.rotation.z = Math.max(0, Math.cos(ph)) * 0.3 * side * Math.min(1, sp / 3); }); r.spin!.position.y = 0.45 + Math.abs(Math.sin(t * 18)) * 0.04 * Math.min(1, sp / 3); break;
      case 'picket': {
        const aimYaw = f.state === 'aim' || f.burst > 0 ? (f.burst > 0 ? f.aim : Math.atan2(this.p.x - f.x, this.p.z - f.z)) : f.yaw;
        poseBiped(r.rig!, t, sp, aimYaw, Math.hypot(f.vx, f.vz) > 0.3 ? Math.atan2(f.vx, f.vz) : f.yaw, { recoil: f.burst > 0 ? 0.6 : 0 });
        if (f.state === 'aim') { const m = new THREE.Vector3(); r.muzzle.getWorldPosition(m); this.aimLines.push([m.x, m.z, aimYaw]); }
        break;
      }
      case 'hauler': {
        const k = Math.min(1, sp / 2), ph = t * 6;
        r.legs[0].rotation.x = Math.sin(ph) * 0.4 * k; r.legs[2].rotation.x = -Math.sin(ph) * 0.4 * k;
        r.legs[1].rotation.x = f.state === 'wind' ? -0.6 : Math.sin(ph) * 0.15; r.legs[3].rotation.x = f.state === 'wind' ? -0.6 : -Math.sin(ph) * 0.15;
        r.spin!.position.y = 1.7 + Math.abs(Math.sin(ph)) * 0.08 * k - (f.state === 'wind' ? 0.15 : 0);
        r.turret!.rotation.y += dt * 2;
        if (f.state === 'wind' && Math.random() < dt * 30) this.fx.sparksAt(f.x, 0.3, f.z, 1, 0xffb040, 3);
        break;
      }
      case 'turret': r.turret!.rotation.y = (f.state === 'spray' ? f.aim : Math.atan2(this.p.x - f.x, this.p.z - f.z)) - f.yaw; break;
      case 'boss': r.spin!.rotation.y += dt * (1 + f.phase); r.spin!.rotation.x = Math.sin(t) * 0.3; r.legs.forEach((l, k) => { l.rotation.x = Math.sin(t * 2 + k) * 0.15; }); r.turret!.rotation.y = Math.atan2(this.p.x - f.x, this.p.z - f.z) - f.yaw; r.root.position.y = Math.sin(t * 1.4) * 0.15; break;
    }
    // white flash on hit
    r.root.traverse(o => { if ((o as THREE.Mesh).isMesh && !o.userData.ink) { const mm = o as THREE.Mesh; if (!o.userData.base) o.userData.base = mm.material; mm.material = f.flash > 0.3 ? HITMAT : o.userData.base; } });
  }
  aimLines: [number, number, number][] = [];
  private laser: THREE.LineSegments | null = null;
  private drawLasers() {
    if (!this.laser) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 6), 3));
      this.laser = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xff3040, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending }));
      this.laser.frustumCulled = false; this.scene.add(this.laser);
    }
    const a = this.laser.geometry.getAttribute('position') as THREE.BufferAttribute;
    let n = 0;
    for (const [x, z, yaw] of this.aimLines.slice(0, 64)) {
      let len = 0; while (len < 20 && !this.level.blocksShot(x + Math.sin(yaw) * len, z + Math.cos(yaw) * len)) len += 0.5;
      a.setXYZ(n++, x, 1.2, z); a.setXYZ(n++, x + Math.sin(yaw) * len, 1.2, z + Math.cos(yaw) * len);
    }
    this.laser.geometry.setDrawRange(0, n); a.needsUpdate = true;
  }

  damage(f: Foe, dmg: number, kx: number, kz: number) {
    if (f.dead) return;
    f.hp -= dmg; f.flash = 1;
    if (f.type !== 'boss' && f.type !== 'turret' && f.type !== 'hauler') { f.vx += kx * 2; f.vz += kz * 2; }
    if (f.hp <= 0) this.kill(f);
  }

  private kill(f: Foe) {
    f.dead = true;
    const d = DEFS[f.type];
    this.chain++; this.chainT = 3;
    this.score += d.score * (f.champion ? 3 : 1) * Math.min(10, this.chain);
    this.p.surge = Math.min(100, this.p.surge + d.surge * (1 + this.chain * 0.1) * (f.champion ? 2 : 1));
    const big = f.type === 'hauler' || f.type === 'boss' || f.champion;
    this.fx.explode(f.x, f.z, f.type === 'boss' ? 2.5 : big ? 1.3 : 0.6);
    audio.play(big ? 'boom' : 'pop');
    this.shake = Math.max(this.shake, big ? 0.8 : 0.25);
    for (let k = 0; k < (big ? 8 : 3); k++) this.fx.chunk(f.x, 1, f.z, f.rig.parts[k % f.rig.parts.length].material as THREE.Material, big ? 0.35 : 0.2);
    // haulers go up and take their neighbours with them
    if (f.type === 'hauler') this.blast(f.x, f.z, 3.5, 60, f);
    // drops
    const roll = Math.random();
    if (f.champion || (f.type === 'hauler' && roll < 0.5)) this.drop(f.x, f.z, (['rapid', 'spread', 'pierce'] as const)[Math.floor(Math.random() * 3)]);
    else if (roll < 0.09 && this.p.hp < this.p.maxHp) this.drop(f.x, f.z, 'hp');
    else if (roll < 0.12) this.drop(f.x, f.z, (['rapid', 'spread', 'pierce'] as const)[Math.floor(Math.random() * 3)]);
    if (f.type === 'boss') { this.rounds = []; for (const o of this.foes) if (!o.dead && o !== f) this.kill(o); setTimeout(() => this.ev.won(), 2500); for (let k = 0; k < 6; k++) setTimeout(() => this.fx.explode(f.x + (Math.random() - 0.5) * 4, f.z + (Math.random() - 0.5) * 4, 1.5), k * 300); }
  }

  /** An explosion's damage to everything near it (foes, the player and props). */
  blast(x: number, z: number, r: number, dmg: number, src?: Foe) {
    for (const o of this.foes) if (!o.dead && o !== src && Math.hypot(o.x - x, o.z - z) < r + o.r) this.damage(o, dmg, 0, 0);
    if (Math.hypot(this.p.x - x, this.p.z - z) < r) this.hurt(Math.round(dmg * 0.35), x, z);
    for (const pr of this.level.props) if (!pr.dead && Math.hypot(pr.x - x, pr.z - z) < r + 0.8) this.hitProp(pr, dmg);
  }

  private drop(x: number, z: number, kind: Pickup['kind']) {
    const g = new THREE.Group();
    const col = kind === 'hp' ? 0x40ff80 : kind === 'rapid' ? 0xffd040 : kind === 'spread' ? 0xff60c0 : 0x60e0ff;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), toon(col, col & 0x7f7f7f));
    gem.position.y = 0.8; g.add(gem);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = 0.06; g.add(halo);
    g.position.set(x, 0, z); this.scene.add(g);
    this.pickups.push({ x, z, kind, t: 14, obj: g });
  }

  private updatePickups(dt: number) {
    const p = this.p;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i]; k.t -= dt;
      k.obj.children[0].rotation.y += dt * 3; k.obj.children[0].position.y = 0.8 + Math.sin(this.time * 4) * 0.12;
      k.obj.visible = k.t > 3 || Math.floor(this.time * 8) % 2 === 0;
      if (Math.hypot(p.x - k.x, p.z - k.z) < 1.1 && p.dead === 0) {
        if (k.kind === 'hp') { p.hp = Math.min(p.maxHp, p.hp + 30); this.ev.banner('+30 HEALTH', ''); }
        else { p.power = k.kind; p.powerT = 12; this.ev.banner(k.kind === 'rapid' ? 'RAPID FIRE' : k.kind === 'spread' ? 'SPREAD SHOT' : 'PIERCE ROUNDS', '12 SECONDS'); }
        audio.play('pickup');
        this.scene.remove(k.obj); this.pickups.splice(i, 1);
      } else if (k.t <= 0) { this.scene.remove(k.obj); this.pickups.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------------ rounds
  private hitProp(pr: Prop, dmg: number) {
    if (pr.dead || pr.kind === 'long') return;
    pr.hp -= dmg;
    if (pr.hp > 0) return;
    pr.dead = true;
    for (const k of pr.cells) { this.level.cell[k] = C.FLOOR; this.level.propAt[k] = -1; }
    const v = this.view.props.find(q => q.prop === pr);
    if (v) { const mesh = v.obj.children[0] as THREE.Mesh; const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material; for (let i = 0; i < 6; i++) this.fx.chunk(pr.x, 0.6, pr.z, mat, 0.3); }
    this.view.removeProp(pr);
    audio.play('pop', 0.8, 0.8);
    this.fx.sparksAt(pr.x, 0.8, pr.z, 8, 0xd0a060, 5);
    if (pr.kind === 'drum' && (pr as any).explosive) { this.fx.explode(pr.x, pr.z, 1.1); audio.play('boom'); this.shake = Math.max(this.shake, 0.6); setTimeout(() => this.blast(pr.x, pr.z, 3.6, 70), 30); }
    this.flowT = 0;
  }

  private updateRounds(dt: number) {
    const lv = this.level, p = this.p;
    for (let i = this.myRounds.length - 1; i >= 0; i--) {
      const b = this.myRounds[i];
      const steps = 3; let gone = false;
      for (let s = 0; s < steps && !gone; s++) {
        b.x += (b.vx * dt) / steps; b.z += (b.vz * dt) / steps;
        const cx = Math.floor(b.x / CELL), cz = Math.floor(b.z / CELL), c = lv.at(cx, cz);
        if (lv.blocksShot(b.x, b.z)) {
          if (c === C.PROP) { const pr = lv.props[lv.propAt[lv.idx(cx, cz)]]; if (pr) this.hitProp(pr, b.dmg); }
          this.fx.hit(b.x - (b.vx * dt) / steps, 1.1, b.z - (b.vz * dt) / steps, 0xffd070); audio.play('clank', 0.35, 1 + Math.random() * 0.3);
          gone = true; break;
        }
        for (const f of this.foes) {
          if (f.dead || (b.hit && b.hit.has(f))) continue;
          const fy = f.type === 'gull' ? 0 : 0;
          if (Math.hypot(f.x - b.x, f.z - b.z) < f.r + b.r + fy) {
            const l = Math.hypot(b.vx, b.vz);
            this.damage(f, b.dmg, b.vx / l, b.vz / l);
            this.fx.hit(b.x, f.type === 'gull' ? 1.5 : 1.1, b.z); audio.play('hit');
            if (b.pierce > 0) { b.pierce--; (b.hit ??= new Set()).add(f); }
            else { gone = true; break; }
          }
        }
      }
      b.life -= dt;
      if (gone || b.life <= 0) this.myRounds.splice(i, 1);
    }
    for (let i = this.rounds.length - 1; i >= 0; i--) {
      const b = this.rounds[i];
      b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt;
      if (b.life <= 0 || lv.blocksShot(b.x, b.z)) { if (b.life > 0) this.fx.sparksAt(b.x, 1, b.z, 2, b.col, 2); this.rounds.splice(i, 1); continue; }
      if (p.dead === 0 && Math.hypot(p.x - b.x, p.z - b.z) < 0.34 + b.r) {
        if (p.roll > 0 || p.inv > 0) continue; // rolls pass through
        this.hurt(b.dmg, b.x - b.vx, b.z - b.vz);
        this.rounds.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------------ lights: the nearest lamps get the few real lights
  private updateLights() {
    const lv = this.level, p = this.p;
    const lamps = [...lv.rooms.flatMap(r => r.lamps), ...lv.corridorLamps];
    lamps.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    this.lights.forEach((l, i) => {
      const lamp = lamps[i];
      if (!lamp) { l.intensity = 0; return; }
      l.position.set(lamp.x, 3.4, lamp.z);
      l.color.setRGB(...this.zone.lamps[lamp.col]);
      l.intensity = 34 * (0.94 + Math.sin(this.time * 13 + i * 7) * 0.02 * (lamp.col === 1 ? 3 : 1));
      l.distance = 15;
    });
  }

  nearestFoe(): [number, number] | null {
    let best = 16, out: [number, number] | null = null;
    for (const f of this.foes) {
      if (f.dead) continue;
      const d = Math.hypot(f.x - this.p.x, f.z - this.p.z);
      if (d < best && this.level.sees(this.p.x, this.p.z, f.x, f.z)) { best = d; out = [(f.x - this.p.x) / d, (f.z - this.p.z) / d]; }
    }
    return out;
  }
}

const HITMAT = new THREE.MeshBasicMaterial({ color: 0xffffff });
