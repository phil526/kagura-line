// KAGURA LINE: boot, screens and the frame loop.
import * as THREE from 'three';
import './style.css';
import titleImg from '../art/ui/title.jpg';
import { Input } from './input';
import { Game } from './game';
import { Hud, Menu, type MenuItem } from './ui';
import { Post } from './render/post';
import { setAniso } from './render/textures';
import { audio, type SongName } from './audio/audio';
import { ARCADE, XBOX, claimController, goToArcade } from './platform';
import { TOTAL_FLOORS, zoneOf } from './zones';
import { skinButtons } from './buttons';

const VERSION = '0.1.0';
const $ = (id: string) => document.getElementById(id)!;
const qs = new URLSearchParams(location.search);

// ------------------------------------------------------------------ settings and save
interface Save { best: number; reached: number; dpad: boolean; quality: 'high' | 'low'; sfx: number; mus: number }
const SAVE_KEY = 'kaguraline.v1';
const save: Save = { best: 0, reached: 0, dpad: false, quality: XBOX ? 'low' : 'high', sfx: 8, mus: 6 };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch { /* fresh */ }
const store = () => { if (qs.has('nosave')) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };

// ------------------------------------------------------------------ renderer
const canvas = $('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const post = new Post(renderer);
const camera = new THREE.PerspectiveCamera(36, 16 / 9, 1, 120);
const CAM = new THREE.Vector3(0, 18, 10.5);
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
skinButtons();
const input = new Input(canvas, $('touch'));
input.setDpad(save.dpad);
const hud = new Hud();
const menu = new Menu();
let game: Game;
type Screen = 'title' | 'play' | 'pause' | 'dead' | 'won' | 'lift';
let screen: Screen = 'title';
let liftT = 0;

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

function music(name: SongName | null) { audio.song(name); }
function zoneSong(): SongName { const z = zoneOf(game.floor); return z.boss ? 'boss' : z.zone.key; }

function startRun(floor: number) {
  audio.unlock();
  newGame();
  game.startFloor(floor);
  post.grade(game.zone.grade.lift, game.zone.grade.gain, game.zone.grade.sat);
  menu.hide(); $('title').classList.remove('on'); hud.show(true);
  document.body.classList.add('playing');
  screen = 'play';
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
function applyQuality() { post.enabled = save.quality === 'high'; resize(); }

function showTitle() {
  screen = 'title';
  hud.show(false); document.body.classList.remove('playing');
  $('title').classList.add('on');
  music('title');
  const items: MenuItem[] = [{ label: 'NEW CLIMB', act: () => startRun(0) }];
  if (save.reached > 0) items.push({ label: `CONTINUE · FLOOR ${save.reached + 1}`, act: () => startRun(save.reached) });
  items.push({ label: 'HOW TO PLAY', act: showHelp }, { label: 'OPTIONS', act: () => menu.show('OPTIONS', '', options(showTitle), 'title') });
  if (ARCADE) items.push({ label: 'BACK TO ARCADE', act: goToArcade });
  menu.show('', save.best ? `BEST ${save.best}` : '', items, 'title');
}
function showHelp() {
  const pad = input.padUsed || XBOX, touch = input.touchDevice;
  const lines = touch
    ? 'LEFT THUMB moves · RIGHT THUMB aims and fires<br>ROLL dodges through rounds · PULSE stuns and wipes rounds near you<br>SURGE (when full) wipes every round and chains lightning'
    : pad ? 'LEFT STICK moves · RIGHT STICK aims and fires (or RT)<br>A / LT roll · LB / X pulse · RB / Y surge · START pause'
      : 'WASD moves · MOUSE aims · CLICK fires (or arrow keys aim + fire)<br>SPACE / SHIFT roll · Q / RIGHT CLICK pulse · E surge · ESC pause';
  menu.show('HOW TO PLAY', `${lines}<br><br>Each room locks when you walk in. Clear it and the next door opens.<br>The last room on each floor holds the lift. Climb to the top of the tether.`, [{ label: 'BACK', act: showTitle }], 'title help');
}
function pause() {
  if (screen !== 'play') return;
  screen = 'pause'; audio.duck(true);
  const items: MenuItem[] = [
    { label: 'RESUME', act: resume },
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
  save.best = Math.max(save.best, game.score); store();
  music(null);
  menu.show('SIGNAL LOST', `FLOOR ${game.floor + 1} · SCORE ${game.score}`, [
    { label: 'RETRY FLOOR', act: () => startRun(game.floor) },
    { label: 'QUIT TO TITLE', act: showTitle },
  ]);
}
function showWon() {
  save.best = Math.max(save.best, game.score); save.reached = 0; store();
  music('end');
  menu.show('THE TETHER IS QUIET', `The Warden Core is dark. The Kagura Line is ours.<br>SCORE ${game.score}`, [{ label: 'TITLE', act: showTitle }]);
}

// ------------------------------------------------------------------ Xbox help
function xboxHelp() {
  if (!XBOX) return;
  const n = $('xbox');
  const ready = input.pads().length > 0;
  n.innerHTML = ready ? 'CONTROLLER READY' : 'HOLD THE MENU BUTTON, THEN CHOOSE <b>USE GAME CONTROLS</b><br>HOLD THE VIEW BUTTON FOR FULL SCREEN';
  n.classList.toggle('on', !ready || (performance.now() - readyAt < 3000));
  if (ready && !readyAt) readyAt = performance.now();
}
let readyAt = 0;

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
  if (screen === 'title') { menu.input(m, menu.el.querySelector('.mtitle')?.textContent ? showTitle : undefined); renderTitle(now); return; }
  if (screen === 'pause' || screen === 'dead' || screen === 'won') { menu.input(m, screen === 'pause' ? resume : undefined); }
  if (screen === 'play' && (m.pause || (m.back && !menu.open))) { pause(); }
  const inp = input.poll();
  if (screen === 'play' || screen === 'lift' || screen === 'dead' || screen === 'won') {
    if (screen !== 'play') { inp.fire = inp.roll = inp.pulse = inp.surge = false; inp.mx = inp.mz = 0; }
    game.update(dt, inp);
  }
  if (screen === 'lift') {
    liftT += dt;
    if (liftT > 1.1 && liftT - dt <= 1.1) {
      const next = game.floor + 1;
      save.reached = Math.max(save.reached, Math.min(next, TOTAL_FLOORS - 1)); store();
      game.startFloor(next, true);
      post.grade(game.zone.grade.lift, game.zone.grade.gain, game.zone.grade.sat);
      music(zoneSong());
      $('fade').classList.remove('on');
    }
    if (liftT > 1.6) screen = 'play';
  }
  if (game) {
    // camera follows with a little lead toward the aim, and shakes
    const p = game.p;
    const lead = 2.2;
    const tx = p.x + Math.sin(p.aimYaw) * lead, tz = p.z + Math.cos(p.aimYaw) * lead * 0.7;
    const target = new THREE.Vector3(tx, 0, tz);
    camTarget.lerp(target, Math.min(1, dt * 5));
    if (screen === 'lift' && liftT > 1.1) camTarget.set(p.x, 0, p.z);
    const sh = game.shake * game.shake * 0.6;
    camera.position.set(camTarget.x + CAM.x + (Math.random() - 0.5) * sh, CAM.y + (camera.fov > 40 ? 6 : 0), camTarget.z + CAM.z + (camera.fov > 40 ? 3 : 0) + (Math.random() - 0.5) * sh);
    camera.lookAt(camTarget.x, 0, camTarget.z - 0.5);
    const co = (window as any).__camOverride; if (co) { camera.position.set(co[0], co[1], co[2]); camera.lookAt(co[3], co[4], co[5]); }
    post.hurt = Math.max(0, post.hurt - dt * 2.5);
    post.render(game.scene, camera, now / 1000);
    if (screen === 'play' || screen === 'lift') hud.update(dt, game);
  }
  // keep frame rate up on slow machines
  if (fpsAvg < 40 && pixelScale > 0.6) { lowFor += dt; if (lowFor > 3) { pixelScale -= 0.15; lowFor = 0; resize(); } } else lowFor = 0;
}
const camTarget = new THREE.Vector3();

// The title shows the painted key art; a slow pan behind the logo.
function renderTitle(now: number) {
  const t = now / 1000;
  ($('titleart') as HTMLElement).style.transform = `scale(1.08) translate(${Math.sin(t * 0.07) * 1.2}%, ${Math.cos(t * 0.05) * 0.8}%)`;
}

// ------------------------------------------------------------------ start
function boot() {
  ($('titleart') as HTMLImageElement).src = titleImg;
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
  if (qs.has('autostart')) startRun(Number(qs.get('floor') || 0));
  else showTitle();
  requestAnimationFrame(frame);
  (window as any).__kl = { get game() { return game; }, startRun, input, save };
}
try { boot(); } catch (e) { const l = document.getElementById('loading'); if (l) l.textContent = 'Could not start: ' + (e as Error).message; throw e; }
