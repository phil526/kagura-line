// The run: the player, foes, rounds, pick-ups and the room-by-room climb of one floor.
import * as THREE from 'three';
import { type PlayerInput } from './input';
import { C, CELL, Level, type Prop, type Room } from './world';
import { zoneOf, type Zone } from './zones';
import { LevelView } from './render/level';
import { Fx } from './render/fx';
import { flashes } from './render/fx';
import { fadeFx } from './render/fade';
import { setHeavy, gunGlow } from './render/toon';
import { buildPart, has } from './render/models';
import { angDiff, beamify, heroFx, heroLight, makeBoss, makeCrawler, makeGull, makeHauler, makeHero, makePicket, makeTurret, poseBiped, toon, type FoeRig, type Rig } from './render/toon';
import { HeroFx } from './render/herofx';
import { BeamFx } from './render/beamfx';
import { Warnings, type Warn } from './render/warn';
import { Ambient } from './render/ambient';
import { blob, glow as glowTex } from './render/textures';
import { audio } from './audio/audio';
import { DEATH_RADIO, FLOOR_RADIO } from './story';
import { POWERS, pickPower, type PowerKind, type WeaponPower } from './powers';
import { mods, xpNeed, type Mods, type Progress } from './stats';
import { Arsenal, CREDIT, WEAPONS, type Loadout, type WeaponId } from './weapons';
/** 0.8.3 (Philip picked idea 4: a bigger, more heroic shape from above): was 1.25. */
const HERO_SCALE = 1.5;
const _v = new THREE.Vector3(), _m = new THREE.Vector3();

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
const ROUND_COL = { pink: 0xff7a4a, amber: 0xffa030, violet: 0x5cc8ff, cyan: 0x40e8ff, red: 0xff3030 };

export interface Foe {
  sndT?: number;
  type: FoeType; x: number; z: number; vx: number; vz: number; yaw: number;
  hp: number; maxHp: number; r: number; rig: FoeRig; room: Room | null;
  t: number; cd: number; state: string; st: number; stun: number; flash: number;
  dead: boolean; deathT: number; champion: boolean; burst: number; aim: number; phase: number; shadow: THREE.Mesh;
  enter: number; tell: number; smokeT: number; broke: boolean; aura?: THREE.Mesh; open: number;
  // 0.6.0 combat
  plates: number; core?: THREE.Mesh; guard?: THREE.Mesh; mini?: string; decoy?: boolean; charges: number; split: boolean; flank: number; glint: boolean; zapT: number;
}
/** 0.6.0 (idea 9): a live power cable across a fight room's floor that arcs on a beat, hurting whatever stands on it. */
interface Cable { x0: number; x1: number; z: number; room: Room; t: number; obj: THREE.Group; glow: THREE.Mesh; hit: Set<Foe>; hitP: boolean }
const CABLE_PERIOD = 3.4, CABLE_LIVE = 1.0, CABLE_WARN = 0.8;
const MINI_NAMES: Record<string, string> = { docks: 'BOLLARD · DOCK LOADER', transit: 'TURNSTILE · CROWD WARDEN', servers: 'CACHE · STACK SENTINEL' };
interface Round { x: number; z: number; vx: number; vz: number; r: number; dmg: number; life: number; col: number; pierce: number; big: boolean; hit?: Set<Foe>; accel?: number; turn?: number; bounce?: number; arc?: boolean; home?: boolean; y?: number; bul?: boolean }
interface Pickup { x: number; z: number; kind: PowerKind | 'ammo'; t: number; obj: THREE.Object3D }
interface Spawn { x: number; z: number; type: FoeType; t: number; champion: boolean; mini?: string }

const SWAP_T = 0.3, WAKE_T = 2.9;
/** 0.14.0: the rifle's bullet speed (m/s), and the hero's poses per second: his body moves 'on twos' like drawn
 *  animation (the reference's characters are 8-frame drawn loops), while his position, aim and recoil stay smooth. */
const BULLET_SPEED = 44, CEL_FPS = 12;
/** 0.13.0: how long the lift's transporter takes to send him (then the screen fades) and to bring him back. */
const BEAM_OUT = 1.9, BEAM_IN = 1.75, BEAM_COL = 0x3cffd2;
const MELEE_T = 0.26, COOL_LO = 0.62, COOL_HI = 0.86;
/** 0.6.0: the heat gauge arc (filled from the bottom, the cool-down band outlined). */
function makeHeatArc(): THREE.Mesh {
  const a0 = Math.PI * 0.62, al = Math.PI * 0.76;
  const geo = new THREE.RingGeometry(1.28, 1.44, 40, 1, a0, al); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uHeat: { value: 0 }, uHot: { value: 0 }, uT: { value: 0 }, uLo: { value: COOL_LO }, uHi: { value: COOL_HI } },
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uHeat, uHot, uT, uLo, uHi; varying vec3 vP;
      void main(){
        float a = atan(-vP.z, vP.x); if (a < 0.0) a += 6.2831853;
        float t = 1.0 - (a - ${a0.toFixed(5)}) / ${al.toFixed(5)};
        float r = length(vP.xz); float edge = smoothstep(1.28, 1.3, r) * (1.0 - smoothstep(1.42, 1.44, r));
        vec3 base = vec3(0.06, 0.1, 0.12); float al = 0.55;
        vec3 fill = mix(vec3(1.0, 0.78, 0.3), vec3(1.0, 0.36, 0.12), smoothstep(0.5, 1.0, t));
        if (uHot > 0.5) fill = mix(vec3(1.0, 0.2, 0.08), vec3(1.0, 0.7, 0.4), 0.5 + 0.5 * sin(uT * 30.0));
        vec3 col = t < uHeat ? fill : base;
        if (t < uHeat) al = 0.95;
        float band = step(uLo, t) * step(t, uHi);
        if (band > 0.5 && t >= uHeat) { col = vec3(0.45, 0.85, 1.0) * 0.6; al = 0.7; }
        if (band > 0.5 && t < uHeat && uHot < 0.5) { col = mix(fill, vec3(0.6, 0.95, 1.0), 0.6 + 0.4 * sin(uT * 18.0)); }
        gl_FragColor = vec4(col, al * edge);
      }`,
  });
  const m = new THREE.Mesh(geo, mat); m.renderOrder = 6; m.visible = false; m.frustumCulled = false;
  return m;
}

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
  hero: Rig; heroShadow: THREE.Mesh; heroContact: THREE.Mesh;
  p = { x: 0, z: 0, vx: 0, vz: 0, hp: 100, maxHp: 100, aimYaw: 0, shotYaw: 0, moveYaw: 0, roll: 0, rollCd: 0, rx: 0, rz: 0, inv: 0, fireCd: 0, pulseCd: 0, surge: 0, dead: 0, recoil: 0, power: '' as '' | WeaponPower, powerT: 0, hurtT: 0,
    drone: 0, shield: 0, slip: 0, overclock: 0, magnet: 0, echo: 0, rail: 0, pulseMax: 7,
    heat: 0, hot: 0, focus: 0, cooled: 0, meleeCd: 0, meleeT: 0, meleeYaw: 0, dodged: false, marked: 0, firing: false, useHeavy: false, swapHeld: false, wake: 0 };
  /** 0.10.0: the carbine lying on the deck (dropped when he falls; picked up when he wakes) */
  private floorGun: { o: THREE.Object3D; vx: number; vy: number; vz: number; spin: number } | null = null;
  dyingT = 0;
  /** 0.9.0: wallet + heavy weapon (main.ts points this at the save). */
  load: Loadout = { credits: 0, owned: [], heavy: '', ammo: {} };
  arsenal: Arsenal;
  /** 0.10.0: XP, level and stats (main.ts points this at the save) and the multipliers they give. */
  prog: Progress = { xp: 0, level: 1, points: 0, stats: {} }; m: Mods = mods(this.prog);
  applyStats() { this.m = mods(this.prog); const was = this.p.maxHp; this.p.maxHp = this.m.maxHp; if (this.p.maxHp > was && this.p.dead === 0) this.p.hp += this.p.maxHp - was; this.p.hp = Math.min(this.p.hp, this.p.maxHp); }
  /** XP in; a level gives a stat point and a little health back. */
  gainXp(n: number) {
    const pr = this.prog; pr.xp += Math.round(n);
    while (pr.xp >= xpNeed(pr.level)) {
      pr.xp -= xpNeed(pr.level); pr.level++; pr.points++;
      const p = this.p; p.hp = Math.min(p.maxHp, p.hp + 25);
      this.ev.banner(`LEVEL ${pr.level}`, `+1 STAT POINT · ${pr.points} TO SPEND (PAUSE MENU)`);
      this.fx.ring(p.x, p.z, 2.6, 0xffd060, 0.5); this.fx.ring(p.x, p.z, 1.6, 0xffffff, 0.3); this.fx.suck(p.x, 1.2, p.z, 2.2, 0xffd060, 14);
      this.say('LEVEL UP', '#ffd060', p.x, p.z, 0.2); audio.play('clear', 0.9, 1.25); audio.play('chime', 0.8);
      this.levelT = 1.2;
    }
  }
  levelT = 0;
  heldShown = ''; private swapT = 0; private swapTo = '';
  gunHeat = 0; private lastRecoil = 0;
  flickerT = 0; flickX = 0; flickZ = 0;
  private droneObj: THREE.Group | null = null; private droneCd = 0; private shieldObj: THREE.Mesh | null = null;
  private echoes: { x: number; z: number; t: number; obj: THREE.Object3D }[] = [];
  foes: Foe[] = [];
  rounds: Round[] = []; myRounds: Round[] = [];
  pickups: Pickup[] = [];
  spawns: Spawn[] = [];
  waves: FoeType[][] = []; waveRoom: Room | null = null; waveNo = 0; waveTotal = 0;
  floor = 0; score = 0; chain = 0; chainT = 0; best = 0;
  time = 0; slow = 0; shake = 0;
  lights: THREE.PointLight[] = [];
  flashLights: { l: THREE.PointLight; t: number; life: number; i: number }[] = [];
  amb: THREE.AmbientLight; key: THREE.DirectionalLight;
  flowField: Int16Array | null = null; flowT = 0;
  liftT = 0; leaving = false;
  private fireK = 0;
  /** 0.13.0: the lift's transporter. 'out' = he is taken apart on the lift pad, 'gone' = the pad stands empty while the
   *  screen fades, 'in' = he is put back together on the next deck's pad. He cannot be moved or hurt meanwhile. */
  beam: '' | 'out' | 'gone' | 'in' = ''; beamT = 0;
  /** How far the camera has pushed in on the pad for it (0..1); the main loop reads this. */
  beamZoom = 0;
  private beamFx!: BeamFx; private beamAt = { x: 0, z: 0 }; private beamFrom = { x: 0, z: 0 }; private beamCast: THREE.Mesh[] = []; private beamHid = false;
  status = '';
  boss: Foe | null = null;
  hfx: HeroFx; amb2: Ambient;
  alarm = 0;
  // 0.6.0 combat
  hitstop = 0;
  stepT = 0; heartT = 0; breathT = 0; rotorK = 0;
  // 0.8.0 VFX: screen feedback (idea 9) read by main.ts, smoulder spots (idea 10), dock lightning (idea 7)
  split = 0; zoomK = 0; smoulders: { x: number; z: number; t: number }[] = [];
  boltT = 8; flash = -1; private keyBase = 1; private bgBase = new THREE.Color(); private boltX = 0; surgeBoltT = 0;
  callouts: { text: string; col: string; x: number; z: number; t: number }[] = [];
  /** 0.7.0 (VFX idea 9): an ink-splash frame (dark speed lines from the hero and a colour flash), drawn by ui.ts. */
  ink: { col: string; t: number; life: number; x: number; z: number; kind?: 'frame' | 'light' } | null = null;
  private calloutLast: Record<string, number> = {};
  warns: Warn[] = []; warn: Warnings;
  cables: Cable[] = [];
  mini: Foe | null = null; miniWave = -1; lastDodge = -9;
  private hiddenInk: THREE.Object3D[] = [];
  heatArc: THREE.Mesh;
  debris: { o: THREE.Object3D; vx: number; vy: number; vz: number; sx: number; sz: number; life: number }[] = [];

  constructor(public ev: GameEvents, public quality: 'high' | 'low') {
    this.fx = new Fx(this.scene);
    this.arsenal = new Arsenal(this);
    this.warn = new Warnings(this.scene);
    this.heatArc = makeHeatArc(); this.scene.add(this.heatArc);
    this.amb = new THREE.AmbientLight(0xffffff, 1); this.scene.add(this.amb);
    this.key = new THREE.DirectionalLight(0xffffff, 0.6); this.key.position.set(-6, 20, 8); this.scene.add(this.key);
    const nLights = quality === 'high' ? 6 : 3;
    for (let i = 0; i < nLights; i++) { const l = new THREE.PointLight(0xffffff, 0, 15, 1.6); this.scene.add(l); this.lights.push(l); }
    // 0.5.2 (idea 10): muzzle flashes and explosions throw real light for a moment (one shared light on Low)
    for (let i = 0; i < (quality === 'high' ? 2 : 1); i++) { const l = new THREE.PointLight(0xffa050, 0, 8, 1.4); this.scene.add(l); this.flashLights.push({ l, t: 0, life: 1, i: 0 }); }
    this.hero = makeHero(); this.hero.root.scale.setScalar(HERO_SCALE); this.scene.add(this.hero.root);
    this.heroShadow = this.shadow(1.6);
    this.heroContact = this.shadow(0.95); this.heroContact.position.y = 0.045;   // 0.5.1: dark core right under the boots
    this.hfx = new HeroFx(this.scene, this.hero);
    this.amb2 = new Ambient(this.scene);
    this.amb2.fx = this.fx; this.fx.onBoom = (x, z, size) => { this.amb2.blast(x, z, size); this.boomTail(x, z, size); };
    // 0.8.0 sound (idea 5): sounds sit where they happen on screen
    audio.locate = (x, z) => {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return [0, 0];
      const [sx, sy] = this.toScreen(x, 1, z), W = window.innerWidth, H = window.innerHeight;
      const ox = Math.max(0, -sx, sx - W) / W, oy = Math.max(0, -sy, sy - H) / H;
      return [Math.max(-1, Math.min(1, (sx / W) * 2 - 1)), Math.min(1, (ox + oy) * 1.6)];
    };
    if (quality === 'high') {
      // real shadows from a key light that follows the hero (characters and props cast, floors and walls take them)
      this.key.castShadow = true;
      this.key.shadow.mapSize.set(1024, 1024);
      const sc = this.key.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 60;
      this.key.shadow.bias = -0.0015; this.key.shadow.normalBias = 0.03; this.key.shadow.radius = 3;
      this.scene.add(this.key.target);
      this.hero.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.ink) m.castShadow = true; });
    }
    // 0.13.0: the lift's transporter: everything he wears and carries can break up into light
    this.beamFx = new BeamFx(this.scene, quality === 'low');
    this.hero.root.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh || m.userData.ink || !m.visible) return;
      for (const mm of Array.isArray(m.material) ? m.material : [m.material]) beamify(mm);
      if (m.castShadow) this.beamCast.push(m);
    });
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
    for (const e of this.echoes) this.scene.remove(e.obj); this.echoes = [];
    this.foes = []; this.rounds = []; this.myRounds = []; this.pickups = []; this.spawns = []; this.waves = []; this.waveRoom = null; this.boss = null;
    this.fx.clear(); this.arsenal.clear();
    for (const c of this.cables) this.scene.remove(c.obj);
    this.cables = []; this.mini = null; this.callouts = []; this.hitstop = 0;
    Object.assign(this.p, { heat: 0, hot: 0, focus: 0, cooled: 0, meleeCd: 0, meleeT: 0, marked: 0 });
    this.floor = n;
    const z = zoneOf(n);
    this.zone = z.zone;
    audio.setZone(z.boss ? 'crown' : z.zone.key); audio.drumsOn(false); audio.hush();
    this.level = new Level(z.zone, 1000 + n * 7919 + Math.floor(Math.random() * 100000), z.boss, n);
    this.view = new LevelView(this.level);
    this.scene.add(this.view.group);
    if (this.quality === 'high') this.view.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.receiveShadow = true; });
    this.amb2.reset(z.zone.key, this.view.decor.vents, this.view.decor.puddles);
    for (const d of this.debris) this.scene.remove(d.o);
    this.debris = []; this.alarm = 0;
    this.scene.fog = new THREE.FogExp2(new THREE.Color(...z.zone.fog), z.zone.fogDensity);
    this.scene.background = new THREE.Color(...z.zone.fog).multiplyScalar(0.4);
    const climb = n / 6; // 0 at the docks .. 1 at the Crown
    this.amb.color.setRGB(...z.zone.ambient); this.amb.intensity = 0.62 + climb * 0.4;
    this.key.color.setRGB(...z.zone.keyLight); this.key.intensity = 0.75 + climb * 0.5; this.keyBase = this.key.intensity;
    this.bgBase.copy(this.scene.background as THREE.Color); this.smoulders = []; this.flash = -1; this.boltT = 4 + Math.random() * 6;
    { const zk = z.zone.key, pud = this.view.decor.puddles;
      this.fx.wetAt = (x, zz) => Math.max(zk === 'docks' ? 0.8 : zk === 'transit' ? 0.3 : 0, pud.some(q => Math.hypot(q.x - x, q.z - zz) < q.r + 0.5) ? 1 : 0); }
    this.lampK = 1.15 - climb * 0.3;
    Object.assign(this.p, { x: this.level.start.x, z: this.level.start.z, vx: 0, vz: 0, roll: 0, rollCd: 0, inv: 1.5, dead: 0, aimYaw: Math.PI, moveYaw: Math.PI });
    this.m = mods(this.prog); this.p.maxHp = this.m.maxHp;
    if (!keepHp) this.p.hp = this.p.maxHp; else this.p.hp = Math.min(this.p.maxHp, this.p.hp + 40);
    this.leaving = false; this.liftT = 0;
    this.flowField = null;
    this.placeHero(); this.hfx.reset();
    heroLight.dissolve.value = 0; if (this.hero.model?.gun) this.hero.model.gun.visible = true;
    this.hero.gun.visible = true; if (this.floorGun) { this.scene.remove(this.floorGun.o); this.floorGun = null; } this.p.wake = 0;
    // (the lift pad he arrives on, and wakes up on after a fall, is built by the level view: render/liftfx.ts)
    for (const o of this.hiddenInk) o.visible = true; this.hiddenInk = [];
    this.beam = ''; this.beamZoom = 0; this.setBeam(0); this.beamFx.hide();
    if (keepHp) this.startBeam('in', this.p.x, this.p.z);   // he came up by the lift: he is put back together on this deck's pad
    this.layCables();
    // turrets placed in the bigger fight rooms (later floors)
    const lines = FLOOR_RADIO[n] ?? [`${z.zone.name}, deck ${z.local + 1}. Clear each room; the doors open when it is quiet.`];
    this.ev.banner(`FLOOR ${n + 1}`, z.boss ? 'THE CROWN — WARDEN CORE' : z.zone.name);
    setTimeout(() => this.ev.radio(lines), 1200);
  }

  // ------------------------------------------------------------------ main step
  update(dt: number, inp: PlayerInput) {
    const raw = dt;
    // 0.6.0 (idea 1): a beat of hit-stop on kills, so they land
    if (this.hitstop > 0) { this.hitstop -= raw; dt *= 0.06; }
    if (this.slow > 0) { this.slow -= raw; dt *= 0.35; }
    this.warns = [];
    if (this.ink) { this.ink.t += raw; if (this.ink.t >= this.ink.life) this.ink = null; }
    for (let i = this.callouts.length - 1; i >= 0; i--) { this.callouts[i].t -= raw; if (this.callouts[i].t <= 0) this.callouts.splice(i, 1); }
    this.time += dt;
    this.updatePlayer(dt, inp);
    this.updateRooms(dt);
    this.updateSpawns(dt);
    this.aimLines = [];
    this.updateFoes(this.p.slip > 0 ? dt * 0.35 : dt);
    this.drawLasers();
    this.updateRounds(dt);
    this.updateCables(dt);
    this.updatePickups(dt);
    this.arsenal.update(dt);
    this.alarm += ((this.waveRoom ? 1 : 0) - this.alarm) * Math.min(1, dt * 3);
    this.updateLights();
    this.view.update(dt, this.time, this.alarm);
    this.updateDebris(dt);
    if (this.chainT > 0) { this.chainT -= dt; if (this.chainT <= 0) this.chain = 0; }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    // draw
    const p0 = this.p;
    const spawnFx = this.spawns.map(s => ({ x: s.x, z: s.z, k: 1 - s.t / 0.9, col: s.champion ? 0xffd040 : 0xff6a2a }));
    this.fx.draw(dt, this.cam, this.rounds, this.myRounds, spawnFx);
    if (p0.marked > 0) this.warns.push({ kind: 'ring', x: p0.x, z: p0.z, r: 1.0, k: 0.9, col: 0xff3020 });
    this.warn.draw(this.warns, this.time);
    this.updateHeatArc();
    this.updateSound(raw);
    this.updateVfx(dt, raw);
    const p = this.p;
    let laser = 0; while (laser < 9 && !this.level.blocksShot(p.x + Math.sin(p.shotYaw) * laser, p.z + Math.cos(p.shotYaw) * laser)) laser += 0.5;
    this.hfx.update(dt, this.time, p, Math.hypot(p.vx, p.vz), Math.max(0, laser - 0.8), this.hero.root.visible);
    if (this.beam) this.hfx.ring.visible = this.hfx.arrow.visible = this.hfx.laser.visible = false;   // no aim marks while the lift has him
    this.amb2.update(dt, this.time, this.cam, p.x, p.z, p.roll > 0 ? 0 : Math.hypot(p.vx, p.vz), p.moveYaw);
    // the key light (and its shadow box) follows the hero
    if (this.flash < 0) this.key.position.set(p.x - 6, 20, p.z + 8);
    this.key.target.position.set(p.x, 0, p.z);
    // low health: the jacket sparks and smokes
    if (p.dead === 0 && p.hp < p.maxHp * 0.3 && Math.random() < dt * 6) { this.fx.sparksAt(p.x, 1.4, p.z, 2, 0xffa040, 3); if (Math.random() < 0.4) this.fx.puff(p.x, 1.6, p.z, 0.5); }
    this.updateFlashes(dt);
    this.stageHero(dt);
    heroFx.rim.value = this.alarm * 0.25 + 0.32 + (this.hfx.surgeT > 0 ? 1.2 : 0) + (p.hp < p.maxHp * 0.3 ? Math.max(0, Math.sin(this.time * 9)) * 0.6 : 0);
  }
  lampK = 1;

  private updateDebris(dt: number) {
    while (this.debris.length > 70) { const d = this.debris.shift()!; this.scene.remove(d.o); }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]; d.life -= dt;
      d.vy -= 18 * dt; d.o.position.x += d.vx * dt; d.o.position.y += d.vy * dt; d.o.position.z += d.vz * dt;
      if (d.o.position.y < 0.15) { d.o.position.y = 0.15; d.vy *= -0.3; d.vx *= 0.55; d.vz *= 0.55; d.sx *= 0.5; d.sz *= 0.5; if (Math.abs(d.vy) < 1) { d.vy = 0; d.vx *= 0.8; d.vz *= 0.8; d.sx *= 0.3; d.sz *= 0.3; } }
      d.o.rotation.x += d.sx * dt; d.o.rotation.z += d.sz * dt;
      if (d.life < 0.4) d.o.scale.multiplyScalar(1 - dt * 5);
      if (d.life <= 0) { this.scene.remove(d.o); this.debris.splice(i, 1); }
    }
  }
  cam!: THREE.Camera;

  // ------------------------------------------------------------------ player
  moveCircle(x: number, z: number, dx: number, dz: number, r: number): [number, number] {
    const lv = this.level;
    // 0.11.0: the lift station's parts stop him too. Anything already inside one (a foe that spawned there) may
    // still move, so nothing is ever stuck.
    const inside = lv.blockers.length > 0 && lv.blocked(x, z, r);
    const test = (px: number, pz: number) => {
      for (let a = 0; a < 8; a++) { const ang = (a / 8) * Math.PI * 2; if (lv.solid(px + Math.cos(ang) * r, pz + Math.sin(ang) * r)) return true; }
      if (!inside && lv.blockers.length > 0 && lv.blocked(px, pz, r)) return true;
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
    if (p.dead > 0) {
      const was = p.dead; p.dead += dt; this.dyingT += dt;
      const fall = Math.min(1, p.dead / 1.15);
      poseBiped(this.hero, this.time, 0, p.aimYaw, p.moveYaw, { down: fall }); this.placeHero();
      this.updateFloorGun(dt);
      // knees, then shoulder on the deck
      for (const [at, v] of [[0.45, 0.6], [1.0, 1]] as const) if (was < at && p.dead >= at) { audio.play('thud', v, 0.8); this.fx.puff(p.x, 0.2, p.z, 0.6 * v); this.shake = Math.max(this.shake, 0.2 * v); }
      if (p.dead > 2.6) { this.ev.dead(); p.dead = -1; }
      return;
    }
    if (p.dead < 0) return;
    if (p.wake > 0) { this.updateWake(dt); return; }
    if (this.beam) { this.updateBeam(dt); return; }
    p.inv = Math.max(0, p.inv - dt); p.rollCd = Math.max(0, p.rollCd - dt); p.fireCd -= dt; p.pulseCd = Math.max(0, p.pulseCd - dt); p.recoil = Math.max(0, p.recoil - dt * 8); p.hurtT = Math.max(0, p.hurtT - dt);
    if (p.powerT > 0) { p.powerT -= dt; if (p.powerT <= 0) { p.power = ''; p.rail = 0; } }
    p.meleeCd = Math.max(0, p.meleeCd - dt); p.meleeT = Math.max(0, p.meleeT - dt); p.focus = Math.max(0, p.focus - dt); p.cooled = Math.max(0, p.cooled - dt); p.marked = Math.max(0, p.marked - dt);
    this.updateBuffs(dt);
    const ml = Math.hypot(inp.mx, inp.mz);
    this.lastInp = inp;
    const ay = this.aimFrom(inp); if (ay !== null) p.aimYaw = ay;
    if (ml > 0.15) p.moveYaw = Math.atan2(inp.mx, inp.mz);
    // roll
    if (inp.roll && p.roll <= 0 && p.rollCd <= 0) {
      const dx = ml > 0.15 ? inp.mx / ml : Math.sin(p.aimYaw), dz = ml > 0.15 ? inp.mz / ml : Math.cos(p.aimYaw);
      p.roll = 0.36; p.rx = dx; p.rz = dz; p.rollCd = 0.62 * this.m.roll; p.moveYaw = Math.atan2(dx, dz); p.dodged = false;
      if (this.zone.key === 'docks') this.fx.spray(p.x, p.z, 10, 0.9);
      audio.play('roll');
      if (p.echo > 0) this.dropEcho(p.x, p.z);
    }
    // 0.9.0: swap between the carbine and the heavy weapon
    if (inp.swap && !p.swapHeld) {
      const ar = this.arsenal;
      if (!ar.id) this.say('NO HEAVY WEAPON · BUY ONE IN THE ARMOURY', '#ffa060', p.x, p.z, 1.2);
      else if (!p.useHeavy && ar.ammo <= 0) this.say(`${WEAPONS[ar.id].unit} EMPTY`, '#ffa060');
      else { p.useHeavy = !p.useHeavy; this.say(p.useHeavy ? WEAPONS[ar.id].name : 'RIFLE', p.useHeavy ? '#bff4ff' : '#ffd060', p.x, p.z, 0.4); audio.play('clack', 1, 0.7); audio.play('servo', 0.3, 1.4); }
    }
    p.swapHeld = inp.swap;
    // 0.10.0 (VFX idea 1): the weapon in his hands follows the slot, with a quick flip and a flash on the change
    { const want = this.arsenal.active ? this.arsenal.id : '';
      if (want !== this.heldShown && this.swapT <= 0) { this.swapT = SWAP_T; this.swapTo = want; }
      if (this.swapT > 0) {
        this.swapT = Math.max(0, this.swapT - dt); const k = 1 - this.swapT / SWAP_T;
        this.hero.gunSpin = -(1 - (1 - k) * (1 - k)) * Math.PI * 2;
        if (k >= 0.5 && this.heldShown !== this.swapTo) {
          this.heldShown = this.swapTo; setHeavy(this.hero, this.swapTo);
          const m = this.hero.muzzle.getWorldPosition(_m), col = this.swapTo ? WEAPONS[this.swapTo as WeaponId].col : 0xffd060;
          this.fx.sparksAt(m.x, m.y, m.z, 8, col, 4); this.fx.ring(p.x, p.z, 1.1, col, 0.22); this.flashAt(p.x, p.z, col, 6);
          audio.play('clack', 0.8, 1.2); audio.play('tick', 0.6, 1.6);
        }
        if (this.swapT <= 0) this.hero.gunSpin = 0;
      } }
    let vx: number, vz: number;
    if (p.roll > 0) { p.roll -= dt; vx = p.rx * 13; vz = p.rz * 13; }
    else if (this.arsenal.dash > 0) { vx = this.arsenal.dashX * 16; vz = this.arsenal.dashZ * 16; }
    else { const sp = 6.4 * this.m.speed; p.vx += (inp.mx * sp - p.vx) * Math.min(1, dt * 14); p.vz += (inp.mz * sp - p.vz) * Math.min(1, dt * 14); vx = p.vx; vz = p.vz; }
    [p.x, p.z] = this.moveCircle(p.x, p.z, vx * dt, vz * dt, 0.42);
    if (inp.pulse && p.pulseCd <= 0) this.pulse();
    p.pulseMax = (p.overclock > 0 ? 7 / 3 : 7) * this.m.pulse; if (p.pulseCd > p.pulseMax) p.pulseCd = p.pulseMax;
    if (inp.surge && p.surge >= 100) this.surge();
    const speed = p.roll > 0 ? 0 : Math.hypot(vx, vz);
    const swing = p.meleeT > 0 ? 1 - p.meleeT / MELEE_T : 0;
    // 0.14.0: the rifle sits in his shoulder and kicks back on each shot; he braces when he fires standing still
    const rifle = p.useHeavy ? 0 : 1;
    this.fireK += ((p.firing && rifle ? 1 : 0) - this.fireK) * Math.min(1, dt * 9);
    this.hero.kick = p.recoil * (rifle ? 0.075 : 0.03); this.hero.foreGrip = rifle ? 0.46 : 0.3;
    poseBiped(this.hero, Math.floor(this.time * CEL_FPS) / CEL_FPS, speed, swing > 0 ? p.meleeYaw : p.aimYaw, p.moveYaw, { roll: p.roll > 0 ? p.roll / 0.36 : 0, recoil: p.recoil, hurt: Math.max(0, p.hurtT - 0.4) / 0.3, shot: swing > 0 ? undefined : p.shotYaw, melee: swing, rifle, firing: this.fireK });
    // 0.11.0: the gun in his hands heats up as it fires (muzzle rings and fins glow, then cool) and its round counter
    // runs from green to red
    if (p.recoil > this.lastRecoil + 0.01) this.gunHeat = Math.min(1, this.gunHeat + 0.05 + 0.06 * p.recoil);
    else if (p.recoil > 0.3) this.gunHeat = Math.min(1, this.gunHeat + dt * 0.6);
    this.gunHeat = Math.max(0, this.gunHeat - dt * 0.3); this.lastRecoil = p.recoil;
    { const wd = this.heldShown ? WEAPONS[this.heldShown as WeaponId] : undefined; gunGlow(this.hero, this.gunHeat, wd ? this.arsenal.ammo / wd.max : -1, this.time); }
    this.placeHero();
    // fire: after the pose, so the shot leaves this frame's muzzle along this frame's aim
    { const m = this.hero.muzzle.getWorldPosition(_m); this.gunY = m.y; p.shotYaw = this.shotYaw(m); }
    // 0.6.0 (idea 7): firing with a machine right on top of him swings the carbine's stock instead
    const heavy = this.arsenal.active;
    if (heavy) this.arsenal.fire(dt, inp.fire && this.swapT <= 0, this.aimDist(inp));
    else if (inp.fire && p.roll <= 0 && p.meleeCd <= 0 && p.meleeT <= 0) { const t = this.meleeTarget(); if (t) this.melee(t); }
    if (heavy) { /* the heavy weapon fired above */ }
    else if (p.power === 'rail') {
      if (inp.fire && p.roll <= 0) { p.rail += dt; if (p.rail >= 0.7) this.fireRail(); }
      else p.rail = Math.max(0, p.rail - dt * 2);
    } else if (inp.fire && p.roll <= 0 && p.fireCd <= 0 && p.hot <= 0 && p.meleeT <= 0 && this.swapT <= 0) this.fire();
    // 0.6.0 (idea 4): the carbine heats as it fires; let go in the marked band for an instant cool-down
    const firing = inp.fire && p.roll <= 0 && p.power !== 'rail' && !heavy;
    if (p.hot > 0) {
      p.hot -= dt; p.heat = Math.max(0, p.heat - dt * 0.85);
      if (Math.random() < dt * 16) { const m = this.hero.muzzle.getWorldPosition(_m); this.fx.puff(m.x, m.y + 0.1, m.z, 0.35); }
      if (p.hot <= 0) { p.heat = Math.min(p.heat, 0.2); audio.play('tick', 0.8); }
    } else if (!firing) p.heat = Math.max(0, p.heat - dt * 0.55);
    if (p.firing && !firing && p.hot <= 0 && p.heat >= COOL_LO && p.heat <= COOL_HI) {
      p.heat = 0; p.cooled = 2.2;
      this.say('COOLED', '#7fe8ff'); this.fx.ring(p.x, p.z, 1.6, 0x80e8ff, 0.3); audio.play('cool'); audio.play('hiss', 0.35, 1.6);
    }
    p.firing = firing;
    // 0.8.0 sound (idea 2): the carbine whines as it heats; (8) footsteps by surface; (9) heartbeat and breath when low
    audio.tone('whine', p.hot > 0 ? 0 : Math.max(0, p.heat - 0.4) * (firing ? 0.11 : 0.05), 500 + 1500 * p.heat);
    const stride = Math.hypot(vx, vz);
    if (p.roll <= 0 && stride > 2) {
      this.stepT -= dt * stride / 6.4;
      if (this.stepT <= 0) {
        this.stepT = 0.31; const k = this.zone.key, r2 = 0.9 + Math.random() * 0.2, pan = (Math.random() - 0.5) * 0.2;
        if (k === 'docks') { audio.play('stepWet', 1, r2, pan); audio.play('step', 0.6, r2, pan); }
        else if (k === 'servers') { audio.play('stepMetal', 1, r2, pan); audio.play('step', 0.4, r2, pan); }
        else audio.play('step', 1, r2, pan);
      }
    }
    const hpK = p.hp / p.maxHp;
    if (hpK < 0.35) {
      this.heartT -= dt;
      if (this.heartT <= 0) { this.heartT = 0.5 + hpK * 1.6; audio.play('heart', 0.6 + (0.35 - hpK) * 1.6); }
      this.breathT -= dt;
      if (hpK < 0.25 && this.breathT <= 0) { this.breathT = 2.2 + Math.random() * 0.8; audio.play('breath', 1, 0.95 + Math.random() * 0.1); }
    }
    // blink while invulnerable after a hit
    this.hero.root.visible = !(p.hurtT > 0 && Math.floor(this.time * 20) % 2 === 0);
  }
  /** The carbine falls out of his hands and clatters on the deck. */
  private dropGun(dx: number, dz: number) {
    const g = this.hero.gun; g.updateMatrixWorld(true);
    const o = g.clone(true); g.matrixWorld.decompose(o.position, o.quaternion, o.scale);
    o.traverse(c => { if (!c.visible) c.visible = false; }); this.scene.add(o); g.visible = false;
    this.floorGun = { o, vx: dx * 1.6 + (Math.random() - 0.5), vy: 2.2, vz: dz * 1.6 + (Math.random() - 0.5), spin: 7 };
  }
  private updateFloorGun(dt: number) {
    const f = this.floorGun; if (!f || f.vy === 0 && f.spin === 0) return;
    f.vy -= 14 * dt; f.o.position.x += f.vx * dt; f.o.position.z += f.vz * dt; f.o.position.y += f.vy * dt; f.o.rotateX(f.spin * dt);
    if (f.o.position.y < 0.1) {
      f.o.position.y = 0.1;
      if (Math.abs(f.vy) > 1.5) { f.vy = -f.vy * 0.3; f.vx *= 0.5; f.vz *= 0.5; f.spin *= 0.4; audio.play('clank', 0.7, 1.3); }
      else { f.vy = 0; f.spin = 0; f.vx = f.vz = 0; const yaw = Math.atan2(f.o.getWorldDirection(_v).x, _v.z); f.o.rotation.set(0, yaw, Math.PI / 2); }
    }
  }
  /** 0.10.0 (death idea 7): he comes round on the lift pad: lying on his side, sits up, picks up the carbine, rolls his shoulder. */
  startWake() {
    const p = this.p; p.wake = WAKE_T; p.inv = WAKE_T + 1;
    this.hero.gun.visible = false;
    const o = this.hero.gun.clone(true); this.scene.add(o);
    o.position.set(p.x + Math.cos(p.aimYaw) * 0.8, 0.1, p.z - Math.sin(p.aimYaw) * 0.8); o.rotation.set(0, p.aimYaw + 0.4, Math.PI / 2);
    this.floorGun = { o, vx: 0, vy: 0, vz: 0, spin: 0 };
    this.fx.ring(p.x, p.z, 1.6, 0x60f0e0, 0.6); this.flashAt(p.x, p.z, 0x60f0e0, 10); audio.play('reprint', 0.8);
  }
  private updateWake(dt: number) {
    const p = this.p; p.wake = Math.max(0, p.wake - dt);
    const t = WAKE_T - p.wake;   // 0 .. WAKE_T
    // eyes open (0-0.5 lying still), sit up and kneel (to 1.7), grab the gun (1.3), stand, shoulder roll (2.2-2.9)
    const down = t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 1.4);
    if (t > 1.3 && this.floorGun) { this.scene.remove(this.floorGun.o); this.floorGun = null; this.hero.gun.visible = true; audio.play('clack', 0.9, 0.9); }
    poseBiped(this.hero, this.time, 0, p.aimYaw, p.moveYaw, { down, shrug: t > 2.2 ? Math.min(1, (t - 2.2) / 0.7) : 0 });
    this.placeHero();
    if (Math.random() < dt * 8 && t < 1.2) this.fx.suck(p.x, 0.4, p.z, 1.4, 0x60f0e0, 2);
    if (p.wake <= 0) { this.say('BACK ON THE LINE', '#7fffd0', p.x, p.z, 0.2); }
  }
  /** 0.13.0: the lift takes him apart on its pad ('out') or puts him together on the arrival pad ('in'). */
  startBeam(mode: 'out' | 'in', x: number, z: number) {
    const p = this.p;
    this.beam = mode; this.beamT = 0; this.beamAt = { x, z }; this.beamFrom = { x: p.x, z: p.z };
    p.vx = p.vz = 0; p.roll = 0; p.inv = 9; p.hurtT = 0;
    if (mode === 'out') { audio.play('beamOut'); this.fx.ring(x, z, 1.9, BEAM_COL, 0.5); this.flashAt(x, z, BEAM_COL, 7); }
    else { this.beamZoom = 1; this.setBeam(1); }   // its sound and flash wait until the black has lifted
  }
  /** How much of him has gone (0 all there .. 1 nothing), and what goes with him: outline, shadows. */
  private setBeam(b: number) {
    heroLight.beam.value = b; heroLight.beamT.value = this.time;
    // the black outline goes first (through the gaps it would show as black) and comes back last
    if (b > 0.04 && !this.hiddenInk.length) this.hero.root.traverse(o => { if (o.userData.ink && !o.userData.flat && o.visible) { o.visible = false; this.hiddenInk.push(o); } });
    else if (b <= 0.04 && this.hiddenInk.length) { for (const o of this.hiddenInk) o.visible = true; this.hiddenInk = []; }
    const solid = b < 0.5;
    this.beamHid = !solid; this.heroShadow.visible = solid;
    for (const m of this.beamCast) m.castShadow = solid;
    this.hero.root.visible = b < 0.999;
  }
  private updateBeam(dt: number) {
    const p = this.p, a = this.beamAt, was = this.beamT; this.beamT += dt; const t = this.beamT;
    const sm = (x0: number, x1: number, x: number) => { const k = Math.min(1, Math.max(0, (x - x0) / (x1 - x0))); return k * k * (3 - 2 * k); };
    let b = 1, k = 0, gather = 0, speed = 0;
    if (this.beam === 'out') {
      // to 0.4 s he steps to the middle of the pad and the column comes up round him; 0.4 to 1.5 he breaks up into
      // light; to 1.9 the column closes to a line and goes out. Then the pad stands empty and the screen fades.
      const e = sm(0, 0.4, t);
      p.x = this.beamFrom.x + (a.x - this.beamFrom.x) * e; p.z = this.beamFrom.z + (a.z - this.beamFrom.z) * e;
      speed = e < 1 ? Math.hypot(a.x - this.beamFrom.x, a.z - this.beamFrom.z) * 2.5 : 0;
      b = sm(0.4, 1.5, t); k = sm(0.05, 0.45, t) * (1 - sm(1.55, BEAM_OUT, t)); gather = sm(1.25, 1.8, t);
      this.beamZoom = sm(0, 0.9, t);
      if (Math.random() < dt * 14 && t > 0.4 && t < 1.5) this.fx.sparksAt(a.x + (Math.random() - 0.5) * 0.7, 0.4 + Math.random() * 1.5, a.z + (Math.random() - 0.5) * 0.7, 1, BEAM_COL, 2.5);
      if (was < 1.5 && t >= 1.5) { this.flashAt(a.x, a.z, 0xc8fff4, 9); this.fx.ring(a.x, a.z, 1.3, 0xc8fff4, 0.3); }
      if (t >= BEAM_OUT) { this.beam = 'gone'; this.ev.floorDone(); }
    } else if (this.beam === 'in') {
      // the black lifts first (0.4 s): a line of light on the pad opens into the column, and he fills in from light
      const t0 = 0.4;
      if (was < t0 && t >= t0) { audio.play('beamIn'); this.flashAt(a.x, a.z, BEAM_COL, 7); this.fx.ring(a.x, a.z, 1.3, 0xc8fff4, 0.3); }
      k = sm(t0, t0 + 0.25, t) * (1 - sm(BEAM_IN - 0.3, BEAM_IN, t)); gather = 1 - sm(t0, t0 + 0.45, t);
      b = 1 - sm(t0 + 0.2, BEAM_IN - 0.3, t);
      this.beamZoom = 1 - sm(t0 + 0.3, BEAM_IN + 0.2, t);
      if (Math.random() < dt * 14 && t > t0 + 0.2 && t < BEAM_IN - 0.3) this.fx.sparksAt(a.x + (Math.random() - 0.5) * 0.7, 0.4 + Math.random() * 1.5, a.z + (Math.random() - 0.5) * 0.7, 1, BEAM_COL, 2.5);
      if (t >= BEAM_IN) { this.beam = ''; b = 0; k = 0; this.beamZoom = 0; p.inv = 1.2; this.fx.ring(a.x, a.z, 1.8, BEAM_COL, 0.45); }
    }
    this.setBeam(b);
    this.beamFx.draw(a.x, a.z, this.time, k, gather, this.beam === 'in' ? -1 : 1);
    poseBiped(this.hero, this.time, speed, p.aimYaw, p.moveYaw, {}); this.placeHero();
  }
  private placeHero() { this.hero.root.position.set(this.p.x, 0, this.p.z); this.heroShadow.position.set(this.p.x, 0.04, this.p.z); this.heroContact.position.set(this.p.x, 0.045, this.p.z); this.heroContact.visible = this.heroShadow.visible && this.p.roll <= 0; }

  // ---------------------------------------------------------------- aim
  private lastInp: PlayerInput | null = null;
  private gunY = 1.7;
  /** A screen point to the flat plane at height gy (null if the ray misses it). */
  private screenToPlane(x: number, y: number, gy: number): { x: number; z: number } | null {
    const c = this.cam; if (!c) return null;
    const v = _v.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1, 0.5).unproject(c);
    const d = v.sub(c.position).normalize();
    if (d.y > -1e-4) return null;
    const t = (gy - c.position.y) / d.y;
    return { x: c.position.x + d.x * t, z: c.position.z + d.z * t };
  }
  /** World point to screen pixels. */
  private toScreen(x: number, y: number, z: number): [number, number] {
    const v = _v.set(x, y, z).project(this.cam);
    return [((v.x + 1) / 2) * window.innerWidth, ((1 - v.y) / 2) * window.innerHeight];
  }
  /** The body's aim from the input. Sticks and arrow keys are screen directions and go through the camera,
   *  so the hero faces the way the stick points on screen at every angle; the mouse gives a point to face. */
  private aimFrom(inp: PlayerInput): number | null {
    const p = this.p;
    if (inp.aimMode !== 'p' && Math.hypot(inp.ax, inp.az) <= 0.2) return null;
    if (inp.aimMode === 'w' || !this.cam) return Math.atan2(inp.ax, inp.az);
    let sx: number, sy: number;
    if (inp.aimMode === 'p') { sx = inp.px; sy = inp.py; }
    else { const l = Math.hypot(inp.ax, inp.az); [sx, sy] = this.toScreen(p.x, this.gunY, p.z); sx += (inp.ax / l) * 300; sy += (inp.az / l) * 300; }
    const hit = this.screenToPlane(sx, sy, this.gunY);
    if (!hit) return Math.atan2(inp.ax, inp.az);
    const dx = hit.x - p.x, dz = hit.z - p.z;
    return Math.hypot(dx, dz) < 0.05 ? null : Math.atan2(dx, dz);
  }
  /** The shot's own heading from the muzzle: on screen the round runs exactly the way the stick points,
   *  or straight through the cursor. Falls back to the body's aim when the target is too close to the gun. */
  /** How far ahead to lob a charge: to the cursor with the mouse, else 7.5 m. */
  private aimDist(inp: PlayerInput): number {
    if (inp.aimMode === 'p') { const h = this.screenToPlane(inp.px, inp.py, 0); if (h) return Math.hypot(h.x - this.p.x, h.z - this.p.z); }
    return 7.5;
  }
  private shotYaw(m: THREE.Vector3): number {
    const p = this.p, inp = this.lastInp;
    if (!this.cam || !inp || inp.aimMode === 'w') return p.aimYaw;
    let hit: { x: number; z: number } | null;
    if (inp.aimMode === 'p') {
      hit = this.screenToPlane(inp.px, inp.py, m.y);
      if (!hit || Math.hypot(hit.x - p.x, hit.z - p.z) < Math.hypot(m.x - p.x, m.z - p.z) + 0.8) return p.aimYaw;
    } else {
      const l = Math.hypot(inp.ax, inp.az); if (l <= 0.2) return p.aimYaw;
      const [sx, sy] = this.toScreen(m.x, m.y, m.z);
      hit = this.screenToPlane(sx + (inp.ax / l) * 300, sy + (inp.az / l) * 300, m.y);
      if (!hit) return p.aimYaw;
    }
    const y = Math.atan2(hit.x - m.x, hit.z - m.z);
    return Math.abs(angDiff(y, p.aimYaw)) < 0.7 ? y : p.aimYaw;
  }

  private fire() {
    const p = this.p;
    // 0.14.0: the rifle fires faster with lighter bullets, so they leave as a stream (the same damage and heat a second)
    const rate = p.power === 'rapid' ? 0.05 : 0.08;
    p.fireCd = rate; p.recoil = 1;
    p.heat += p.power === 'rapid' ? 0.0123 : p.power === 'spread' ? 0.021 : 0.0167;
    if (p.heat >= 1) { p.heat = 1; p.hot = 1.1; this.say('OVERHEAT', '#ffa060'); audio.play('hiss'); audio.play('clank', 0.5, 0.6); }
    const boost = (p.focus > 0 ? 1.6 : 1) * (p.cooled > 0 ? 1.3 : 1);
    const m = new THREE.Vector3(); this.hero.muzzle.getWorldPosition(m);
    const angs = p.power === 'spread' ? [-0.18, 0, 0.18] : [(Math.random() - 0.5) * 0.04];
    for (const a of angs) {
      const yaw = p.shotYaw + a, s = BULLET_SPEED;   // 0.14.0: rifle bullets, a little faster than the old bolts (same reach)
      const pw = p.power;
      // rounds carry the hero's own speed, so on screen (the camera rides with the hero) they run straight along the aim
      const cvx = p.roll > 0 ? 0 : p.vx, cvz = p.roll > 0 ? 0 : p.vz;
      this.myRounds.push({ x: m.x, z: m.z, y: m.y, vx: Math.sin(yaw) * s + cvx, vz: Math.cos(yaw) * s + cvz, r: 0.18, dmg: (pw === 'pierce' ? 10 : 7) * boost, life: (pw === 'ricochet' ? 1.1 : pw === 'homing' ? 1.0 : 0.7) * (40 / BULLET_SPEED), bul: true,
        col: boost > 1 ? 0xfff0c0 : pw === 'pierce' ? 0x80f0ff : pw === 'ricochet' ? 0xffa040 : pw === 'arc' ? 0xb0a0ff : pw === 'homing' ? 0x80ffa0 : 0xfff0b4, pierce: pw === 'pierce' ? 4 : 0, big: pw === 'pierce',
        bounce: pw === 'ricochet' ? 2 : 0, arc: pw === 'arc', home: pw === 'homing' });
    }
    this.fx.shellBack = 0.78; this.fx.muzzle(m.x, m.y, m.z, 0xffd060, p.shotYaw); this.fx.shellBack = 0.35;   // brass leaves at the port, not the muzzle
    // 0.8.0 (VFX idea 5): each power-up fires with its own look
    if (p.power === 'spread') this.fx.fan(m.x, m.y, m.z, p.shotYaw);
    else if (p.power === 'pierce') this.fx.ricochet(m.x, m.y, m.z, Math.sin(p.shotYaw), Math.cos(p.shotYaw), 2, 0x80f0ff, 12);
    // 0.8.0 sound (ideas 1 and 8): crack + bolt clack ringing in the zone's room, then brass tinkling on the deck
    audio.play(p.power === 'pierce' ? 'shotBig' : 'shot', 0.82);
    audio.play('clack', p.power === 'rapid' ? 0.6 : 1, 0.92 + Math.random() * 0.16);
    if (Math.random() < 0.28) audio.play('shells', 0.45, 0.9 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4, { delay: 0.22 + Math.random() * 0.12, verb: 0.1 });
  }

  /** Rail Charge: a held charge lets go as one beam through everything in a line. */
  private fireRail() {
    const p = this.p; p.rail = 0; p.recoil = 1.6; this.shake = Math.max(this.shake, 0.55);
    const m = new THREE.Vector3(); this.hero.muzzle.getWorldPosition(m);
    const dx = Math.sin(p.shotYaw), dz = Math.cos(p.shotYaw);
    let len = 0; while (len < 30 && !this.level.blocksShot(m.x + dx * len, m.z + dz * len)) len += 0.25;
    for (const f of this.foes) {
      if (f.dead || f.enter > 0) continue;
      const rx = f.x - m.x, rz = f.z - m.z, along = rx * dx + rz * dz;
      if (along < 0 || along > len + f.r) continue;
      if (Math.abs(rx * dz - rz * dx) < f.r + 0.5) { this.damage(f, 70, dx, dz); this.fx.hit(f.x, 1.1, f.z, 0xe8f8ff); }
    }
    const ex = m.x + dx * len, ez = m.z + dz * len;
    this.fx.bolt(m.x, m.y, m.z, ex, m.y, ez); this.fx.bolt(m.x, m.y, m.z, ex, m.y, ez);
    this.fx.sparksAt(ex, 1.1, ez, 10, 0xe8f8ff, 6); this.fx.muzzle(m.x, m.y, m.z);
    this.amb2.mark(0, ex, ez, 1.2);
    // 0.8.0 (VFX idea 5): the air along the beam bends for a moment
    for (let k = 1; k <= 3; k++) this.fx.waves.push({ x: m.x + dx * len * k / 4, z: m.z + dz * len * k / 4, t: 0, life: 0.5, size: 1.4, shim: true });
    this.fx.waves.push({ x: m.x + dx * 0.8, z: m.z + dz * 0.8, t: 0, life: 0.3, size: 2.4, shim: false });
    this.split = Math.max(this.split, 0.5);
    audio.play('rail');
  }

  /** Buff timers, the drone, the shield bubble and echo bombs. */
  private updateBuffs(dt: number) {
    const p = this.p;
    for (const k of ['drone', 'slip', 'overclock', 'magnet', 'echo'] as const) if (p[k] > 0) { p[k] = Math.max(0, p[k] - dt); if (p[k] === 0) this.ev.banner(POWERS[k].name + ' OFF', ''); }
    // drone buddy: orbits and fires at the nearest foe
    if (p.drone > 0) {
      if (!this.droneObj) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.26), toon(0x40f0d0, 0x106050)); body.scale.y = 0.6; g.add(body);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 6, 20), new THREE.MeshBasicMaterial({ color: 0x80fff0 })); ring.rotation.x = Math.PI / 2; g.add(ring);
        this.droneObj = g; this.scene.add(g);
      }
      const a = this.time * 2.4;
      this.droneObj.position.set(p.x + Math.sin(a) * 1.5, 2.1 + Math.sin(this.time * 5) * 0.15, p.z + Math.cos(a) * 1.5);
      this.droneObj.rotation.y += dt * 6;
      this.droneCd -= dt;
      if (this.droneCd <= 0) {
        const o = this.droneObj.position;
        let best: Foe | null = null, bd = 12;
        for (const f of this.foes) { if (f.dead || f.enter > 0) continue; const d = Math.hypot(f.x - o.x, f.z - o.z); if (d < bd) { bd = d; best = f; } }
        if (best) {
          const l = bd || 1, s = 30;
          this.myRounds.push({ x: o.x, z: o.z, y: o.y, vx: ((best.x - o.x) / l) * s, vz: ((best.z - o.z) / l) * s, r: 0.15, dmg: 6, life: 0.6, col: 0x60fff0, pierce: 0, big: false });
          audio.play('shot', 0.35, 1.5); this.droneCd = 0.3;
        } else this.droneCd = 0.15;
      }
    } else if (this.droneObj) { this.fx.sparksAt(this.droneObj.position.x, 2, this.droneObj.position.z, 6, 0x40f0d0, 3); this.scene.remove(this.droneObj); this.droneObj = null; }
    // shield bubble
    if (p.shield > 0) {
      if (!this.shieldObj) {
        this.shieldObj = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 16), new THREE.MeshBasicMaterial({ color: 0x60b0ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
        this.scene.add(this.shieldObj);
      }
      this.shieldObj.position.set(p.x, 1.05, p.z);
      (this.shieldObj.material as THREE.MeshBasicMaterial).opacity = 0.1 + p.shield * 0.05 + Math.sin(this.time * 6) * 0.03;
      this.shieldObj.scale.setScalar(1 + Math.sin(this.time * 4) * 0.03);
    } else if (this.shieldObj) { this.scene.remove(this.shieldObj); this.shieldObj = null; }
    // echo bombs go off after a beat
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      const e = this.echoes[i]; e.t -= dt;
      e.obj.scale.setScalar(1 + (0.5 - e.t) * 0.6);
      if (e.t <= 0) {
        this.scene.remove(e.obj); this.echoes.splice(i, 1);
        this.fx.explode(e.x, e.z, 0.9); this.fx.ring(e.x, e.z, 3.2, 0xd8f0ff, 0.4); audio.play('echo'); audio.play('boom', 0.35, 1.3);
        for (const f of this.foes) if (!f.dead && f.enter <= 0 && Math.hypot(f.x - e.x, f.z - e.z) < 3 + f.r) this.damage(f, 45, 0, 0);
        this.amb2.mark(0, e.x, e.z, 2.6);
      }
    }
  }
  private dropEcho(x: number, z: number) {
    const ghost = makeHero(new THREE.MeshBasicMaterial({ color: 0xc8e8ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    poseBiped(ghost, this.time, 6, this.p.aimYaw, this.p.moveYaw, {});
    ghost.root.position.set(x, 0, z); ghost.root.scale.setScalar(HERO_SCALE);
    this.scene.add(ghost.root);
    this.echoes.push({ x, z, t: 0.5, obj: ghost.root });
  }
  private shieldBurst() {
    const p = this.p;
    this.fx.ring(p.x, p.z, 4, 0x60b0ff, 0.5); this.fx.ring(p.x, p.z, 2.2, 0xffffff, 0.3); audio.play('pulse', 0.9, 0.7);
    for (const f of this.foes) if (!f.dead && f.enter <= 0 && Math.hypot(f.x - p.x, f.z - p.z) < 4 + f.r) { const d = Math.hypot(f.x - p.x, f.z - p.z) || 1; this.damage(f, 40, (f.x - p.x) / d, (f.z - p.z) / d); }
    this.rounds = this.rounds.filter(b => Math.hypot(b.x - p.x, b.z - p.z) > 4);
  }

  private pulse() {
    const p = this.p;
    p.pulseCd = p.pulseMax;
    audio.play('pulse');
    this.hfx.pulse();
    this.fx.ring(p.x, p.z, 6.5, 0x80f0ff, 0.45);
    this.fx.ring(p.x, p.z, 3.5, 0xffffff, 0.3);
    // 0.8.0 (VFX idea 6): the Pulse ripples the picture outward as it goes
    this.fx.waves.push({ x: p.x, z: p.z, t: 0, life: 0.55, size: 7.5, shim: false }); this.fx.waves.push({ x: p.x, z: p.z, t: -0.12, life: 0.6, size: 6, shim: false });
    this.fx.ripple(p.x, p.z, 6.5, 0x80f0ff);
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
    // idea 8: let it go with a chain of five or more for an OVERDRIVE surge (wider, harder, every target goes up)
    const over = this.chain >= 5;
    p.surge = 0; this.slow = over ? 0.9 : 0.6; this.shake = 1;
    audio.play('surge');
    this.hfx.surge(); this.surgeBoltT = 2.4;
    if (!over) this.ink = { col: '#d8ecff', t: 0, life: 0.09, x: p.x, z: p.z, kind: 'light' };
    this.fx.ring(p.x, p.z, 16, 0xffb040, 0.8); this.fx.ring(p.x, p.z, 9, 0xffffff, 0.5);
    for (const b of this.rounds) this.fx.sparksAt(b.x, 1, b.z, 1, 0xffd070, 2);
    this.rounds = [];
    let prev = { x: p.x, z: p.z };
    const targets = this.foes.filter(f => !f.dead && Math.hypot(f.x - p.x, f.z - p.z) < (over ? 24 : 18)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (const f of targets) {
      this.fx.bolt(prev.x, 1.2, prev.z, f.x, 1.1, f.z, 0xffd060);
      this.damage(f, (f.type === 'boss' ? 400 : 160) * (over ? 1.5 : 1), 0, 0);
      if (over) this.fx.explode(f.x, f.z, 0.7);
      prev = f;
    }
    if (over) { this.fx.ring(p.x, p.z, 24, 0xffd060, 0.9); this.hitstop = 0.12; this.ink = { col: '#ff9a30', t: 0, life: 0.45, x: p.x, z: p.z }; }
    this.ev.banner(over ? 'OVERDRIVE SURGE' : 'SURGE', over ? `CHAIN ×${this.chain}` : '');
  }

  hurt(dmg: number, fromX: number, fromZ: number) {
    const p = this.p;
    if (p.dead) return;
    if (p.roll > 0) { this.perfectDodge(fromX, fromZ); return; }
    if (p.inv > 0) return;
    if (p.shield > 0) {
      p.shield--; p.inv = 0.4; audio.play(p.shield <= 0 ? 'shieldBreak' : 'clank', 0.9, p.shield <= 0 ? 1 : 0.6); this.fx.sparksAt(p.x, 1.2, p.z, 10, 0x80c0ff, 5);
      if (p.shield === 0) { this.shieldBurst(); this.ev.banner('SHIELD BROKE', ''); }
      return;
    }
    dmg *= this.m.def; p.hp -= dmg; p.inv = 0.7; p.hurtT = 0.7;
    const d = Math.hypot(p.x - fromX, p.z - fromZ) || 1;
    [p.x, p.z] = this.moveCircle(p.x, p.z, ((p.x - fromX) / d) * 0.6, ((p.z - fromZ) / d) * 0.6, 0.42);
    this.shake = Math.max(this.shake, 0.5);
    audio.play('hurt');
    this.fx.sparksAt(p.x, 1.2, p.z, 8, 0xff4040, 5);
    this.onHurt?.(dmg); this.split = Math.max(this.split, 1);
    if (p.hp <= 0) {
      // 0.10.0 (Philip: "I don't want the hero to explode"; picked 1, 4 and 7): time drops to a crawl, the gun slips
      // out of his hands and he goes down; the radio panics and the signal is lost
      p.hp = 0; p.dead = 0.001; this.dyingT = 0; this.slow = 2.4; this.hitstop = 0.14; this.zoomK = 1; this.split = 1.2;
      audio.play('hurt', 1, 0.7); audio.play('boom', 0.35, 0.6); audio.mood(1, 1);
      this.fx.sparksAt(p.x, 1.4, p.z, 14, 0xff8040, 5);
      this.dropGun(Math.sin(p.aimYaw), Math.cos(p.aimYaw));
      this.ev.radio(DEATH_RADIO);
    }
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
        if (this.waveNo < this.waveTotal) { if (this.waveNo > 0) audio.play('waveSting', 0.7, 1 + this.waveNo * 0.06); this.spawnWave(this.waveRoom); }
        else if (alive === 0) this.clearRoom(this.waveRoom);
      }
      this.status = this.waveRoom ? `LOCKDOWN · WAVE ${this.waveNo}/${this.waveTotal} · ${alive} HOSTILE${alive === 1 ? '' : 'S'}` : '';
    }
    // lift
    if (lv.lift.active && !this.leaving && Math.hypot(p.x - lv.lift.x, p.z - lv.lift.z) < 1.6 && p.dead === 0) {
      this.leaving = true;
      this.startBeam('out', lv.lift.x, lv.lift.z);   // 0.13.0: the floor is done once he has gone (updateBeam)
    }
  }

  private lockdown(r: Room) {
    const lv = this.level;
    if (r.doorIn >= 0) { lv.doors[r.doorIn].open = false; }
    audio.play('door'); audio.play('alarm');
    // 0.8.0 sound (idea 10): drums come in over the zone music while the doors are locked
    if (r.kind !== 'boss') audio.drumsOn(true, this.zone.key === 'transit' ? 124 : this.zone.key === 'servers' ? 100 : 112);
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
        // 0.6.0 (idea 5): every wave mixes shooters with rushers so they work together
        const ranged = (t: FoeType) => t === 'gull' || t === 'picket' || t === 'turret' || t === 'hauler';
        const rangedPool = pool.filter(t => ranged(t as FoeType)) as FoeType[];
        if (!list.some(ranged) && rangedPool.length) list.push(rangedPool[Math.floor(lv.rand() * rangedPool.length)]);
        if (!list.includes('crawler') && pool.includes('crawler') && depth >= 1) list.push('crawler', 'crawler');
        this.waves.push(list);
      }
      // idea 10: the second deck of each zone ends with its foreman
      if (r.kind === 'lift' && z.local === 1) this.miniWave = this.waves.length - 1; else this.miniWave = -1;
    }
    this.waveTotal = this.waves.length;
    if (r.kind !== 'boss') this.ev.banner('LOCKDOWN', `${this.waveTotal} WAVE${this.waveTotal === 1 ? '' : 'S'}`);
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
    if (this.waveNo - 1 === this.miniWave && cells.length) {
      const [x, z] = cells[Math.floor(cells.length / 2)];
      this.spawns.push({ x, z, type: 'hauler', t: 1.6, champion: true, mini: MINI_NAMES[this.zone.key] ?? 'FOREMAN' });
      this.miniWave = -1;
    }
    audio.play('spawn');
  }

  private clearRoom(r: Room) {
    r.cleared = true; this.waveRoom = null; this.status = '';
    if (r.doorOut >= 0) { this.level.doors[r.doorOut].open = true; audio.play('door'); }
    audio.play('clear', 0.8); audio.drumsOn(false); audio.play('waveSting', 1, 1.12);
    if (r.kind === 'lift') { this.level.lift.active = true; this.ev.radio(['Deck is clear. The lift is live: step on the pad.']); this.ev.banner('LIFT LIVE', 'STEP ON THE PAD'); }
    else if (r.kind !== 'boss') { const lines = ['Room clear. Door is open, keep climbing.', 'Clear. Next door is unlocked.', 'Quiet again. Move up.', 'That is all of them. Door open.']; this.ev.radio([lines[Math.floor(Math.random() * lines.length)]]); }
    this.score += 250;
    this.arsenal.spill(this.p.x, this.p.z + 1.5, r.kind === 'lift' ? 35 : 10);
    this.gainXp(r.kind === 'lift' ? 60 : 20);
  }

  private updateSpawns(dt: number) {
    for (let i = this.spawns.length - 1; i >= 0; i--) {
      const s = this.spawns[i]; s.t -= dt;
      if (s.t <= 0) {
        this.spawns.splice(i, 1);
        const f = this.addFoe(s.type, s.x, s.z, this.waveRoom, s.champion, !!s.mini); this.fx.ring(s.x, s.z, 1.6, 0xff6a2a, 0.3);
        this.fx.glitch(s.x, s.z, s.champion ? 0xffd040 : 0xff8a40, 14, s.type === 'hauler' ? 2.6 : 1.6);   // 0.7.0 (idea 10)
        if (s.mini) {
          // idea 10: the deck foreman, a huge gold loader with a name and its own health bar
          f.mini = s.mini; f.hp = f.maxHp = DEFS.hauler.hp * (1 + Math.min(0.6, this.floor * 0.08)) * 6;
          f.rig.root.scale.setScalar(1.75); f.r = DEFS.hauler.r * 1.6; f.shadow.scale.setScalar(1.4); f.enter = 1.2;
          this.mini = f; this.ev.banner(s.mini.split(' · ')[0], s.mini.split(' · ')[1]);
          this.ev.radio(['Big signal. That is the deck foreman. Get behind it and hit the core.']); audio.play('arrive'); audio.at('stomp', f.x, f.z, 1, 0.7);
        }
      }
    }
  }

  addFoe(type: FoeType, x: number, z: number, room: Room | null, champion = false, quiet = false): Foe {
    const look = { zone: this.zone.key, champion };
    const rig = type === 'gull' ? makeGull(look) : type === 'crawler' ? makeCrawler(look) : type === 'picket' ? makePicket(look) : type === 'hauler' ? makeHauler(look) : type === 'turret' ? makeTurret(look) : makeBoss(look);
    if (this.quality === 'high') rig.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.ink) m.castShadow = true; });
    if (type === 'boss' && rig.rings) rig.rings.forEach((g, i) => { g.rotation.set(0, i * 0.8, 0); g.position.y = (i - 1) * 0.8; });
    const d = DEFS[type];
    const scale = 1 + Math.min(0.6, this.floor * 0.08);
    const hp = d.hp * (type === 'boss' ? 1 : scale) * (champion ? 3 : 1);
    if (champion) rig.root.scale.setScalar(1.3);
    this.scene.add(rig.root);
    const f: Foe = { type, x, z, vx: 0, vz: 0, yaw: Math.atan2(this.p.x - x, this.p.z - z), hp, maxHp: hp, r: d.r * (champion ? 1.3 : 1), rig, room, t: Math.random() * 3, cd: 1 + Math.random() * 1.2, state: 'idle', st: 0, stun: 0, flash: 0, dead: false, deathT: 0, champion, burst: 0, aim: 0, phase: 0, shadow: this.shadow(d.r * 2.6 * (champion ? 1.3 : 1)), enter: type === 'boss' ? 2.2 : 0.7, tell: 0, smokeT: 0, broke: false, open: 0,
      plates: 0, charges: 0, split: false, flank: Math.random() < 0.5 ? -1 : 1, glint: false, zapT: 0 };
    if (champion) { const a = new THREE.Mesh(new THREE.RingGeometry(d.r * 1.5, d.r * 1.9, 32), new THREE.MeshBasicMaterial({ map: blob(), color: 0xffc030, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); a.rotation.x = -Math.PI / 2; a.position.y = 0.06; this.scene.add(a); f.aura = a; }
    // 0.6.0 (idea 2): a glowing core on the back of loaders and androids; (idea 10) champion androids carry a shield
    if (type === 'hauler' || type === 'picket') {
      const core = new THREE.Mesh(new THREE.SphereGeometry(type === 'hauler' ? 0.3 : 0.17, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffb040 }));
      core.position.set(0, type === 'hauler' ? 1.95 : 1.3, type === 'hauler' ? -0.95 : -0.3);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob(), color: 0xffa030, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
      (halo.material as THREE.MeshBasicMaterial).map = glowTex(); (halo.material as THREE.MeshBasicMaterial).opacity = 0.9; halo.scale.setScalar(type === 'hauler' ? 1.6 : 0.9); core.add(halo);
      rig.root.add(core); f.core = core;
      if (type === 'picket' && champion) {
        const g = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.7, 16, 1, true, -0.9, 1.8), new THREE.MeshBasicMaterial({ color: 0x70d0ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        g.position.set(0, 1.0, 0); rig.root.add(g); f.guard = g;
      }
    }
    rig.root.position.set(x, 0, z);
    this.foes.push(f);
    if (type === 'boss') { this.boss = f; audio.song('boss'); audio.play('arrive', 1, 0.85); audio.play('thunder', 0.5); }
    if (champion && !quiet) this.ev.banner('CHAMPION', type.toUpperCase());
    return f;
  }

  // ------------------------------------------------------------------ foes
  private foeShoot(f: Foe, yaw: number, speed: number, col: number, r = 0.22, dmg = 12, extra: Partial<Round> = {}) {
    const m = new THREE.Vector3(); f.rig.muzzle.getWorldPosition(m);
    if (this.p.marked > 0) speed *= 1.2;   // a gull has painted him: everything shoots harder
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
        const big = f.type === 'hauler' || f.type === 'boss' || f.champion;
        const was = f.deathT; f.deathT += dt;
        if (big && f.deathT < 0.55) {
          if (was === 0) this.fx.ova.critical(f.x, f.z, f.type === 'boss' ? 2.5 : 1.4);   // 0.8.1: the core goes, a beat before the blast
          // topple, smoking, before it goes up
          f.rig.root.rotation.x = -(Math.min(1, f.deathT / 0.55) ** 2) * 0.5; f.rig.root.position.y = -f.deathT * 0.4;
          if (Math.random() < dt * 30) this.fx.sparksAt(f.x + (Math.random() - 0.5) * f.r, 1 + Math.random(), f.z + (Math.random() - 0.5) * f.r, 2, 0xffb040, 5);
          continue;
        }
        if (!big || was < 0.55) {
          this.fx.explode(f.x, f.z, f.type === 'boss' ? 2.5 : big ? 1.4 : 0.6);
          if (big) this.fx.ova.pops(f.x, f.z, f.type === 'boss' ? 2.5 : 1.4, f.type === 'boss' ? 3 : 2);
          this.amb2.mark(0, f.x, f.z, f.type === 'boss' ? 7 : big ? 4 : 2.2);
          this.shatter(f);
          this.scene.remove(f.rig.root); this.scene.remove(f.shadow); if (f.aura) this.scene.remove(f.aura); this.foes.splice(i, 1);
        }
        continue;
      }
      if (f.enter > 0) { f.enter -= dt; this.poseFoe(f, dt); if (f.enter <= 0) this.landed(f); continue; }
      f.t += dt; f.flash = Math.max(0, f.flash - dt * 8);
      const dx = p.x - f.x, dz = p.z - f.z, dist = Math.hypot(dx, dz) || 0.001, toP = Math.atan2(dx, dz);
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
      // wind-up tells: the eyes flare before an attack
      const tellWant = f.type === 'picket' ? (f.state === 'aim' ? 1 : 0)
        : f.type === 'hauler' ? (f.state === 'wind' || (f.cd < 0.5 && sees && f.phase % 2 === 0) ? 1 : 0)
          : f.type === 'turret' ? (f.state === 'spin' ? 1 : 0)
            : f.type === 'gull' ? (f.cd < 0.45 && sees ? 1 : 0)
              : f.type === 'crawler' ? (dist < 2.6 && f.cd < 0.35 ? 1 : 0)
                : (f.cd < 0.7 || f.state !== '' ? 1 : 0);
      f.tell += (tellWant - f.tell) * Math.min(1, dt * 12);
      // damage you can see: sparks, smoke and a wobble under half health, and a piece breaks off
      const hpK = f.hp / f.maxHp;
      if (hpK < 0.5 && f.type !== 'boss') {
        if (!f.broke) { f.broke = true; const part = f.rig.parts[Math.floor(Math.random() * f.rig.parts.length)]; this.fx.chunk(f.x, 1.2, f.z, part.material as THREE.Material, 0.22); this.fx.sparksAt(f.x, 1.2, f.z, 10, 0xffc060, 6); }
        // 0.7.0 (idea 5): a badly hurt machine drips oil, trails sparks as it moves and, near the end, burns
        f.zapT -= dt;
        const mv = Math.hypot(f.vx, f.vz);
        // 0.8.0 sound (idea 4): each machine moves with its own noise (gull rotors are one held sound, below)
        if ((f.sndT = (f.sndT ?? Math.random()) - dt) <= 0 && f.enter <= 0) {
          if (f.type === 'crawler' && mv > 0.6) { f.sndT = 0.32 + Math.random() * 0.2; audio.at('skitter', f.x, f.z, 0.6, 0.9 + Math.random() * 0.3); }
          else if (f.type === 'hauler' && mv > 0.3) { f.sndT = f.mini ? 0.72 : 0.6; audio.at('stomp', f.x, f.z, f.mini ? 0.9 : 0.55, f.mini ? 0.75 : 1); if (Math.random() < 0.5) audio.at('hydra', f.x, f.z, 0.8, 0.9 + Math.random() * 0.2); }
          else if (f.type === 'picket') { f.sndT = 0.9 + Math.random() * 0.8; if (mv > 0.4 || f.state) audio.at('servo', f.x, f.z, 0.8, 0.85 + Math.random() * 0.4); }
          else f.sndT = 0.5;
        }
        if (f.zapT <= 0 && f.type !== 'gull' && f.type !== 'turret' && mv > 0.5) { f.zapT = 0.45; this.amb2.mark(0, f.x + (Math.random() - 0.5) * 0.4, f.z + (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.2); }
        if (hpK < 0.35 && mv > 0.5 && Math.random() < dt * 20) this.fx.sparksAt(f.x, 0.9 + Math.random() * 0.6, f.z, 1, 0xffc060, 2.5);
        if (hpK < 0.25 && Math.random() < dt * 14) this.fx.flame(f.x, f.type === 'gull' ? 1.6 : f.type === 'hauler' ? 2.2 : 1.2, f.z);
        f.smokeT -= dt;
        if (f.smokeT <= 0) { f.smokeT = 0.25 + hpK; this.fx.puff(f.x, f.type === 'gull' ? 1.7 : f.type === 'hauler' ? 2.6 : 1.3, f.z, f.type === 'hauler' ? 0.9 : 0.45); if (Math.random() < 0.5) this.fx.sparksAt(f.x, 1.2, f.z, 2, 0xffc060, 4); }
      }
      switch (f.type) {
        case 'crawler': {
          chase();
          // 0.6.0 (idea 5): crawlers swing out wide and come in from the sides
          if (sees && dist < 10 && dist >= 3.2) { const fl = f.flank * Math.min(1, (dist - 3.2) / 4); mvx = (dx / dist) * 0.7 + (dz / dist) * fl * 0.75; mvz = (dz / dist) * 0.7 - (dx / dist) * fl * 0.75; }
          else if (sees && dist < 6) { mvx = dx / dist; mvz = dz / dist; }
          f.cd -= dt;
          if (dist < f.r + 0.65 && f.cd <= 0 && alive && f.stun <= 0) { f.cd = 0.9; this.hurt(10 + tier * 4, f.x, f.z); audio.play('bite'); }
          break;
        }
        case 'gull': {
          keepAt(8);
          f.cd -= dt;
          // idea 10: a champion gull splits off two decoys the first time it is badly hurt
          if (f.champion && !f.split && f.hp < f.maxHp * 0.5) {
            f.split = true; this.say('DECOYS', '#ffd040', f.x, f.z);
            for (const s2 of [-1, 1]) { const d2 = this.addFoe('gull', f.x + s2 * 1.6, f.z + 0.5, f.room, true, true); d2.decoy = true; d2.hp = d2.maxHp = 6; d2.enter = 0; d2.cd = 0.6 + Math.random(); this.fx.ring(d2.x, d2.z, 1.2, 0xffd040, 0.3); }
          }
          // idea 5: a gull paints the courier with its laser when heavier guns are about; while he is marked they hit harder
          if (f.state === 'mark') {
            speed *= 0.3; f.st -= dt;
            const m2 = new THREE.Vector3(); f.rig.muzzle.getWorldPosition(m2); this.aimLines.push([m2.x, m2.z, toP]);
            if (!sees || f.stun > 0) { f.state = ''; f.cd = 1.5; }
            else if (f.st <= 0) { f.state = ''; f.cd = 2.4; p.marked = 3.2; this.say('MARKED', '#ff6040'); audio.play('charge', 0.6, 1.7); }
            break;
          }
          if (f.cd <= 0 && sees && alive && f.stun <= 0 && p.marked <= 0 && !f.decoy && Math.random() < 0.35 && this.foes.some(o => !o.dead && o !== f && (o.type === 'picket' || o.type === 'hauler' || o.type === 'turret'))) {
            f.state = 'mark'; f.st = 1.1; break;
          }
          if (f.cd < 0.4 && sees && !f.glint) { f.glint = true; const m3 = new THREE.Vector3(); f.rig.muzzle.getWorldPosition(m3); this.fx.glint(m3.x, m3.y, m3.z); }
          if (f.cd <= 0 && sees && alive && f.stun <= 0) {
            f.glint = false;
            f.cd = 2.2 - tier * 0.6;
            const n = f.champion ? 5 : 3, spread = 0.28;
            for (let k = 0; k < n; k++) this.foeShoot(f, toP + (k - (n - 1) / 2) * spread, 7 + tier * 2, ROUND_COL.pink);
            audio.at('foeShot', f.x, f.z, 0.8);
          }
          break;
        }
        case 'picket': {
          keepAt(9);
          f.cd -= dt;
          if (f.burst > 0) {
            speed *= 0.2; f.st -= dt;
            if (f.st <= 0) { f.st = 0.11; f.burst--; this.foeShoot(f, f.aim + (Math.random() - 0.5) * 0.06, 12 + tier * 3, ROUND_COL.amber, 0.2, 12); audio.at('foeShot', f.x, f.z, 0.7, 1.3); }
          } else if (f.cd <= 0 && sees && alive && f.stun <= 0) {
            if (f.state !== 'aim') { const m3 = new THREE.Vector3(); f.rig.muzzle.getWorldPosition(m3); this.fx.glint(m3.x, m3.y, m3.z); }
            f.state = 'aim'; f.st -= dt;
            if (f.st < -0.55) {
              f.cd = 2.6 - tier * 0.6; f.burst = f.champion ? 7 : 4; f.st = 0; f.state = '';
              // idea 5: they lead their target, and take it in turns so the fire keeps coming
              const tt = dist / (12 + tier * 3) * 0.6; f.aim = Math.atan2(p.x + p.vx * tt - f.x, p.z + p.vz * tt - f.z);
              for (const o of this.foes) if (o !== f && o.type === 'picket' && !o.dead && o.state !== 'aim' && o.burst <= 0) o.cd = Math.max(o.cd, 0.9);
            }
            speed = 0;
          } else { f.st = 0; if (p.marked > 0) f.cd -= dt * 0.8; }
          break;
        }
        case 'hauler': {
          f.cd -= dt;
          if (f.state === 'charge') {
            speed = 11; mvx = Math.sin(f.aim); mvz = Math.cos(f.aim); f.st -= dt;
            if (dist < f.r + 0.6 && alive) { this.hurt(24, f.x, f.z); f.st = 0; }
            if (f.st <= 0) {
              f.state = ''; f.cd = 2.5;
              // idea 10: a champion loader (and a foreman) chains its charges
              if ((f.champion || f.mini) && f.charges < (f.mini ? 2 : 1) && alive) { f.charges++; f.state = 'wind'; f.st = 0.45; audio.play('charge', 0.7, 1.2); }
              else f.charges = 0;
            }
          } else if (f.state === 'wind') {
            speed = 0; f.st -= dt; f.aim = toP;
            // idea 6: the charge lane is painted on the floor while it winds up
            this.warns.push({ kind: 'lane', x: f.x, z: f.z, yaw: f.aim, len: 11 * 0.9 + f.r, w: f.r * 2.1, k: 1 });
            if (f.st <= 0) { f.state = 'charge'; f.st = 0.9; audio.play('door', 0.6, 1.6); }
          } else {
            chase();
            if (p.marked > 0 && f.cd > 0.7) f.cd = 0.7;
            if (f.cd < 0.6 && sees && alive && f.stun <= 0 && f.phase % 2 === 0) this.warns.push({ kind: 'ring', x: f.x, z: f.z, r: f.r * 1.4 + (0.6 - Math.max(0, f.cd)) * 4, k: 1 - Math.max(0, f.cd) / 0.6 });
            // a foreman calls for crawlers once it is half gone
            if (f.mini && !f.split && f.hp < f.maxHp * 0.5) {
              f.split = true; this.say('REINFORCEMENTS', '#ff9a50', f.x, f.z);
              const cells = this.level.spawnCells(f.room ?? this.level.rooms[1], p.x, p.z, 5);
              for (let k = 0; k < 4; k++) { const c = cells[Math.floor(Math.random() * cells.length)]; if (c) this.spawns.push({ x: c[0], z: c[1], type: 'crawler', t: 0.9, champion: false }); }
            }
            if (f.cd <= 0 && sees && alive && f.stun <= 0) {
              if (f.phase++ % 2 === 0) {
                const n = f.champion ? 22 : 16; const off = Math.random();
                for (let k = 0; k < n; k++) this.foeShoot(f, (k + off) / n * Math.PI * 2, 6 + tier * 1.5, ROUND_COL.violet, 0.26, 14);
                if (f.mini) setTimeout(() => { if (f.dead) return; for (let k = 0; k < n; k++) this.foeShoot(f, (k + off + 0.5) / n * Math.PI * 2, 5 + tier * 1.5, ROUND_COL.amber, 0.26, 14); audio.play('foeRing'); }, 420);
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
            if ((f.burst -= dt) <= 0) { f.burst = 0.13 - tier * 0.03; for (const o of [-0.16, 0, 0.16, Math.PI]) this.foeShoot(f, f.aim + o, 6.5 + tier * 1.5, ROUND_COL.amber, 0.22, 10); audio.at('foeShot', f.x, f.z, 0.4, 1.6); }
            if (f.st <= 0) { f.state = ''; f.cd = 2; }
          } else if (f.state === 'spin') {
            f.st -= dt; f.aim += dt * 9 * (1 - f.st / 0.6);
            this.warns.push({ kind: 'ring', x: f.x, z: f.z, r: 2 + (0.6 - f.st) * 5, k: 1 - f.st / 0.6 });
            if (f.st <= 0) { f.state = 'spray'; f.st = 2.6; }
          } else if (f.cd <= 0 && sees && alive && f.stun <= 0) { f.state = 'spin'; f.st = 0.6; f.aim = toP; audio.play('charge', 0.5, 1.5); audio.at('turret', f.x, f.z, 0.8); const m3 = new THREE.Vector3(); f.rig.muzzle.getWorldPosition(m3); this.fx.glint(m3.x, m3.y, m3.z); }
          break;
        }
        case 'boss': this.bossThink(f, dt, dist, toP, tier); speed = DEFS.boss.speed; { const cx = (this.level.rooms[1].x0 + this.level.rooms[1].w / 2) * CELL, cz = (this.level.rooms[1].z0 + this.level.rooms[1].h / 2) * CELL; mvx = Math.sin(f.t * 0.3) * 0.6 + (cx - f.x) * 0.05; mvz = Math.cos(f.t * 0.23) * 0.5 + (cz - f.z) * 0.05; } break;
      }
      if (f.stun > 0) speed = 0;
      // idea 7: a stunned machine with little left glows gold underneath: strike it to finish it
      if (f.stun > 0 && f.hp <= f.maxHp * 0.35 && !f.mini && f.type !== 'boss') this.warns.push({ kind: 'ring', x: f.x, z: f.z, r: f.r * 1.5 + 0.2, k: 1, col: 0xffc030 });
      if (f.core) { const hm = f.core.children[0] as THREE.Mesh; if (hm) (hm.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(f.t * 8) * 0.3; }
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

  /** A foe's arrival finishes: a dust ring, and a heavy landing shakes the floor. */
  private landed(f: Foe) {
    const heavy = f.type === 'hauler' || f.type === 'boss';
    this.fx.ring(f.x, f.z, f.r * 2.2, 0xd0d8e0, 0.35);
    this.fx.sparksAt(f.x, 0.2, f.z, heavy ? 14 : 5, 0xffd080, heavy ? 7 : 4);
    if (f.type === 'crawler') this.amb2.mark(1, f.x, f.z, 1.2);
    if (heavy) { this.shake = Math.max(this.shake, f.type === 'boss' ? 1 : 0.6); audio.play('boom', 0.5, 0.6); this.amb2.mark(1, f.x, f.z, f.r * 2.4); }
  }

  /** Break a dead machine into its parts, which fly off, bounce and fade. */
  private shatter(f: Foe) {
    const root = f.rig.root;
    root.updateMatrixWorld(true);
    const pieces: THREE.Object3D[] = [];
    root.traverse(o => { if (o !== root && o.type === 'Group' && o.children.some(c => (c as THREE.Mesh).isMesh)) pieces.push(o); });
    pieces.sort(() => Math.random() - 0.5);
    const big = f.type === 'hauler' || f.type === 'boss' || f.champion;
    for (const o of pieces.slice(0, big ? 10 : 6)) {
      this.scene.attach(o);
      const a = Math.random() * 6.28, v = (big ? 5 : 3.5) * (0.5 + Math.random());
      this.debris.push({ o, vx: Math.cos(a) * v, vy: 4 + Math.random() * 5, vz: Math.sin(a) * v, sx: (Math.random() - 0.5) * 14, sz: (Math.random() - 0.5) * 14, life: 10 + Math.random() * 4 }); // the parts stay on the deck, like the reference
      o.traverse(q => { const m = q as THREE.Mesh; if (m.isMesh && m.userData.base) m.material = m.userData.base; });
    }
  }

  private bossThink(f: Foe, dt: number, dist: number, toP: number, tier: number) {
    const hpK = f.hp / f.maxHp;
    const phase = hpK > 0.66 ? 0 : hpK > 0.33 ? 1 : 2;
    if (phase > f.phase) {
      f.phase = phase; this.ev.radio([phase === 1 ? 'A ring is off! It is adapting. Watch for the spiral.' : 'Last ring is down! It is calling for help. Finish it!']); this.fx.explode(f.x, f.z, 1.2); this.ink = { col: '#ffffff', t: 0, life: 0.12, x: f.x, z: f.z, kind: 'frame' }; this.hitstop = Math.max(this.hitstop, 0.12); audio.play('boom'); f.cd = 2; f.state = '';
      const ring = f.rig.rings?.[phase === 1 ? 0 : 2];
      if (ring && ring.parent) { this.scene.attach(ring); this.debris.push({ o: ring, vx: (Math.random() - 0.5) * 3, vy: 5, vz: (Math.random() - 0.5) * 3, sx: 1.5, sz: 1, life: 2.5 }); this.fx.explode(f.x, f.z, 1.6); this.shake = 1; }
      const hot = phase === 1 ? 0xff7a30 : 0xfff0d0;
      if (f.rig.core) { const m = f.rig.core.material as THREE.MeshToonMaterial; m.color.setHex(hot); m.emissive.setHex(hot); }
    }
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
      if (f.burst > 0.05) { this.warns.push({ kind: 'lane', x: f.x, z: f.z, yaw: f.aim, len: 22, w: 1.6, k: 1 }); this.fx.suck(f.x, 2.2, f.z, 4.5, 0x60e8ff, 3); }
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
        if (f.state === 'wind' && (f.mini || f.champion)) this.fx.suck(f.x, 1.8, f.z, f.mini ? 4 : 3, 0xffc040, f.mini ? 3 : 2);
        break;
      }
      case 'turret': r.turret!.rotation.y = (f.state === 'spray' || f.state === 'spin' ? f.aim : Math.atan2(this.p.x - f.x, this.p.z - f.z)) - f.yaw; break;
      case 'boss': {
        // rings turn in turn about, faster as it gets angrier; the petals open while it attacks
        r.rings?.forEach((g, i) => { g.rotation.y += dt * (0.8 + f.phase * 0.6) * (i % 2 ? -1 : 1); g.rotation.x = Math.sin(t * 0.7 + i) * 0.08; });
        if (!r.rings) { r.spin!.rotation.y += dt * (1 + f.phase); r.spin!.rotation.x = Math.sin(t) * 0.3; }
        const want = f.state === 'spiral' || f.state === 'lance' || f.cd > 1.4 ? 1 : 0;
        f.open += (want - f.open) * Math.min(1, dt * 5);
        r.panels?.children.forEach((h, i) => { const pg = h.children[0]; if (pg) pg.rotation.x = -f.open * 1.25 - Math.sin(t * 3 + i) * 0.03; });
        if (r.core) (r.core.material as THREE.MeshToonMaterial).emissiveIntensity = 0.8 + f.open * 1.6 + Math.sin(t * 8) * 0.2;
        r.legs.forEach((l, k) => { l.rotation.x = Math.sin(t * 2 + k) * 0.15; });
        r.turret!.rotation.y = Math.atan2(this.p.x - f.x, this.p.z - f.z) - f.yaw; r.root.position.y = Math.sin(t * 1.4) * 0.15;
        break;
      }
    }
    // eyes flare for the tell (the boss core is lit above)
    for (const e of r.eyes) { if (f.type === 'boss' && e === r.core) continue; const mm = e.material as THREE.MeshToonMaterial; mm.emissiveIntensity = 1 + f.tell * 4 + (f.tell > 0.5 ? Math.sin(t * 40) * 0.8 : 0); }
    // a damaged machine wobbles
    if (f.hp < f.maxHp * 0.5 && f.type !== 'boss' && f.type !== 'turret') { r.root.rotation.z = Math.sin(t * 9) * 0.05; }
    if (f.aura) { f.aura.position.set(f.x, 0.06, f.z); f.aura.rotation.z += dt; (f.aura.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 5) * 0.2; }
    // arriving: drop from above (drones, androids, loaders, the core), climb out of the floor (crawlers), unfold (turrets)
    if (f.enter > 0) {
      const k = f.enter / (f.type === 'boss' ? 2.2 : 0.7);
      if (f.type === 'crawler') { r.root.position.y = -k * 1.1; if (Math.random() < 0.3) this.fx.sparksAt(f.x, 0.1, f.z, 1, 0xffc060, 3); }
      else if (f.type === 'turret') { r.root.scale.y = Math.max(0.05, 1 - k); if (r.turret) r.turret.rotation.y += dt * 20 * k; }
      else r.root.position.y = k * k * (f.type === 'boss' ? 14 : 9);
      f.shadow.scale.setScalar(1 - k * 0.6);
    } else if (f.type === 'turret') r.root.scale.y = 1 * (f.champion ? 1.3 : 1);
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
    if (f.dead || f.enter > 0) return;
    dmg *= this.m.atk;
    if (f.type === 'boss' && f.open < 0.5) { dmg *= 0.25; if (Math.random() < 0.3) audio.play('clank', 0.4, 0.7); }
    // 0.6.0 (ideas 2 and 10): a glowing core on the back of loaders and androids takes double; a champion android's
    // shield stops most of what hits it from the front
    if ((kx || kz) && (f.type === 'hauler' || f.type === 'picket')) {
      const dot = kx * Math.sin(f.yaw) + kz * Math.cos(f.yaw);
      if (f.guard && dot < -0.3) { dmg *= 0.15; this.fx.sparksAt(f.x - kx * 0.8, 1.1, f.z - kz * 0.8, 2, 0x80d8ff, 4); audio.play('clank', 0.35, 1.4); this.say('SHIELDED', '#9fd8ff', f.x, f.z, 1.6); }
      else if (dot > 0.35) { dmg *= 2; this.fx.hit(f.x, f.type === 'hauler' ? 2 : 1.3, f.z, 0xffd040); this.say('WEAK POINT', '#ffd040', f.x, f.z, 1.2); }
    }
    // idea 8: a machine stunned by the Pulse (or a stock strike) takes half as much again
    if (f.stun > 0 && f.type !== 'boss') { dmg *= 1.5; if (Math.random() < 0.4) this.fx.sparksAt(f.x, 1.2, f.z, 2, 0x9fe8ff, 4); }
    f.hp -= dmg; f.flash = 1;
    // idea 1: shots shove the light machines back, and the heavier ones shed armour plates as they weaken
    if (f.type !== 'boss' && f.type !== 'turret' && f.type !== 'hauler') { f.vx += kx * 3.4; f.vz += kz * 3.4; }
    else if (f.type === 'hauler' && !f.mini) { f.vx += kx * 0.6; f.vz += kz * 0.6; }
    if (f.type !== 'boss' && (f.type === 'hauler' || f.type === 'turret' || f.type === 'picket' || f.champion) && f.hp > 0) {
      const k = f.hp / f.maxHp, want = k < 0.25 ? 3 : k < 0.5 ? 2 : k < 0.75 ? 1 : 0;
      while (f.plates < want) { f.plates++; this.plateOff(f, kx, kz); }
    }
    if (f.hp <= 0) this.kill(f);
  }

  plateOff(f: Foe, kx: number, kz: number) {
    if (!Number.isFinite(kx) || !Number.isFinite(kz)) kx = kz = 0;
    const parts = f.rig.parts.filter(m => !m.userData.ink);
    for (let i = 0; i < 2; i++) { const part = parts[Math.floor(Math.random() * parts.length)]; if (part) this.fx.chunk(f.x - kx * f.r * 0.5, 1.1 + Math.random() * 0.8, f.z - kz * f.r * 0.5, (part.userData.base ?? part.material) as THREE.Material, f.type === 'hauler' ? 0.32 : 0.2); }
    this.fx.sparksAt(f.x, 1.3, f.z, 8, 0xffc060, 6); audio.play('clank', 0.7, 0.75);
    this.shake = Math.max(this.shake, 0.18);
  }

  private kill(f: Foe) {
    f.dead = true;
    if (f.decoy) { this.fx.sparksAt(f.x, 1.5, f.z, 10, 0xffd060, 5); audio.play('pop', 0.6, 1.4); this.hitstop = Math.max(this.hitstop, 0.02); return; }
    this.hitstop = Math.max(this.hitstop, f.type === 'hauler' || f.champion ? 0.085 : f.type === 'boss' ? 0.2 : 0.035);
    this.zoomK = Math.max(this.zoomK, f.type === 'hauler' || f.champion || f.mini ? 1 : 0.45); if (f.type === 'hauler' || f.champion || f.mini) this.split = Math.max(this.split, 0.6);
    if (f.mini) {
      this.mini = null; this.ev.banner(f.mini.split(' · ')[0] + ' DOWN', ''); this.ev.radio(['That was the deck foreman. Nice work, courier.']);
      this.drop(f.x + 1, f.z, pickPower()); this.drop(f.x - 1, f.z, 'hp');
    }
    const d = DEFS[f.type];
    // 0.9.0: machines spill credits for the Armoury (champions x3, deck foremen +40)
    this.arsenal.spill(f.x, f.z, Math.round(((CREDIT[f.type] ?? 2) * (f.champion ? 3 : 1) + (f.mini ? 40 : 0)) * this.m.luck));
    this.chain++; this.chainT = 3;
    this.score += d.score * (f.champion ? 3 : 1) * Math.min(10, this.chain);
    this.p.surge = Math.min(100, this.p.surge + d.surge * (1 + this.chain * 0.1) * (f.champion ? 2 : 1) * this.m.surge);
    // 0.10.0: XP for every machine (a tenth of its score; champions x3, foremen +60)
    this.gainXp((d.score / 10) * (f.champion ? 3 : 1) + (f.mini ? 60 : 0));
    const big = f.type === 'hauler' || f.type === 'boss' || f.champion;
    audio.at(big ? 'boom' : 'pop', f.x, f.z);
    this.shake = Math.max(this.shake, big ? 0.8 : 0.25);
    for (const e of f.rig.eyes) (e.material as THREE.MeshToonMaterial).emissiveIntensity = 0.1;
    // haulers go up and take their neighbours with them
    if (f.type === 'hauler') this.blast(f.x, f.z, 3.5, 60, f);
    // drops
    const roll = Math.random() / this.m.luck;
    const ar = this.arsenal, low = !!ar.id && ar.ammo < WEAPONS[ar.id as WeaponId].max * 0.6;
    if (ar.id && (f.champion || f.mini || (low && Math.random() < 0.07))) this.drop(f.x + 0.8, f.z + 0.5, 'ammo');
    if (f.champion || (f.type === 'hauler' && roll < 0.5)) this.drop(f.x, f.z, pickPower());
    else if (roll < 0.09 && this.p.hp < this.p.maxHp) this.drop(f.x, f.z, 'hp');
    else if (roll < 0.13) this.drop(f.x, f.z, pickPower());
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
    const col = kind === 'hp' ? 0x40ff80 : kind === 'ammo' ? 0xffc848 : POWERS[kind].col;
    // gun mods are diamonds, buffs are round gems, health is a cross, heavy ammo is a crate
    const geo = kind === 'hp' ? new THREE.BoxGeometry(0.22, 0.6, 0.22) : kind === 'ammo' ? new THREE.BoxGeometry(0.5, 0.34, 0.34) : POWERS[kind].weapon ? new THREE.OctahedronGeometry(0.32) : new THREE.IcosahedronGeometry(0.3, 0);
    const gem = new THREE.Mesh(geo, toon(col, col & 0x7f7f7f));
    if (kind === 'hp') gem.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 0.22), gem.material as THREE.Material));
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
      // magnet: everything slides to the courier
      if (p.magnet > 0 && p.dead === 0) {
        const d = Math.hypot(p.x - k.x, p.z - k.z) || 1, sp = Math.min(d, dt * 14);
        k.x += ((p.x - k.x) / d) * sp; k.z += ((p.z - k.z) / d) * sp; k.obj.position.set(k.x, 0, k.z); k.t = Math.max(k.t, 4);
      }
      if (Math.hypot(p.x - k.x, p.z - k.z) < 1.1 && p.dead === 0) {
        if (k.kind === 'hp') { p.hp = Math.min(p.maxHp, p.hp + 30); this.ev.banner('+30 HEALTH', ''); }
        else if (k.kind === 'ammo') {
          const ar = this.arsenal;
          if (ar.id) { const d = WEAPONS[ar.id]; ar.ammo = Math.min(d.max, ar.ammo + Math.ceil(d.max * 0.5)); this.say(`+${d.unit}`, '#ffc848'); }
        }
        else {
          const d = POWERS[k.kind];
          if (d.weapon) { p.power = k.kind as WeaponPower; p.powerT = d.time; p.rail = 0; }
          else if (k.kind === 'shield') p.shield = 3;
          else { p[k.kind as 'drone'] = d.time; if (k.kind === 'magnet') for (const o of this.pickups) o.t += 10; }
          this.ev.banner(d.name, d.sub);
          this.fx.ring(p.x, p.z, 2.2, d.col, 0.35);
        }
        audio.play('pickup');
        if (k.kind !== 'hp' && k.kind !== 'ammo') { const sfx: Partial<Record<string, string>> = { drone: 'drone', shield: 'shieldOn', slip: 'slip', overclock: 'overclock', rail: 'charge' }; const n = sfx[k.kind]; if (n) setTimeout(() => audio.play(n, 0.8), 120); }
        this.scene.remove(k.obj); this.pickups.splice(i, 1);
      } else if (k.t <= 0) { this.scene.remove(k.obj); this.pickups.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------------ rounds
  hitProp(pr: Prop, dmg: number) {
    if (pr.dead || pr.kind === 'long') return;
    pr.hp -= dmg;
    if (pr.hp > 0) {
      // 0.8.0 (VFX idea 1): crates and boxes splinter in stages before they go
      const full = pr.kind === 'crate' ? 40 : pr.kind === 'box' ? 20 : pr.kind === 'console' ? 60 : 14, st = pr.hp < full * 0.34 ? 2 : pr.hp < full * 0.67 ? 1 : 0, q = pr as Prop & { stage?: number };
      if (st > (q.stage ?? 0)) {
        q.stage = st;
        const v = this.view.props.find(o => o.prop === pr);
        if (v) {
          const mesh = v.obj.children[0] as THREE.Mesh, mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          v.obj.rotation.y += (Math.random() - 0.5) * 0.18; v.obj.rotation.z = (Math.random() - 0.5) * 0.06 * st; v.obj.scale.y *= 0.93;
          for (let i = 0; i < 2 + st; i++) this.fx.chunk(pr.x, 0.5 + Math.random() * 0.5, pr.z, mat, 0.12 + Math.random() * 0.1);
          this.fx.cel.shardsAt(pr.x, 0.7, pr.z, 3, 0.5, 0.5);
          this.impactSound(pr.x, pr.z, pr.kind, 0.9);
          if (pr.kind === 'console') { this.fx.sparksAt(pr.x, 1.1, pr.z, 6, 0x9fe0ff, 4); this.fx.bolt(pr.x, 1.2, pr.z, pr.x + (Math.random() - 0.5), 1.5, pr.z + (Math.random() - 0.5), 0x9fe0ff); }
        }
      }
      return;
    }
    pr.dead = true;
    for (const k of pr.cells) { this.level.cell[k] = C.FLOOR; this.level.propAt[k] = -1; }
    const v = this.view.props.find(q => q.prop === pr);
    if (v) { const mesh = v.obj.children[0] as THREE.Mesh; const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material; for (let i = 0; i < 6; i++) this.fx.chunk(pr.x, 0.6, pr.z, mat, 0.3); this.fx.cel.shardsAt(pr.x, 0.7, pr.z, 6, 0.8, 0.7); }
    this.view.removeProp(pr);
    this.amb2.mark(3, pr.x, pr.z, 1.8); this.amb2.mark(1, pr.x, pr.z, 2.2);
    audio.at('pop', pr.x, pr.z, 0.8, 0.8); this.impactSound(pr.x, pr.z, pr.kind, 1.6);
    this.fx.sparksAt(pr.x, 0.8, pr.z, 8, 0xd0a060, 5);
    if (pr.kind === 'console') {
      // idea 9: a shot-up console shorts out and arcs into the machines around it
      audio.play('zap', 0.9, 0.7); this.fx.sparksAt(pr.x, 1, pr.z, 16, 0x9fe0ff, 7); this.fx.ring(pr.x, pr.z, 3.6, 0x9fe0ff, 0.4);
      for (const f of this.foes) if (!f.dead && f.enter <= 0 && f.type !== 'boss' && Math.hypot(f.x - pr.x, f.z - pr.z) < 3.6 + f.r) { this.fx.bolt(pr.x, 1, pr.z, f.x, 1.1, f.z, 0xbfe8ff); f.stun = Math.max(f.stun, 1.6); this.damage(f, 30, 0, 0); }
    }
    if (pr.kind === 'drum' && (pr as any).explosive) { this.fx.explode(pr.x, pr.z, 1.1); this.amb2.mark(0, pr.x, pr.z, 4); audio.at('boom', pr.x, pr.z); this.shake = Math.max(this.shake, 0.6); setTimeout(() => this.blast(pr.x, pr.z, 3.6, 70), 30); }
    this.flowT = 0;
  }

  /** Arc Chain: lightning jumps from a struck foe to two more nearby. */
  private arcFrom(src: Foe, dmg: number) { audio.play('zap', 0.6);
    const near = this.foes.filter(o => !o.dead && o !== src && o.enter <= 0 && Math.hypot(o.x - src.x, o.z - src.z) < 5.5)
      .sort((a, b) => Math.hypot(a.x - src.x, a.z - src.z) - Math.hypot(b.x - src.x, b.z - src.z)).slice(0, 2);
    for (const o of near) { this.fx.bolt(src.x, 1.1, src.z, o.x, 1.1, o.z); this.damage(o, dmg, 0, 0); }
  }

  private updateRounds(dt: number) {
    const lv = this.level, p = this.p;
    for (let i = this.myRounds.length - 1; i >= 0; i--) {
      const b = this.myRounds[i];
      const steps = 4; let gone = false;
      // homing: steer toward the nearest foe ahead
      if (b.home) {
        let best: Foe | null = null, bd = 10;
        const l0 = Math.hypot(b.vx, b.vz);
        for (const f of this.foes) { if (f.dead || f.enter > 0) continue; const d = Math.hypot(f.x - b.x, f.z - b.z); if (d < bd && ((f.x - b.x) * b.vx + (f.z - b.z) * b.vz) / (d * l0) > 0.2) { bd = d; best = f; } }
        if (best) {
          const want = Math.atan2(best.x - b.x, best.z - b.z), cur = Math.atan2(b.vx, b.vz);
          const na = cur + Math.max(-dt * 8, Math.min(dt * 8, angDiff(cur, want)));
          b.vx = Math.sin(na) * l0; b.vz = Math.cos(na) * l0;
        }
      }
      if (b.home && Math.random() < 0.7) this.fx.trail(b.x, b.y ?? 1.15, b.z, 'smoke');
      else if (b.bounce !== undefined && b.bounce > 0 && p.power === 'ricochet' && Math.random() < 0.8) this.fx.trail(b.x, b.y ?? 1.15, b.z, 'spark');
      for (let s = 0; s < steps && !gone; s++) {
        const ox = b.x, oz = b.z;
        b.x += (b.vx * dt) / steps; b.z += (b.vz * dt) / steps;
        const cx = Math.floor(b.x / CELL), cz = Math.floor(b.z / CELL), c = lv.at(cx, cz);
        if (lv.blocksShot(b.x, b.z) && b.bounce && b.bounce > 0 && c !== C.PROP) {
          // ricochet: flip the axis that hit the wall
          if (lv.blocksShot(b.x, oz)) b.vx = -b.vx; else b.vz = -b.vz;
          b.x = ox; b.z = oz; b.bounce--; b.hit = undefined;
          this.fx.sparksAt(b.x, 1.1, b.z, 3, 0xffa040, 3); audio.at('hitMetal', b.x, b.z, 0.7, 1.5);
          continue;
        }
        if (lv.blocksShot(b.x, b.z)) {
          if (c === C.PROP) { const pr = lv.props[lv.propAt[lv.idx(cx, cz)]]; if (pr) this.hitProp(pr, b.dmg); }
          else {
            // 0.8.0 (VFX ideas 1 and 4): a hole that glows and cools where it went in, sparks glancing off the face
            const hitX = lv.blocksShot(b.x, oz), nx = hitX ? -Math.sign(b.vx) : 0, nz = hitX ? 0 : -Math.sign(b.vz);
            const hx = hitX ? (b.vx > 0 ? cx * CELL : (cx + 1) * CELL) : b.x, hz = hitX ? b.z : (b.vz > 0 ? cz * CELL : (cz + 1) * CELL);
            const opn = (k: number) => k === C.FLOOR || k === C.DOOR || k === C.BLOCK || k === C.PROP;
            const low = c === C.WALL && opn(lv.at(cx, cz - 1)) && !opn(lv.at(cx, cz + 1));   // camera-side walls are kept low
            this.fx.hole(hx, low ? 0.16 + Math.random() * 0.24 : 0.85 + Math.random() * 0.55, hz, nx, nz, low ? 0.24 : 0.3 + Math.random() * 0.16);
            this.fx.ricochet(hx + nx * 0.05, 1.1, hz + nz * 0.05, hitX ? -b.vx : b.vx, hitX ? b.vz : -b.vz, 4, 0xffc870, 8);
          }
          this.fx.impact(b.x - (b.vx * dt) / steps, 1.1, b.z - (b.vz * dt) / steps); this.impactSound(b.x, b.z, c === C.PROP ? lv.props[lv.propAt[lv.idx(cx, cz)]]?.kind : undefined);
          if (Math.random() < 0.3) this.amb2.mark(1, b.x - (b.vx * dt) / steps * 2, b.z - (b.vz * dt) / steps * 2, 0.5);
          else if (Math.random() < 0.4) this.amb2.mark(0, b.x - (b.vx * dt) / steps * 2, b.z - (b.vz * dt) / steps * 2, 0.28);
          gone = true; break;
        }
        for (const f of this.foes) {
          if (f.dead || (b.hit && b.hit.has(f))) continue;
          const fy = f.type === 'gull' ? 0 : 0;
          if (Math.hypot(f.x - b.x, f.z - b.z) < f.r + b.r + fy) {
            const l = Math.hypot(b.vx, b.vz);
            this.damage(f, b.dmg, b.vx / l, b.vz / l);
            this.fx.hit(b.x, f.type === 'gull' ? 1.5 : 1.1, b.z); audio.at('hit', f.x, f.z);
            if (f.type !== 'crawler') this.fx.ricochet(f.x + (b.vx / l) * f.r * 0.9, f.type === 'gull' ? 1.5 : 1.15, f.z + (b.vz / l) * f.r * 0.9, b.vx, b.vz, 3, 0xffd890, 7); if (f.type !== 'crawler') audio.at('hitMetal', f.x, f.z, 0.45, f.type === 'hauler' || f.type === 'boss' ? 0.6 : 1.1);
            if (b.arc) this.arcFrom(f, b.dmg * 0.6);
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
      const sk = p.slip > 0 ? 0.35 : 1;
      b.x += b.vx * dt * sk; b.z += b.vz * dt * sk; b.life -= dt * sk;
      if (b.life <= 0 || lv.blocksShot(b.x, b.z)) { if (b.life > 0) this.fx.sparksAt(b.x, 1, b.z, 2, b.col, 2); this.rounds.splice(i, 1); continue; }
      if (p.dead === 0 && Math.hypot(p.x - b.x, p.z - b.z) < 0.34 + b.r) {
        if (p.roll > 0) { this.perfectDodge(b.x, b.z); continue; } // rolls pass through
        if (p.inv > 0) continue;
        this.hurt(b.dmg, b.x - b.vx, b.z - b.vz);
        this.rounds.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------------ 0.6.0 combat
  /** A short word that floats up off the action (PERFECT, WEAK POINT, FINISHER...), not repeated too often. */
  say(text: string, col = '#ffd060', x = this.p.x, z = this.p.z, gap = 0.7) {
    if (this.time - (this.calloutLast[text] ?? -9) < gap) return;
    this.calloutLast[text] = this.time;
    if (this.callouts.length > 4) this.callouts.shift();
    this.callouts.push({ text, col, x, z, t: 0.9 });
  }
  screenOf(x: number, y: number, z: number): [number, number] { return this.toScreen(x, y, z); }

  // ------------------------------------------------------------------ 0.8.0 sound
  /** 0.8.0 VFX every frame: feedback decay, smouldering spots (10), Surge lightning through the afterimages (6),
   *  and lightning over the docks (7). */
  private updateVfx(dt: number, raw: number) {
    const p = this.p;
    this.split = Math.max(0, this.split - raw * 3.2); this.zoomK = Math.max(0, this.zoomK - raw * 3);
    for (let i = this.smoulders.length - 1; i >= 0; i--) {
      const s = this.smoulders[i]; s.t -= dt; if (s.t <= 0) { this.smoulders.splice(i, 1); continue; }
      if (Math.hypot(s.x - p.x, s.z - p.z) < 24) this.fx.embers(s.x, s.z, Math.min(1, s.t / 6) * Math.min(1, dt * 30));
    }
    if (this.surgeBoltT > 0) {
      this.surgeBoltT -= dt;
      if (Math.random() < dt * 14) { const g = this.hfx.ghosts[Math.floor(Math.random() * this.hfx.ghosts.length)]; if (g && g.rig.root.visible) this.fx.bolt(p.x, 1.2, p.z, g.rig.root.position.x, 1.1 + Math.random() * 0.6, g.rig.root.position.z, 0xffd060); }
    }
    // dock lightning: a double flicker from one side throws long shadows, the sky lights, thunder follows
    if (this.zone.key === 'docks' && !this.level.boss) {
      this.boltT -= dt;
      if (this.boltT <= 0 && this.flash < 0) { this.flash = 0; this.boltT = 10 + Math.random() * 12; this.boltX = Math.random() < 0.5 ? -1 : 1; setTimeout(() => audio.play('thunder', 0.55, 0.9 + Math.random() * 0.2), 500 + Math.random() * 900); }
    }
    if (this.flash >= 0) {
      this.flash += dt; const t = this.flash;
      const k = t < 0.07 ? 1 : t < 0.13 ? 0.15 : t < 0.2 ? 0.85 : Math.max(0, 0.85 - (t - 0.2) * 1.6);
      this.key.position.set(p.x + 26 * this.boltX, 7, p.z - 12);   // low and to one side: long shadows across the deck
      this.key.intensity = this.keyBase + k * 2.4; this.key.color.setRGB(...this.zone.keyLight).lerp(_bolt, k * 0.8);
      (this.scene.background as THREE.Color).copy(this.bgBase).lerp(_bolt, k * 0.35);
      if (t > 0.75) { this.flash = -1; this.key.intensity = this.keyBase; this.key.color.setRGB(...this.zone.keyLight); (this.scene.background as THREE.Color).copy(this.bgBase); }
    }
  }
  /** Idea 3: what a round sounds like depends on what it hits. */
  private impactSound(x: number, z: number, kind?: string, vol = 1) {
    const k = this.zone.key, r = 0.9 + Math.random() * 0.25;
    if (kind === 'crate' || kind === 'box') audio.at('hitWood', x, z, vol, r);
    else if (kind === 'console') audio.at('hitGlass', x, z, vol, r);
    else if (kind) audio.at('hitMetal', x, z, vol, r);
    else if (k === 'transit') audio.at(Math.random() < 0.3 ? 'hitGlass' : 'hitStone', x, z, vol, r);
    else if (k === 'docks') audio.at(Math.random() < 0.6 ? 'hitMetal' : 'hitStone', x, z, vol, r * 0.85);
    else audio.at('hitMetal', x, z, vol, r * 1.1);
  }
  /** Idea 7: after the bang, the rumble, the debris raining down, and ringing ears when it was close and big. */
  private boomTail(x: number, z: number, size: number) {
    audio.at('rumble', x, z, Math.min(1.2, 0.5 + size * 0.4), 1.1 - size * 0.1);
    audio.at('debris', x, z, Math.min(1, 0.4 + size * 0.35));
    const d = Math.hypot(x - this.p.x, z - this.p.z);
    if (size >= 1 && d < 7) audio.earRing(Math.min(1, size * (1 - d / 7) * 1.1));
    // VFX idea 10: a big blast leaves a little fire burning for a while
    if (size >= 0.85 && !this.level.solid(x, z)) { this.smoulders.push({ x, z, t: 14 + Math.random() * 12 }); if (this.smoulders.length > 10) this.smoulders.shift(); }
  }
  /** Ideas 4, 6 and 9 every frame: gull rotors, the slow-motion dip, and the low-health muffle. */
  private updateSound(dt: number) {
    const p = this.p;
    let near: Foe | null = null, nd = 14;
    for (const f of this.foes) if (!f.dead && f.type === 'gull' && f.enter <= 0) { const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < nd) { nd = d; near = f; } }
    const want = near && p.dead === 0 ? (1 - nd / 14) ** 1.5 * 0.5 : 0;
    this.rotorK += (want - this.rotorK) * Math.min(1, dt * 6);
    const pan = near && audio.locate ? audio.locate(near.x, near.z)[0] * 0.7 : 0;
    audio.tone('rotor', this.rotorK, 240 + (near?.decoy ? 60 : 0), pan);
    const slowK = this.hitstop > 0 ? 1 : this.slow > 0 ? 0.75 : p.focus > 0 ? 0.25 : 0;
    const danger = p.dead !== 0 ? 0.6 : Math.max(0, Math.min(1, (0.35 - p.hp / p.maxHp) / 0.3));
    audio.mood(slowK, danger);
  }

  /** Idea 3: a roll that slips an attack at the last moment slows the world and loads the next burst. */
  private perfectDodge(fx: number, fz: number) {
    const p = this.p;
    if (p.dodged || this.time - this.lastDodge < 2.2) return;
    p.dodged = true; this.lastDodge = this.time; p.focus = 1.6; this.slow = Math.max(this.slow, 0.45); audio.play('whoosh', 1, 0.8);
    this.ink = { col: '#7fe0ff', t: 0, life: 0.3, x: p.x, z: p.z };
    this.say('PERFECT DODGE', '#9fe8ff');
    this.fx.ring(p.x, p.z, 2.4, 0x9fe8ff, 0.35); this.fx.sparksAt(fx, 1.1, fz, 6, 0xd8f4ff, 4);
    audio.play('sting', 0.5, 1.4); audio.play('slip', 0.6, 1.2);
    this.hfx.surgeT = Math.max(this.hfx.surgeT, 0.7);   // a short trail of afterimages
  }

  /** Idea 7: the nearest machine close enough to be struck with the stock (not the core). */
  private meleeTarget(): Foe | null {
    const p = this.p; let best: Foe | null = null, bd = 99;
    for (const f of this.foes) {
      if (f.dead || f.enter > 0 || f.type === 'boss' || f.decoy && f.hp <= 0) continue;
      const d = Math.hypot(f.x - p.x, f.z - p.z) - f.r;
      if (d < 1.15 && d < bd) { bd = d; best = f; }
    }
    return best;
  }
  private melee(f: Foe) {
    const p = this.p;
    const dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz) || 1;
    p.meleeYaw = Math.atan2(dx, dz); p.meleeT = MELEE_T; p.meleeCd = 0.5; p.fireCd = Math.max(p.fireCd, 0.2);
    const sx = p.x + (dx / d) * 0.9, sz = p.z + (dz / d) * 0.9;
    this.fx.ring(sx, sz, 1.1, 0xffffff, 0.14);
    const finish = f.stun > 0 && f.hp <= f.maxHp * 0.35 && !f.mini;
    if (finish) {
      // finisher: the stunned machine is done; a little health and the Pulse comes back sooner
      this.hitstop = Math.max(this.hitstop, 0.14); this.slow = Math.max(this.slow, 0.3); this.shake = Math.max(this.shake, 0.7);
      this.say('FINISHER', '#ffd040', f.x, f.z, 0.2);
      this.ink = { col: '#ffc830', t: 0, life: 0.32, x: f.x, z: f.z };
      p.hp = Math.min(p.maxHp, p.hp + 8); p.pulseCd = Math.max(0, p.pulseCd - 2.5);
      this.fx.sparksAt(f.x, 1.2, f.z, 18, 0xffd060, 8); this.fx.hit(f.x, 1.2, f.z, 0xffffff);
      audio.play('thud'); audio.play('slam', 0.5, 1.3);
      this.damage(f, f.hp + 1, dx / d, dz / d);
      return;
    }
    audio.play('thud', 0.55, 1.3); audio.play('hitMetal', 0.8, 0.7);
    this.fx.hit(f.x - (dx / d) * f.r * 0.6, 1.2, f.z - (dz / d) * f.r * 0.6, 0xffffff); this.fx.sparksAt(sx, 1.1, sz, 6, 0xffe0a0, 5);
    this.shake = Math.max(this.shake, 0.3); this.hitstop = Math.max(this.hitstop, 0.05);
    const heavy = f.type === 'hauler' || f.type === 'turret';
    this.damage(f, 28 * (p.focus > 0 ? 1.6 : 1), dx / d, dz / d);
    if (!heavy && !f.dead) { f.vx += (dx / d) * 9; f.vz += (dz / d) * 9; }
    if (!f.dead) f.stun = Math.max(f.stun, heavy ? 0.25 : 0.7);
  }

  /** Idea 9: live cables laid across some fight rooms. They arc on a beat while the room is locked down. */
  private layCables() {
    const lv = this.level;
    for (const r of lv.rooms) {
      if (r.kind !== 'fight' && r.kind !== 'lift') continue;
      if (lv.rand() > 0.55 + this.floor * 0.05) continue;
      for (let tries = 0; tries < 12; tries++) {
        const cz = r.z0 + 2 + Math.floor(lv.rand() * Math.max(1, r.h - 4));
        const len = 4 + Math.floor(lv.rand() * 3);
        const cx0 = r.x0 + 1 + Math.floor(lv.rand() * Math.max(1, r.w - len - 2));
        let ok = true; for (let k = 0; k < len && ok; k++) if (lv.at(cx0 + k, cz) !== C.FLOOR) ok = false;
        if (!ok) continue;
        const x0 = cx0 * CELL + 0.3, x1 = (cx0 + len) * CELL - 0.3, z = (cz + 0.5) * CELL;
        const g = new THREE.Group();
        const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, x1 - x0, 6), toon(0x1c2024, 0x000000)); cab.rotation.z = Math.PI / 2; cab.position.set((x0 + x1) / 2, 0.1, z); g.add(cab);
        for (const ex of [x0, x1]) { const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.5), toon(0x3a4048, 0x000000)); box.position.set(ex, 0.18, z); g.add(box); const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.12), new THREE.MeshBasicMaterial({ color: 0xffa040 })); led.position.set(ex, 0.39, z); g.add(led); }
        const glowM = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 1.0), new THREE.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
        glowM.rotation.x = -Math.PI / 2; glowM.position.set((x0 + x1) / 2, 0.08, z); g.add(glowM);
        this.scene.add(g);
        this.cables.push({ x0, x1, z, room: r, t: lv.rand() * CABLE_PERIOD, obj: g, glow: glowM, hit: new Set(), hitP: false });
        break;
      }
    }
  }
  private updateCables(dt: number) {
    const p = this.p;
    for (const c of this.cables) {
      const armed = this.waveRoom === c.room;
      const gm = c.glow.material as THREE.MeshBasicMaterial;
      if (!armed) { gm.opacity = 0; c.hit.clear(); c.hitP = false; continue; }
      c.t = (c.t + dt) % CABLE_PERIOD;
      const live = c.t > CABLE_PERIOD - CABLE_LIVE, warn = !live && c.t > CABLE_PERIOD - CABLE_LIVE - CABLE_WARN;
      if (warn) this.warns.push({ kind: 'lane', x: c.x0, z: c.z, yaw: Math.PI / 2, len: c.x1 - c.x0, w: 1.4, k: 0.4 + 0.6 * (c.t - (CABLE_PERIOD - CABLE_LIVE - CABLE_WARN)) / CABLE_WARN, col: 0x7fd8ff });
      gm.opacity = live ? 0.35 + Math.random() * 0.3 : 0;
      if (!live) { c.hit.clear(); c.hitP = false; continue; }
      if (Math.random() < dt * 14) { const a = c.x0 + Math.random() * (c.x1 - c.x0), b = Math.min(c.x1, a + 0.8 + Math.random() * 1.4); this.fx.bolt(a, 0.15, c.z + (Math.random() - 0.5) * 0.4, b, 0.25, c.z + (Math.random() - 0.5) * 0.4, 0xbfe8ff); }
      if (Math.random() < dt * 5) audio.play('zap', 0.35, 0.8 + Math.random() * 0.4);
      const onIt = (x: number, z: number, r: number) => x > c.x0 - r && x < c.x1 + r && Math.abs(z - c.z) < 0.55 + r;
      if (!c.hitP && p.dead === 0 && onIt(p.x, p.z, 0.2)) { c.hitP = true; if (p.roll > 0) this.perfectDodge(p.x, c.z); else this.hurt(12, p.x, c.z); }
      for (const f of this.foes) {
        if (f.dead || f.enter > 0 || f.type === 'gull' || f.type === 'boss' || c.hit.has(f) || !onIt(f.x, f.z, f.r * 0.6)) continue;
        c.hit.add(f); f.stun = Math.max(f.stun, 1.2); this.fx.bolt(f.x, 0.2, c.z, f.x, 1.4, f.z, 0xbfe8ff); this.damage(f, 26, 0, 0);
        this.say('SHORTED', '#9fe0ff', f.x, f.z);
      }
    }
  }

  /** The heat gauge: a thin arc at his left side, with the cool-down band marked. */
  private updateHeatArc() {
    const p = this.p, u = (this.heatArc.material as THREE.ShaderMaterial).uniforms;
    const show = (p.heat > 0.03 || p.hot > 0) && p.dead === 0;
    this.heatArc.visible = show;
    if (!show) return;
    this.heatArc.position.set(p.x, 0.09, p.z);
    u.uHeat.value = p.heat; u.uHot.value = p.hot > 0 ? 1 : 0; u.uT.value = this.time;
  }

  // ------------------------------------------------------------------ 0.5.2 flashes and the light on the courier
  /** A short light flash at a point (heavy weapons). */
  flashAt(x: number, z: number, col: number, i: number) { flashes.push({ x, y: 1.6, z, col, i, d: 8, life: 0.08, boom: false }); }
  private updateFlashes(dt: number) {
    // the newest booms take the lights first, then muzzle flashes; a flash fades over its life
    while (flashes.length) {
      const f = flashes.shift()!;
      const slot = this.flashLights.find(s => s.t <= 0) ?? (f.boom ? this.flashLights.reduce((a, b) => (a.i * a.t / a.life < b.i * b.t / b.life ? a : b)) : null);
      if (!slot) continue;
      if (!f.boom && slot.t > 0) continue;
      slot.l.position.set(f.x, f.y, f.z); slot.l.color.setHex(f.col); slot.l.distance = f.d; slot.t = slot.life = f.life; slot.i = f.i;
    }
    this.fx.lit.length = 0;
    for (const s of this.flashLights) { s.t = Math.max(0, s.t - dt); const k = s.t / s.life; s.l.intensity = s.i * k * k; if (s.t > 0) this.fx.lit.push({ x: s.l.position.x, z: s.l.position.z, col: s.l.color.getHex(), i: s.i, k: k * k, boom: s.i > 20 }); }
  }
  private _lc = new THREE.Color(); private _lw = new THREE.Color(); private _la = new THREE.Color(1.25, 0.5, 0.45);
  private _ec = new THREE.Color(); private _ed = new THREE.Vector3(); private _ac = new THREE.Color(); private rollFlash = 0;
  /**
   * 0.12.0 (colouring idea 4): the room lights him from the side. Each coloured source near him (the lift station:
   * teal when live, amber while locked; the amber and teal lamps; the lockdown's turning red beacons; a blast)
   * adds its colour, and the strongest ones decide which side of him it falls on.
   */
  private roomLight(dt: number) {
    const p = this.p, lv = this.level, c = this._ec.setRGB(0, 0, 0), d = this._ed.set(0, 0, 0);
    const add = (x: number, z: number, r: number, g: number, b: number, reach: number, k: number) => {
      const dx = x - p.x, dz = z - p.z, dist = Math.hypot(dx, dz); if (dist > reach) return;
      const w = (1 - dist / reach) ** 1.5 * k;
      c.r += r * w; c.g += g * w; c.b += b * w;
      const n = Math.max(dist, 0.6); d.x += dx / n * w; d.z += dz / n * w;
    };
    // lamps: only their colour (what is left once the white is taken out), so plain white lamps add nothing
    for (const l of [...lv.rooms.flatMap(r => r.lamps), ...lv.corridorLamps]) {
      const q = this.zone.lamps[l.col], lo = Math.min(q[0], q[1], q[2]), hi = Math.max(q[0], q[1], q[2]);
      const sat = hi - lo; if (sat < 0.3) continue;
      add(l.x, l.z, (q[0] - lo * 0.85) , (q[1] - lo * 0.85), (q[2] - lo * 0.85), 8, sat * 0.75 * (l.f ?? 1) * this.lampK);
    }
    if (!lv.boss) { if (lv.lift.active) add(lv.lift.x, lv.lift.z, 0.2, 1.0, 0.8, 11, 1.0); else add(lv.lift.x, lv.lift.z, 1.0, 0.46, 0.1, 9, 0.9); }
    for (const f of this.fx.lit) if (f.boom) add(f.x, f.z, ((f.col >> 16) & 255) / 255, ((f.col >> 8) & 255) / 255, (f.col & 255) / 255, 9, f.k * 1.6);
    if (this.alarm > 0.02) {   // the lockdown: a red light that turns round him, as the beacons do
      const a = this.time * 4.2, w = this.alarm * (0.75 + 0.35 * Math.sin(this.time * 7));
      c.r += 1.0 * w; c.g += 0.14 * w; c.b += 0.1 * w; d.x += Math.cos(a) * w; d.z += Math.sin(a) * w;
    }
    const top = Math.max(c.r, c.g, c.b); if (top > 1.0) c.multiplyScalar(1.0 / top);
    heroLight.envCol.value.lerp(c, Math.min(1, dt * 6));
    if (d.lengthSq() > 1e-4) { d.normalize(); d.y = 0.28; heroLight.envW.lerp(d, Math.min(1, dt * 7)).normalize(); }
  }
  /**
   * 0.12.0 (colouring idea 5): his strips show his state. Teal and slowly breathing when all is well, amber and
   * beating when his health is low, gold through a surge, and a white flash as he rolls.
   */
  private heroAccent(dt: number) {
    const p = this.p, a = this._ac, t = this.time;
    this.rollFlash = p.roll > 0 ? 1 : Math.max(0, this.rollFlash - dt * 4);
    if (p.dead > 0) a.setRGB(0, 0, 0);
    else if (this.hfx.surgeT > 0) a.setRGB(1.0, 0.78, 0.22).multiplyScalar(2.4 + 0.5 * Math.sin(t * 22));
    else if (p.hp < p.maxHp * 0.3) a.setRGB(1.0, 0.48, 0.09).multiplyScalar(1.0 + 1.5 * Math.max(0, Math.sin(t * 9)));
    else a.setRGB(0.18, 0.95, 0.78).multiplyScalar(1.25 + 0.25 * Math.sin(t * 2.2));
    const f = this.rollFlash;
    if (f > 0 && p.dead === 0) { a.r += (3.2 - a.r) * f; a.g += (3.2 - a.g) * f; a.b += (3.2 - a.b) * f; }
    heroLight.accent.value.lerp(a, Math.min(1, dt * 14));
  }
  /** Set by the main loop: true when the real shadow map is off (Low picture). */
  lowShadow = false;
  /** Idea 4: the courier's key light takes the colour of the lamps round him (warm under the docks' sodium lamps,
   *  teal in the server stacks), with a cool bounce on his dark side; idea 8: where to clear the line of sight. */
  private stageHero(dt: number) {
    const p = this.p, lv = this.level;
    this._lc.setRGB(0, 0, 0); let wsum = 0;
    for (const l of [...lv.rooms.flatMap(r => r.lamps), ...lv.corridorLamps]) {
      const d = Math.hypot(l.x - p.x, l.z - p.z); if (d > 12) continue;
      const w = (1 - d / 12) ** 2 * (l.f ?? 1); const c = this.zone.lamps[l.col];
      this._lc.r += c[0] * w; this._lc.g += c[1] * w; this._lc.b += c[2] * w; wsum += w;
    }
    const base = this._lw.setRGB(1.15, 1.08, 0.98);
    if (wsum > 0) {
      this._lc.multiplyScalar(1 / wsum);
      const m = Math.max(this._lc.r, this._lc.g, this._lc.b, 0.01); this._lc.multiplyScalar(1.2 / m);
      base.lerp(this._lc, Math.min(1, wsum * 2) * 0.55);
    }
    base.lerp(this._la, this.alarm * 0.35);
    heroLight.col.value.lerp(base, 0.12);
    // the bounce is the lamp colour's cool opposite, dim
    heroLight.bounce.value.setRGB(0.06 + 0.05 * (1 - base.r / 1.2), 0.11, 0.16 + 0.06 * (base.r / 1.2));
    this.roomLight(dt);
    this.heroAccent(dt);
    fadeFx.hero.value.set(p.x, 1.0, p.z);
    // Low quality: the flat silhouette shadow; wet decks: the mirror image
    const low = this.lowShadow;
    const wet = this.zone.key === 'docks' || this.zone.key === 'transit';
    for (const o of this.hero.flatShadow ?? []) o.visible = low && p.dead === 0 && !this.beamHid;
    for (const o of this.hero.reflection ?? []) o.visible = wet && !this.beamHid;
  }

  // ------------------------------------------------------------------ lights: the nearest lamps get the few real lights
  private updateLights() {
    const lv = this.level, p = this.p;
    const lamps = [...lv.rooms.flatMap(r => r.lamps), ...lv.corridorLamps];
    lamps.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    // sputtering lamps (the shafts and pools follow the same value)
    const t = this.time;
    // 0.10.0 (VFX 8): an EMP blast makes every lamp near it stutter for a moment
    if (this.flickerT > 0) this.flickerT -= 1 / 60;
    for (const lamp of lamps) {
      if (this.flickerT > 0 && Math.hypot(lamp.x - this.flickX, lamp.z - this.flickZ) < 14) { lamp.f = Math.random() < 0.45 ? 0.08 : Math.random() < 0.5 ? 0.5 : 1.25; continue; }
      if (!lamp.flicker) { lamp.f = 1; continue; }
      const n = Math.sin(t * 23 * lamp.flicker) + Math.sin(t * 7.3 + lamp.flicker * 9);
      lamp.f = n > 1.2 ? 0.15 : n < -1.6 ? 0.4 : 1;
    }
    // lockdown: the room's lamps run emergency red and pulse with the beacons
    // (0.4.0: much gentler, a warm red wash on top of the cold lamps tinted the whole room pink)
    const red = this.alarm * 0.3 * (0.6 + 0.4 * Math.max(0, Math.sin(t * 7)));
    this.lights.forEach((l, i) => {
      const lamp = lamps[i];
      if (!lamp) { l.intensity = 0; return; }
      l.position.set(lamp.x, 3.4, lamp.z);
      const c = this.zone.lamps[lamp.col];
      l.color.setRGB(c[0] + (1 - c[0]) * red, c[1] + (0.38 - c[1]) * red, c[2] + (0.28 - c[2]) * red);
      l.intensity = 24 * this.lampK * (lamp.f ?? 1) * (0.94 + Math.sin(t * 13 + i * 7) * 0.02 * (lamp.col === 1 ? 3 : 1));
      l.distance = 15;
    });
    this.amb.intensity += ((0.62 + (this.floor / 6) * 0.4) * (1 - this.alarm * 0.25) - this.amb.intensity) * 0.1;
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
const _bolt = new THREE.Color(0.75, 0.85, 1.25);
