// KAGURA LINE: boot, screens and the frame loop.
import * as THREE from 'three';
import './style.css';
import heroImg from '../art/ui/hero.jpg';
import { Stage } from './render/stage';
import { heroLight } from './render/toon';
import { TitleScreen } from './titlescreen';
import { Input } from './input';
import { Game } from './game';
import { Hud, Menu, type MenuItem } from './ui';
import { icon } from './icons';
import { Post } from './render/post';
import { setAniso } from './render/textures';
import { audio, type SongName } from './audio/audio';
import { ARCADE, XBOX, claimController, goToArcade } from './platform';
import { TOTAL_FLOORS, zoneOf } from './zones';
import { loadModels, modelErrors } from './render/models';
import { STATS, STAT_IDS, STAT_MAX, stat, xpNeed, type Progress, type StatId } from './stats';
import { WEAPONS, WEAPON_IDS, refillPrice, type Loadout, type WeaponId } from './weapons';
import { DEATH_SUB, DEATH_TITLE, ENDING_CHOICES, ENDING_REVEAL } from './story';

const VERSION = '0.14.1';
const $ = (id: string) => document.getElementById(id)!;
const qs = new URLSearchParams(location.search);

// ------------------------------------------------------------------ settings and save
interface Save extends Loadout, Progress { best: number; reached: number; dpad: boolean; quality: 'high' | 'low'; sfx: number; mus: number; bestFloor: number; seenIntro: boolean }
const SAVE_KEY = 'kaguraline.v1';
const save: Save = { best: 0, reached: 0, dpad: false, quality: XBOX ? 'low' : 'high', sfx: 8, mus: 6, bestFloor: 0, seenIntro: false, credits: 0, owned: [], heavy: '', ammo: {}, xp: 0, level: 1, points: 0, stats: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch { /* fresh */ }
if (qs.has('low')) save.quality = 'low';
// 0.9.0 test flags: ?credits=N, ?heavy=<weapon> (owned, equipped, full)
if (qs.has('credits')) save.credits = Number(qs.get('credits')) || 0;
if (qs.has('points')) save.points = Number(qs.get('points')) || 0;
{ const h = qs.get('heavy') as WeaponId | null; if (h && WEAPONS[h]) { if (!save.owned.includes(h)) save.owned.push(h); save.heavy = h; save.ammo[h] = WEAPONS[h].max; } }
const store = () => { if (qs.has('nosave')) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };

// ------------------------------------------------------------------ renderer
const canvas = $('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const post = new Post(renderer);
const _dbs = new THREE.Vector2();
const title = new TitleScreen(renderer);
document.documentElement.style.setProperty('--head', `url(${heroImg})`);
const camera = new THREE.PerspectiveCamera(36, 16 / 9, 1, 120);
const CAM = new THREE.Vector3(0, 15.5, 9.2);
let pixelScale = 1;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, save.quality === 'high' ? 1.6 : 1) * pixelScale;
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  post.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
  camera.aspect = w / h;
  // portrait phones see less across: pull the camera back
  camera.fov = w / h < 1 ? 52 : 36;
  camera.updateProjectionMatrix();
  if (XBOX) document.documentElement.style.setProperty('--tv', String(h / 720));
}
window.addEventListener('resize', resize);

// ------------------------------------------------------------------ game objects
const input = new Input(canvas, $('touch'));
input.setDpad(save.dpad);
const hud = new Hud();
const menu = new Menu();
let game: Game;
type Screen = 'title' | 'play' | 'pause' | 'dead' | 'won' | 'lift' | 'shop';
let screen: Screen = 'title';
let liftT = 0, liftLean = 0;
/** 0.13.0: the lift's transporter has already shown him go, so the black before the Armoury is shorter (was 1.1 s). */
const LIFT_WAIT = 0.8;

const events = {
  radio: (l: string[]) => hud.radio(l),
  banner: (t: string, s?: string) => hud.banner(t, s),
  floorDone: () => { screen = 'lift'; liftT = 0; $('fade').classList.add('on'); },
  dead: () => { screen = 'dead'; showDead(); },
  won: () => { screen = 'won'; showWon(); },
};
function newGame() {
  if (game) { game.fx.clear(); }
  game = new Game(events, save.quality);
  game.cam = camera;
  game.load = save; game.prog = save;
  game.onHurt = () => { post.hurt = 1; input.rumble(0.8, 0.5, 180); };
  input.screenToGround = (x, y) => {
    const v = new THREE.Vector3((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1, 0.5).unproject(camera);
    const d = v.sub(camera.position).normalize();
    const t = (1.1 - camera.position.y) / d.y; // aim plane at gun height
    return { x: camera.position.x + d.x * t, z: camera.position.z + d.z * t };
  };
  input.nearestFoe = () => game.nearestFoe();
  input.playerPos = () => game.p;
}

function music(name: SongName | null) {
  audio.song(name);
  audio.ambience(name === 'docks' || name === 'title' ? 'rain' : name === 'transit' ? 'rain' : null, name === 'docks' ? 0.3 : name === 'title' ? 0.22 : 0.07);
}
function zoneSong(): SongName { const z = zoneOf(game.floor); return z.boss ? 'boss' : z.zone.key; }

function startRun(floor: number, wake = false) {
  audio.unlock();
  newGame();
  game.startFloor(floor);
  if (wake) game.startWake();
  document.body.classList.remove('signal');
  post.grade(game.zone.grade.lift, game.zone.grade.gain, game.zone.grade.sat);
  menu.hide(); $('title').classList.remove('on'); title.hide(); hud.show(true);
  document.body.classList.add('playing');
  screen = 'play';
  if (qs.has('heavy')) game.p.useHeavy = true;
  music(zoneSong());
}

// ------------------------------------------------------------------ menus
const options = (back: () => void): MenuItem[] => [
  { label: 'TOUCH CONTROLS', value: () => (save.dpad ? 'D-PAD' : 'JOYSTICK'), act: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); }, left: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); }, right: () => { save.dpad = !save.dpad; input.setDpad(save.dpad); store(); } },
  { label: 'PICTURE', value: () => (save.quality === 'high' ? 'HIGH' : 'LOW (FASTER)'), act: () => { save.quality = save.quality === 'high' ? 'low' : 'high'; store(); applyQuality(); }, left: () => { save.quality = 'low'; store(); applyQuality(); }, right: () => { save.quality = 'high'; store(); applyQuality(); } },
  { label: 'SOUND EFFECTS', value: () => '■'.repeat(save.sfx) + '□'.repeat(10 - save.sfx), act: () => { save.sfx = (save.sfx + 1) % 11; vol(); }, left: () => { save.sfx = Math.max(0, save.sfx - 1); vol(); }, right: () => { save.sfx = Math.min(10, save.sfx + 1); vol(); } },
  { label: 'MUSIC', value: () => '■'.repeat(save.mus) + '□'.repeat(10 - save.mus), act: () => { save.mus = (save.mus + 1) % 11; vol(); }, left: () => { save.mus = Math.max(0, save.mus - 1); vol(); }, right: () => { save.mus = Math.min(10, save.mus + 1); vol(); } },
  { label: 'BACK', act: back },
];
function vol() { audio.setVol(save.sfx / 10, save.mus / 10); store(); }
function applyQuality() { post.enabled = save.quality === 'high'; renderer.shadowMap.enabled = save.quality === 'high'; resize(); }

function showTitle() {
  screen = 'title'; audio.drumsOn(false); audio.hush(); audio.mood(0, 0);
  hud.show(false); document.body.classList.remove('playing');
  $('title').classList.add('on');
  title.showMenu();
  music('title');
  const items: MenuItem[] = [{ label: 'NEW CLIMB', act: () => startRun(0) }];
  if (save.reached > 0) items.push({ label: `CONTINUE · FLOOR ${save.reached + 1}`, act: () => startRun(save.reached) });
  items.push({ label: 'ARMOURY', act: () => showShop(showTitle, 'title') }, { label: 'HOW TO PLAY', act: showHelp }, { label: 'OPTIONS', act: () => menu.show('OPTIONS', '', options(showTitle), 'title') }, { label: 'WATCH INTRO', act: playIntro });
  if (ARCADE) items.push({ label: 'BACK TO ARCADE', act: goToArcade });
  menu.show('', save.best ? `BEST ${save.best}` : '', items, 'title');
}
function bestLine() {
  return save.bestFloor || save.best ? `BEST FLOOR <b>${save.bestFloor}/${TOTAL_FLOORS}</b> · BEST SCORE <b>${String(save.best).padStart(7, '0')}</b>` : 'THE TETHER HAS BEEN DARK FOR THIRTY DAYS';
}
/** The opening cinematic, then PRESS START. */
function playIntro() {
  screen = 'title'; menu.hide(); hud.show(false); document.body.classList.remove('playing');
  $('title').classList.add('on');
  music(null);
  title.startIntro();
}
function showPress() {
  screen = 'title'; menu.hide(); hud.show(false); document.body.classList.remove('playing');
  $('title').classList.add('on');
  if (!save.seenIntro) { save.seenIntro = true; store(); }
  title.showPress(bestLine());
  music('title');
}
title.onPress = showPress;
function titleInput(m: { confirm: boolean; pause: boolean; back: boolean }) {
  if (title.phase === 'intro') { if (m.confirm || m.pause || m.back) title.skip(); return; }
  if (title.phase === 'press') { if (m.confirm || m.pause) { audio.unlock(); audio.play('chime'); showTitle(); } return; }
  menu.input(m as any, menu.el.querySelector('.mtitle')?.textContent ? showTitle : undefined);
}
function showHelp() {
  const pad = input.padUsed || XBOX, touch = input.touchDevice;
  const lines = touch
    ? 'LEFT THUMB moves · RIGHT THUMB aims and fires<br>ROLL dodges through rounds · PULSE stuns and wipes rounds near you<br>SURGE (when full) wipes every round and chains lightning · SWAP takes out your heavy weapon'
    : pad ? 'LEFT STICK moves · RIGHT STICK aims and fires (or RT)<br>A / LT roll · LB / X pulse · RB / B surge · Y swap to your heavy weapon · START pause'
      : 'WASD moves · MOUSE aims · CLICK fires (or arrow keys aim + fire)<br>SPACE / SHIFT roll · Q / RIGHT CLICK pulse · E surge · R / TAB swap to your heavy weapon · ESC pause';
  menu.show('HOW TO PLAY', `${lines}<br><br>Each room locks when you walk in. Clear it and the next door opens.<br>The last room on each floor holds the lift. Climb to the top of the tether.<br>Machines drop gold credits. Spend them in the ARMOURY (title menu and between floors) on heavy weapons.<br>They also give XP: each level gives a stat point to spend in STATS (pause menu or the Armoury).`, [{ label: 'BACK', act: showTitle }], 'title help');
}
function pause() {
  if (screen !== 'play') return;
  screen = 'pause'; audio.duck(true); store();
  const items: MenuItem[] = [
    { label: 'RESUME', act: resume },
    { label: save.points ? `STATS · ${save.points} POINT${save.points > 1 ? 'S' : ''} TO SPEND` : 'STATS', act: () => { screen = 'shop'; showStats(() => { screen = 'play'; menu.hide(); pause(); }); } },
    { label: 'OPTIONS', act: () => menu.show('OPTIONS', '', options(pauseMenu)) },
    { label: 'RESTART FLOOR', act: () => { const f = game.floor; startRun(f); } },
    { label: 'QUIT TO TITLE', act: showTitle },
  ];
  if (ARCADE) items.push({ label: 'BACK TO ARCADE', act: goToArcade });
  menu.show('PAUSED', zoneOf(game.floor).boss ? 'THE CROWN' : `FLOOR ${game.floor + 1} · ${game.zone.name}`, items);
  function pauseMenu() { menu.show('PAUSED', '', items); }
}
function resume() { menu.hide(); screen = 'play'; audio.duck(false); }
function showDead() {
  game.arsenal.clear();
  save.best = Math.max(save.best, game.score); save.bestFloor = Math.max(save.bestFloor, game.floor + 1); store();
  music(null);
  menu.show(DEATH_TITLE, `${DEATH_SUB}<br>FLOOR ${game.floor + 1} · SCORE ${game.score}`, [
    { label: 'RETRY FLOOR', act: () => startRun(game.floor, true) },
    { label: 'ARMOURY', act: () => { screen = 'shop'; showShop(() => { screen = 'dead'; showDead(); }, 'dead'); } },
    { label: 'QUIT TO TITLE', act: showTitle },
  ]);
}
function showWon() {
  save.best = Math.max(save.best, game.score); save.bestFloor = TOTAL_FLOORS; save.reached = 0; store();
  music('end');
  // the twist: the case opens, and the courier chooses
  menu.show('THE CASE OPENS', `${ENDING_REVEAL.join('<br><br>')}<br><br>SCORE ${game.score}`, ENDING_CHOICES.map(c => ({
    label: c.label, act: () => menu.show(c.label === ENDING_CHOICES[0].label ? 'THE LINE WAKES' : 'CONTRACT COMPLETE', c.text, [{ label: 'TITLE', act: showTitle }]),
  })));
}

// ------------------------------------------------------------------ 0.9.0 ARMOURY
let shopBack: (() => void) | null = null;
/** The weapons shop. done() leaves it (back to the title, the death screen, or on up the lift). */
function showShop(done: () => void, from: 'title' | 'lift' | 'dead', sel = 0, note = '') {
  shopBack = done;
  const L: Loadout = save, cr = () => `<img class="crimg" src="${icon('w-credits')}" alt=""><b>${L.credits}</b> CREDITS`;
  const desc = (id: WeaponId) => {
    const d = WEAPONS[id], own = L.owned.includes(id), am = Math.ceil(L.ammo[id] ?? 0);
    return `${d.desc}<br>${own ? `${d.unit} <b>${am}/${d.max}</b>${am < d.max ? ` · REFILL <b>${refillPrice(id)} CR</b>` : ' · FULL'}` : `PRICE <b>${d.price} CR</b> · ${d.max} ${d.unit}`}`;
  };
  const again = (i: number, n = '') => showShop(done, from, i, n);
  const items: MenuItem[] = [{ label: from === 'lift' ? 'TAKE THE LIFT' : 'BACK', act: () => { store(); done(); }, desc: from === 'lift' ? 'On to the next floor.' : '' }];
  items.push({ label: save.points ? `STATS · ${save.points} TO SPEND` : 'STATS', desc: `LEVEL <b>${save.level}</b> · spend stat points on attack, health and more.`, act: () => showStats(() => showShop(done, from, 1)) });
  const sorted = [...WEAPON_IDS].sort((a, b) => WEAPONS[a].price - WEAPONS[b].price);
  for (const id of sorted) {
    const d = WEAPONS[id];
    const i = items.length;
    items.push({
      label: d.name, icon: icon('w-' + id), desc: desc(id),
      dim: !L.owned.includes(id) && L.credits < d.price,
      value: () => {
        if (!L.owned.includes(id)) return `${d.price} CR`;
        if (L.heavy !== id) return 'EQUIP';
        return (L.ammo[id] ?? 0) < d.max ? `REFILL ${refillPrice(id)}` : 'EQUIPPED';
      },
      act: () => {
        if (!L.owned.includes(id)) {
          if (L.credits < d.price) { audio.play('clank', 0.6, 0.6); again(i, `NEED ${d.price - L.credits} MORE CREDITS`); return; }
          L.credits -= d.price; L.owned.push(id); L.heavy = id; L.ammo[id] = d.max; audio.play('pickup'); audio.play('clear', 0.6);
          store(); again(i, `${d.name} BOUGHT · ${from === 'title' ? 'R / Y / SWAP TAKES IT OUT' : 'EQUIPPED'}`); return;
        }
        if (L.heavy !== id) { L.heavy = id; audio.play('clack', 1, 0.8); store(); again(i, `${d.name} EQUIPPED`); return; }
        if ((L.ammo[id] ?? 0) >= d.max) { again(i, `${d.unit} ALREADY FULL`); return; }
        const rp = refillPrice(id);
        if (L.credits < rp) { audio.play('clank', 0.6, 0.6); again(i, `NEED ${rp - L.credits} MORE CREDITS`); return; }
        L.credits -= rp; L.ammo[id] = d.max; audio.play('pickup'); store(); again(i, `${d.unit} REFILLED`);
      },
    });
  }
  if (L.heavy) items.push({ label: 'UNEQUIP (RIFLE ONLY)', act: () => { L.heavy = ''; if (game) game.p.useHeavy = false; store(); again(items.length - 1, 'RIFLE ONLY'); }, desc: 'Carry only the rifle. Your weapons stay in the Armoury.' });
  menu.show('ARMOURY', `${cr()}${note ? ` · <b>${note}</b>` : ''}`, items, 'shop', sel);
}

// ------------------------------------------------------------------ 0.10.0 STATS (level-up points)
function showStats(done: () => void, sel = 0, note = '') {
  shopBack = done;
  const P: Progress = save, again = (i: number, n = '') => showStats(done, i, n);
  const pips = (v: number) => '■'.repeat(v) + '□'.repeat(STAT_MAX - v);
  const items: MenuItem[] = [{ label: 'BACK', act: () => { store(); done(); } }];
  for (const id of STAT_IDS) {
    const d = STATS[id], i = items.length;
    items.push({
      label: d.name, value: () => pips(stat(P, id)), dim: !P.points && stat(P, id) < STAT_MAX,
      desc: `${d.desc}<br>EACH POINT <b>${d.per}</b> · NOW <b>${stat(P, id)}/${STAT_MAX}</b>`,
      act: () => {
        if (stat(P, id) >= STAT_MAX) { again(i, `${d.name} IS MAXED`); return; }
        if (P.points <= 0) { audio.play('clank', 0.6, 0.6); again(i, 'NO POINTS · LEVEL UP BY DESTROYING MACHINES'); return; }
        P.points--; P.stats[id as StatId] = stat(P, id) + 1; audio.play('pickup'); audio.play('chime', 0.6);
        if (game) game.applyStats();
        store(); again(i, `${d.name} UP`);
      },
    });
  }
  const spent = STAT_IDS.reduce((a, k) => a + stat(P, k), 0);
  if (spent) items.push({ label: 'RESET POINTS (FREE)', desc: 'Take every point back to spend again.', act: () => { P.points += spent; P.stats = {}; if (game) game.applyStats(); store(); again(items.length - 1, 'POINTS RETURNED'); } });
  menu.show('STATS', `LEVEL <b>${P.level}</b> · XP <b>${P.xp}/${xpNeed(P.level)}</b> · <b>${P.points}</b> POINT${P.points === 1 ? '' : 'S'} TO SPEND${note ? ` · <b>${note}</b>` : ''}`, items, 'shop stats', sel);
}

// ------------------------------------------------------------------ Xbox help
function xboxHelp() {
  if (!XBOX) return;
  const n = $('xbox');
  const ready = input.pads().length > 0;
  n.innerHTML = ready ? 'CONTROLLER READY' : 'HOLD THE MENU BUTTON, THEN CHOOSE <b>USE GAME CONTROLS</b><br>HOLD THE VIEW BUTTON FOR FULL SCREEN';
  // 0.14.1: menus only, so it never sits over the dispatch box or the deck while playing
  const inMenu = screen !== 'play' && screen !== 'lift';
  n.classList.toggle('on', inMenu && (!ready || (performance.now() - readyAt < 3000)));
  if (ready && !readyAt) readyAt = performance.now();
}
let readyAt = 0;
let stage: Stage | null = null, stageScene: THREE.Scene | null = null;
const KEY_DIR = new THREE.Vector3(-0.35, 1, 0.45).normalize();

// ------------------------------------------------------------------ loop
let last = performance.now();
let fpsAvg = 60, lowFor = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAvg += (1 / Math.max(dt, 1e-3) - fpsAvg) * 0.05;
  const m = input.takeMenu();
  if (m.confirm || m.pause) audio.unlock();
  audio.update();
  xboxHelp();
  if (screen === 'title') { titleInput(m); title.update(dt); return; }
  if (screen === 'pause' || screen === 'dead' || screen === 'won') { menu.input(m, screen === 'pause' ? resume : undefined); }
  if (screen === 'shop') menu.input(m, shopBack ?? undefined);
  if (screen === 'play' && (m.pause || (m.back && !menu.open))) { pause(); }
  const inp = input.poll();
  if (screen === 'play' || screen === 'lift' || screen === 'dead' || screen === 'won') {
    if (screen !== 'play') { inp.fire = inp.roll = inp.pulse = inp.surge = false; inp.mx = inp.mz = 0; }
    game.update(dt, inp);
  }
  if (screen === 'lift') {
    liftT += dt;
    if (liftT > LIFT_WAIT && liftT - dt <= LIFT_WAIT) {
      const next = game.floor + 1;
      save.reached = Math.max(save.reached, Math.min(next, TOTAL_FLOORS - 1));
      // 0.9.0: the lift stops at the ARMOURY between floors
      game.arsenal.clear(); store();
      screen = 'shop'; audio.duck(true);
      showShop(() => {
        menu.hide(); audio.duck(false); screen = 'lift'; liftT = LIFT_WAIT + 0.0001;
        game.startFloor(next, true);
        post.grade(game.zone.grade.lift, game.zone.grade.gain, game.zone.grade.sat);
        music(zoneSong());
        $('fade').classList.remove('on');
      }, 'lift');
    }
    if (liftT > LIFT_WAIT + 0.5) screen = 'play';
  }
  if (game) {
    // camera follows the hero closely and shakes. No lead toward the aim (0.3.1): swinging the camera as the aim turned
    // slid the whole screen sideways, so a stream of shots looked bent and off the stick.
    const p = game.p;
    // 0.11.0: near the lift the camera leans up the deck, so the whole station (gantry, neon sign) is in frame;
    // more once the deck is clear and the lift is live
    const lf = game.level.lift;
    liftLean += ((game.level.boss ? 0 : Math.max(0, Math.min(1, (11 - Math.hypot(p.x - lf.x, p.z - lf.z)) / 6)) * (lf.active ? 2.8 : 1.3) * (1 - game.beamZoom)) - liftLean) * Math.min(1, dt * (game.beam ? 6 : 2.5));   // 0.13.0: while the lift has him the camera comes back onto him
    const target = new THREE.Vector3(p.x, 0, p.z - liftLean);
    camTarget.lerp(target, Math.min(1, dt * 12));
    if (screen === 'lift' && liftT > LIFT_WAIT) { liftLean = 0; camTarget.set(p.x, 0, p.z); }
    const sh = game.shake * game.shake * 0.6;
    // 0.10.0 (death idea 4): when he falls the camera drifts up and away and the feed breaks into static;
    // (idea 7) when he wakes on the lift pad it starts in close and pulls back out
    const dk = p.dead !== 0 ? Math.min(1, game.dyingT / 2.6) : 0, de = dk * dk * (3 - 2 * dk);
    const wk = p.wake > 0 ? Math.min(1, p.wake / 2.9) : 0, we = Math.max(wk * wk, game.beamZoom * 0.45);   // 0.13.0: a small push in on the pad while the lift takes him
    camera.position.set(camTarget.x + CAM.x + (Math.random() - 0.5) * sh, CAM.y + (camera.fov > 40 ? 6 : 0) + de * 9 - we * 9, camTarget.z + CAM.z + (camera.fov > 40 ? 3 : 0) + de * 4 - we * 5.5 + (Math.random() - 0.5) * sh);
    document.body.classList.toggle('signal', p.dead !== 0 && game.dyingT > 0.9);
    if (p.dead !== 0 && game.dyingT > 0.9) { staticT -= dt; if (staticT <= 0) { staticT = 0.5 + Math.random() * 0.6; audio.play('static', 0.5, 0.6 + Math.random() * 0.3); } }
    camera.lookAt(camTarget.x, we * 0.6, camTarget.z - 0.5);
    const co = (window as any).__camOverride; if (co) { camera.position.set(co[0], co[1], co[2]); camera.lookAt(co[3], co[4], co[5]); }
    post.hurt = Math.max(0, post.hurt - dt * 2.5);
    // 0.5.1: the follow spotlight and the courier's own key light from it (above him, a little to the front and left)
    if (!stage || stageScene !== game.scene) { stage = new Stage(game.scene); stageScene = game.scene; }
    camera.updateMatrixWorld();
    stage.update(camera, p.x, p.z, game.alarm, true);
    post.focus(stage.center.x, stage.center.y);
    { const db = renderer.getDrawingBufferSize(_dbs); game.fx.ova.setScale((db.y * 0.5) / Math.tan((camera.fov * Math.PI) / 360)); game.fx.ova.setLinear(post.enabled); }
    // 0.8.0 (VFX idea 9): colour split on hits, smear along a roll, a small zoom on kills
    {
      const rk = p.roll > 0 ? p.roll / 0.36 : 0;
      let sx = 0, sy = 0;
      if (rk > 0) { const a = new THREE.Vector3(p.x, 1, p.z).project(camera), b = new THREE.Vector3(p.x + p.rx, 1, p.z + p.rz).project(camera); sx = b.x - a.x; sy = b.y - a.y; const l = Math.hypot(sx, sy) || 1; sx /= l; sy /= l; }
      post.feedback(game.split, sx, sy, rk * rk);
      const fov = (innerWidth / innerHeight < 1 ? 52 : 36) * (1 - 0.045 * game.zoomK * game.zoomK);
      if (Math.abs(camera.fov - fov) > 0.001) { camera.fov = fov; camera.updateProjectionMatrix(); }
    }
    // 0.7.0 (VFX idea 4): the newest blasts' shockwaves and shimmer, projected to the screen for the post pass
    {
      const wv: number[][] = [], sm: number[][] = [], v = new THREE.Vector3(), e = new THREE.Vector3();
      for (let i = game.fx.waves.length - 1; i >= 0; i--) {
        const w = game.fx.waves[i], k = w.t / w.life;
        v.set(w.x, 0.8, w.z).project(camera); if (Math.abs(v.x) > 1.4 || Math.abs(v.y) > 1.4) continue;
        e.set(w.x + w.size, 0.8, w.z).project(camera);
        const R = Math.abs(e.x - v.x) * 0.5 * (camera.aspect || 1.6);   // world size to screen heights
        const u = (v.x + 1) / 2, vv = (v.y + 1) / 2;
        if (w.shim) { if (sm.length < 4) sm.push([u, vv, R, Math.sin(Math.min(1, k * 4) * Math.PI / 2) * (1 - k)]); }
        else if (wv.length < 4) wv.push([u, vv, R * (0.15 + k * 0.85), (1 - k) * 1.0]);
      }
      post.distort(wv, sm);
    }
    heroLight.dir.value.copy(KEY_DIR).transformDirection(camera.matrixWorldInverse);
    heroLight.env.value.copy(heroLight.envW).transformDirection(camera.matrixWorldInverse);
    game.lowShadow = !renderer.shadowMap.enabled;
    heroLight.goboOff.value.set(Math.sin(now / 1000 * 0.6) * 0.02, Math.cos(now / 1000 * 0.45) * 0.016);
    // a resize clears the canvas, so do it right before drawing, never after (it flashed a black frame)
    if (needResize) { needResize = false; resize(); }
    post.render(game.scene, camera, now / 1000);
    if (screen === 'play' || screen === 'lift') {
      // which hints the HUD shows: keys, pad buttons, or none on touch (the hex pads carry them)
      const dev = input.padUsed || XBOX ? 'dev-pad' : input.touchUsed || (input.touchDevice && !input.mouseActive) ? 'dev-touch' : 'dev-kb';
      if (!document.body.classList.contains(dev)) { document.body.classList.remove('dev-pad', 'dev-touch', 'dev-kb'); document.body.classList.add(dev); }
      hud.update(dt, game);
    }
  }
  // keep frame rate up on slow machines
  if (fpsAvg < 40 && pixelScale > 0.6) { lowFor += dt; if (lowFor > 3) { pixelScale -= 0.15; lowFor = 0; needResize = true; } } else lowFor = 0;
}
const camTarget = new THREE.Vector3();
let staticT = 0;
let needResize = false;


// ------------------------------------------------------------------ start
async function boot() {
  await loadModels();
  if (modelErrors.length) console.warn('models:', modelErrors);
  $('ver').textContent = `v${VERSION}`;
  claimController();
  applyQuality();
  resize();
  newGame();
  audio.setVol(save.sfx / 10, save.mus / 10);
  document.addEventListener('pointerdown', () => audio.unlock(), { once: false });
  document.addEventListener('keydown', () => audio.unlock());
  $('pausebtn').addEventListener('click', () => pause());
  window.addEventListener('popstate', () => { if (screen === 'play') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play') pause(); });
  $('loading').remove();
  // taps and clicks skip the intro and get past PRESS START
  $('title').addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest('.mitem')) return; audio.unlock(); titleInput({ confirm: true, pause: false, back: false }); });
  if (qs.has('autostart')) startRun(Number(qs.get('floor') || 0));
  else if (qs.has('nointro') || (save.seenIntro && !qs.has('intro'))) showPress();
  else playIntro();
  requestAnimationFrame(frame);
  (window as any).__kl = { get game() { return game; }, heroLight, startRun, input, save, title, showPress, playIntro, audio };
}
boot().catch(e => { const l = document.getElementById('loading'); if (l) l.textContent = 'Could not start: ' + (e as Error).message; throw e; });
