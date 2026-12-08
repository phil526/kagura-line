import * as THREE from 'three';
import { POWERS } from './powers';
import { WEAPONS } from './weapons';
import { xpNeed } from './stats';
import { icon } from './icons';
// HUD, radio, banners and menus (DOM over the canvas). Menus work by mouse, touch, keys and pad.
import heroImg from '../art/ui/hero.jpg';
import opImg from '../art/ui/operator.jpg';
import { audio } from './audio/audio';
import { SISTER } from './story';
const faces = import.meta.glob('../art/ui/{aoi,warden}.jpg', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const face = (n: string) => faces[`../art/ui/${n}.jpg`] || '';
import type { Game } from './game';
import { CELL, C } from './world';
import { TOTAL_FLOORS, zoneOf } from './zones';
import type { MenuInput } from './input';

const $ = (id: string) => document.getElementById(id)!;

export class Hud {
  root = $('hud');
  private mini = $('minimap') as HTMLCanvasElement;
  private miniG = this.mini.getContext('2d')!;
  private radioQ: string[] = []; private radioT = 0; private radioText = ''; private radioShown = 0;
  private bannerT = 0;
  private bossName = '';
  private calls: HTMLElement[] = [];
  private inkC: HTMLCanvasElement | null = null; private inkOn = false; private inkSeed: number[] = [];
  /** 0.7.0 (VFX idea 9): an ink-splash frame: dark speed lines bursting from the moment and a quick colour flash. */
  private drawInk(g: Game) {
    const ink = g.ink;
    if (!ink) { if (this.inkOn && this.inkC) { this.inkC.getContext('2d')!.clearRect(0, 0, this.inkC.width, this.inkC.height); this.inkC.style.opacity = '0'; } this.inkOn = false; return; }
    if (!this.inkC) { const c = document.createElement('canvas'); c.id = 'inkfx'; const gc = document.getElementById('game'); if (gc) gc.after(c); else document.body.appendChild(c); this.inkC = c; }
    const c = this.inkC, W = Math.round(innerWidth / 2), H = Math.round(innerHeight / 2);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    if (!this.inkOn || ink.t < 0.02) this.inkSeed = Array.from({ length: 34 }, () => Math.random());
    this.inkOn = true; c.style.opacity = '1';
    const x2 = c.getContext('2d')!, k = ink.t / ink.life, [sx, sy] = g.screenOf(ink.x, 1.2, ink.z), cx = sx / 2, cy = sy / 2;
    x2.clearRect(0, 0, W, H);
    // 0.8.0 (VFX ideas 6 and 8): a single frame of light (Surge), or the anime impact frame: white, then black (a ring breaks)
    if (ink.kind === 'light') { x2.globalAlpha = 0.55 * (1 - k); x2.fillStyle = ink.col; x2.fillRect(0, 0, W, H); x2.globalAlpha = 1; return; }
    if (ink.kind === 'frame') { x2.globalAlpha = k < 0.45 ? 0.8 : 0.85 * (1 - (k - 0.45) / 0.55); x2.fillStyle = k < 0.45 ? '#ffffff' : '#05060a'; x2.fillRect(0, 0, W, H); x2.globalAlpha = 1; return; }
    // the colour flash, strongest at once and gone by half way
    x2.globalAlpha = Math.max(0, 0.22 * (1 - k * 2)); x2.fillStyle = ink.col; x2.fillRect(0, 0, W, H);
    // dark ink wedges from just outside the action to past the frame edge
    x2.globalAlpha = 0.75 * (1 - k); x2.fillStyle = '#07080c';
    const R = Math.hypot(W, H), r0 = (70 + k * 90) * (H / 360);
    for (let i = 0; i < this.inkSeed.length; i++) {
      const a = (i / this.inkSeed.length) * Math.PI * 2 + this.inkSeed[i] * 0.15, w = 0.008 + this.inkSeed[(i + 7) % this.inkSeed.length] * 0.022, r1 = r0 * (1 + this.inkSeed[(i + 3) % this.inkSeed.length] * 0.8);
      x2.beginPath(); x2.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); x2.lineTo(cx + Math.cos(a - w) * R, cy + Math.sin(a - w) * R); x2.lineTo(cx + Math.cos(a + w) * R, cy + Math.sin(a + w) * R); x2.closePath(); x2.fill();
    }
    x2.globalAlpha = 1;
  }
  /** 0.6.0: the short words that float up off the fight (PERFECT DODGE, WEAK POINT, FINISHER...). */
  private drawCallouts(g: Game) {
    while (this.calls.length < 5) { const d = document.createElement('div'); d.className = 'callout'; this.root.appendChild(d); this.calls.push(d); }
    for (let i = 0; i < this.calls.length; i++) {
      const c = g.callouts[i], el = this.calls[i];
      if (!c) { el.style.opacity = '0'; continue; }
      const [x, y] = g.screenOf(c.x, 2.6, c.z), k = 1 - c.t / 0.9;
      if (el.textContent !== c.text) el.textContent = c.text;
      el.style.color = c.col;
      el.style.transform = `translate(${x.toFixed(0)}px, ${(y - 18 - k * 34 - i * 4).toFixed(0)}px) translate(-50%, -50%) scale(${(1.15 - Math.min(1, k * 4) * 0.15).toFixed(3)})`;
      el.style.opacity = String(Math.min(1, c.t * 3).toFixed(2));
    }
  }
  private lastHp = -1; private hitT = 0; private glitchT = 4; private lastChain = 0; private lastPulseCd = 0; private lastSurge = 0; private lastRollCd = 0;
  private arrows: HTMLElement[] = [];
  private tiles = { pulse: $('t-pulse'), surge: $('t-surge'), roll: $('t-roll') };
  private slotKey = ''; private wKey = ''; private hKey = ''; private credShown = -1;
  private v = new THREE.Vector3();
  constructor() {
    ($('portrait') as HTMLImageElement).src = heroImg;
    ($('radioface') as HTMLImageElement).src = opImg;
    for (const k of ['pulse', 'surge', 'roll'] as const) (this.tiles[k].querySelector('img') as HTMLImageElement).src = icon(k);
    for (let i = 0; i < 10; i++) { const a = document.createElement('i'); a.style.display = 'none'; $('edge').appendChild(a); this.arrows.push(a); }
  }
  show(on: boolean) { this.root.classList.toggle('on', on); }
  radio(lines: string[]) { this.radioQ.push(...lines); if (!this.radioText) this.nextLine(); }
  private nextLine() {
    const l = this.radioQ.shift();
    if (!l) { this.radioText = ''; $('radio').classList.remove('on'); return; }
    const m = /^@(op|aoi|warden) /.exec(l);
    const who = m ? m[1] : 'op';
    const text = m ? l.slice(m[0].length) : l;
    this.radioText = text; this.radioShown = 0; this.radioT = 2.2 + text.length * 0.045;
    const r = $('radio');
    r.classList.remove('op', 'aoi', 'warden'); r.classList.add('on', who);
    ($('radioname') as HTMLElement).textContent = who === 'op' ? 'DISPATCH' : who === 'aoi' ? `${SISTER} · RECORDING` : `${SISTER}?`;
    const img = who === 'op' ? opImg : face(who) || face('aoi') || opImg;
    const fi = $('radioface') as HTMLImageElement; if (fi.src !== img) fi.src = img;
    if (who !== 'op') this.glitchT = 0; // the courier's own picture catches the interference
    audio.play(who === 'op' ? 'tick' : 'static', 0.6, who === 'warden' ? 0.6 : 0.7);
  }
  banner(text: string, sub = '') {
    const el = $('banner');
    el.innerHTML = `<b>${text}</b>${sub ? `<i>${sub}</i>` : ''}`;
    el.classList.remove('on', 'warn'); void el.offsetWidth; el.classList.add('on');
    if (/LOCKDOWN|BROKE| OFF|CHAMPION/.test(text)) el.classList.add('warn');
    this.bannerT = 2.2;
  }
  update(dt: number, g: Game) {
    const p = g.p;
    const z = zoneOf(g.floor);
    $('floor').textContent = `F${g.floor + 1}/${TOTAL_FLOORS}`;
    $('zone').textContent = z.boss ? 'THE CROWN' : `${z.zone.name} · DECK ${z.local + 1}`;
    $('score').textContent = String(g.score).padStart(7, '0');
    // 6 segmented bars (shield diamonds sit on the HP row)
    ($('hpbar') as HTMLElement).style.width = `${(p.hp / p.maxHp) * 100}%`;
    $('hpnum').textContent = String(Math.ceil(p.hp));
    $('hpbar').classList.toggle('low', p.hp < 30);
    $('shieldd').textContent = p.shield > 0 ? '◆'.repeat(p.shield) : '';
    const pulseK = 1 - p.pulseCd / p.pulseMax;
    ($('pulsebar') as HTMLElement).style.width = `${pulseK * 100}%`;
    $('pulse').classList.toggle('ready', p.pulseCd <= 0);
    ($('surgebar') as HTMLElement).style.width = `${p.surge}%`;
    $('surge').classList.toggle('ready', p.surge >= 100);
    // 2 + 3 ability tiles and the touch hex pads: cooldown sweep, a flash when one comes back
    const cds = { pulse: p.pulseCd / p.pulseMax, surge: 1 - p.surge / 100, roll: p.rollCd / 0.62 };
    for (const k of ['pulse', 'surge', 'roll'] as const) {
      const cd = Math.max(0, Math.min(1, cds[k])), t = this.tiles[k];
      t.style.setProperty('--cd', cd.toFixed(3)); t.classList.toggle('ready', cd <= 0);
      const tb = document.querySelector(`.tb-${k}`) as HTMLElement | null;
      if (tb) { tb.style.setProperty('--cd', cd.toFixed(3)); tb.classList.toggle('ready', cd <= 0); }
    }
    if (this.lastPulseCd > 0 && p.pulseCd <= 0) this.flash('pulse');
    if (this.lastSurge < 100 && p.surge >= 100) this.flash('surge');
    if (this.lastRollCd > 0 && p.rollCd <= 0) this.flash('roll');
    this.lastPulseCd = p.pulseCd; this.lastSurge = p.surge; this.lastRollCd = p.rollCd;
    // 5 the living portrait
    const pw = $('pwrap');
    if (this.lastHp >= 0 && p.hp < this.lastHp - 0.5) this.hitT = 0.32;
    this.lastHp = p.hp;
    this.hitT -= dt; pw.classList.toggle('hit', this.hitT > 0);
    pw.classList.toggle('low', p.hp < 30 && p.hp > 0);
    pw.classList.toggle('ready', p.surge >= 100 && p.hp >= 30);
    this.glitchT -= dt;
    if (this.glitchT <= 0) { this.glitchT = 4 + Math.random() * 6; pw.classList.remove('glitch'); void pw.offsetWidth; pw.classList.add('glitch'); setTimeout(() => pw.classList.remove('glitch'), 380); }
    // 8 chain counter with a draining line
    const ch = $('chain');
    ch.style.opacity = g.chain > 1 ? '1' : '0';
    if (g.chain > 1) { $('chainn').textContent = `×${g.chain}`; ($('chainline') as HTMLElement).style.transform = `scaleX(${Math.max(0, g.chainT / 3).toFixed(3)})`; }
    if (g.chain > this.lastChain && g.chain > 1) { ch.classList.remove('pop'); void ch.offsetWidth; ch.classList.add('pop'); }
    this.lastChain = g.chain;
    const st = g.status || (g.level.lift.active ? 'LIFT READY · STEP ON THE PAD' : '');
    $('status').textContent = st; $('status').style.opacity = st ? '1' : '0'; $('status').classList.toggle('lock', !!g.waveRoom);
    // 4 weapon panel: the weapon power-up big, buffs as a strip of small painted slots
    const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
    const wp = $('weapon');
    const buffs = (['drone', 'slip', 'overclock', 'magnet', 'echo'] as const).filter(k => p[k] > 0);
    // 0.10.0: level, XP bar and unspent points
    { const pr = g.prog; $('lvln').textContent = `LV ${pr.level}`; ($('xpbar') as HTMLElement).style.transform = `scaleX(${Math.min(1, pr.xp / xpNeed(pr.level)).toFixed(3)})`; $('pts').textContent = pr.points ? `+${pr.points}` : ''; $('lvl').classList.toggle('up', g.levelT > 0); if (g.levelT > 0) g.levelT -= dt; }
    // 0.9.0: credits under the score, and the heavy weapon row (ammo, swap key, lit when in hand)
    const cr = g.load.credits;
    if (cr !== this.credShown) { if (this.credShown >= 0 && cr > this.credShown) { const c = $('cred'); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); } this.credShown = cr; $('cred').innerHTML = `<img src="${icon('w-credits')}" alt="">${cr} CR`; }
    const hid = g.load.heavy, hrow = $('hrow');
    if (hid) {
      const d = WEAPONS[hid], am = Math.ceil(g.load.ammo[hid] ?? 0);
      if (this.hKey !== hid) { this.hKey = hid; ($('hicon') as HTMLImageElement).src = icon('w-' + hid); $('hname').textContent = d.name; hrow.style.setProperty('--c', hex(d.col)); }
      $('hammo').textContent = `${am}/${d.max}`;
      hrow.classList.toggle('in', p.useHeavy); hrow.classList.toggle('empty', am <= 0);
      const sb = document.querySelector('.tb-swap') as HTMLElement | null;
      if (sb) { sb.classList.add('has'); sb.classList.toggle('on', p.useHeavy); const im = sb.querySelector('img') as HTMLImageElement; const want = icon('w-' + hid); if (im.getAttribute('src') !== want) im.setAttribute('src', want); }
    } else if (this.hKey !== '-') { this.hKey = '-'; document.querySelector('.tb-swap')?.classList.remove('has'); }
    hrow.style.display = hid ? '' : 'none';
    const any = !!p.power || buffs.length > 0 || p.shield > 0 || !!hid;
    wp.classList.toggle('on', any);
    if (p.power) {
      const d = POWERS[p.power];
      if (this.wKey !== p.power) { this.wKey = p.power; ($('wicon') as HTMLImageElement).src = icon(p.power); $('wname').textContent = d.name; wp.style.setProperty('--c', hex(d.col)); $('wicon').style.display = ''; }
      $('wtime').textContent = p.power === 'rail' ? `${Math.ceil(p.powerT)}` : `${Math.ceil(p.powerT)}`;
      ($('wbar').firstElementChild as HTMLElement).style.transform = `scaleX(${Math.min(1, p.powerT / d.time).toFixed(3)})`;
      $('wbar').style.display = '';
    } else if (this.wKey !== '-') { this.wKey = '-'; $('wname').textContent = 'SIDEARM'; $('wtime').textContent = ''; $('wicon').style.display = 'none'; $('wbar').style.display = 'none'; wp.style.removeProperty('--c'); }
    const sk = buffs.map(k => `${k}${Math.ceil(p[k])}`).join() + (p.shield > 0 ? `shield${p.shield}` : '');
    if (sk !== this.slotKey) {
      this.slotKey = sk;
      $('slots').innerHTML = buffs.map(k => `<em><img src="${icon(k)}" alt=""><i>${Math.ceil(p[k])}</i></em>`).join('') + (p.shield > 0 ? `<em><img src="${icon('shield')}" alt=""><i>${'◆'.repeat(p.shield)}</i></em>` : '');
    }
    document.body.classList.toggle('slip', p.slip > 0);
    const b = g.boss ?? g.mini;
    $('bossbar').style.opacity = b && !b.dead ? '1' : '0'; this.root.classList.toggle('boss', !!b && !b.dead);
    if (b) { ($('bossfill') as HTMLElement).style.width = `${Math.max(0, b.hp / b.maxHp) * 100}%`; const nm = b.mini ?? 'WARDEN CORE'; if (this.bossName !== nm) { this.bossName = nm; $('bossbar').firstElementChild!.textContent = nm; } }
    this.drawCallouts(g);
    this.drawInk(g);
    // radio typing
    if (this.radioText) {
      this.radioShown = Math.min(this.radioText.length, this.radioShown + dt * 55);
      $('radiotext').textContent = this.radioText.slice(0, Math.floor(this.radioShown));
      this.radioT -= dt;
      if (this.radioT <= 0) this.nextLine();
    }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').classList.remove('on'); }
    this.edgeArrows(g);
    this.drawMini(g);
  }
  private flash(k: 'pulse' | 'surge' | 'roll') { const t = this.tiles[k]; t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); }
  /** 10 small arrows at the screen edge pointing to foes you can't see. */
  private edgeArrows(g: Game) {
    const cam = g.cam; let n = 0;
    if (cam) {
      const W = innerWidth, H = innerHeight, m = 26;
      for (const f of g.foes) {
        if (f.dead || n >= this.arrows.length) continue;
        this.v.set(f.x, 1, f.z).project(cam);
        let sx = (this.v.x * 0.5 + 0.5) * W, sy = (-this.v.y * 0.5 + 0.5) * H;
        if (this.v.z > 1) { sx = W - sx; sy = H - sy; }
        if (sx > 0 && sx < W && sy > 0 && sy < H && this.v.z < 1) continue;
        const cx = W / 2, cy = H / 2, dx = sx - cx, dy = sy - cy;
        const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-6), (H / 2 - m) / Math.abs(dy || 1e-6));
        const a = this.arrows[n++];
        a.style.display = ''; a.className = f.type === 'boss' || f.champion ? 'boss' : '';
        a.style.left = `${cx + dx * k}px`; a.style.top = `${cy + dy * k}px`;
        a.style.transform = `rotate(${Math.atan2(dy, dx) + Math.PI / 2}rad)`;
      }
    }
    for (let i = n; i < this.arrows.length; i++) this.arrows[i].style.display = 'none';
  }
  private miniLv: unknown = null; private corr: number[] = [];
  /** 9 the deck map: thin-line rooms, the route ahead lit, room icons, a red pulse on the locked room. */
  private drawMini(g: Game) {
    const lv = g.level, c = this.miniG, W = this.mini.width, H = this.mini.height;
    c.clearRect(0, 0, W, H);
    const s = 6.4, px = g.p.x / CELL, pz = g.p.z / CELL, t = performance.now() / 1000;
    c.save(); c.translate(W / 2 - px * s, H / 2 - pz * s);
    if (this.miniLv !== lv) {
      this.miniLv = lv; this.corr = [];
      for (let i = 0; i < lv.W * lv.H; i++) if (lv.cell[i] === C.FLOOR && !lv.roomAt(((i % lv.W) + 0.5) * CELL, (((i / lv.W) | 0) + 0.5) * CELL)) this.corr.push(i);
    }
    c.fillStyle = 'rgba(170,225,212,0.12)';
    for (const i of this.corr) c.fillRect((i % lv.W) * s, ((i / lv.W) | 0) * s, s, s);
    const next = lv.rooms.find(r => !r.cleared && r.kind !== 'start');
    c.lineWidth = 1.5;
    for (const r of lv.rooms) {
      const x = r.x0 * s, y = r.z0 * s, w = r.w * s, h = r.h * s;
      const locked = g.waveRoom === r;
      if (locked) { c.fillStyle = `rgba(255,80,50,${0.16 + 0.14 * Math.sin(t * 7)})`; c.fillRect(x, y, w, h); }
      c.strokeStyle = locked ? 'rgba(255,110,80,0.95)' : r.cleared ? 'rgba(170,225,212,0.45)' : r === next ? `rgba(235,255,250,${0.65 + 0.3 * Math.sin(t * 3)})` : 'rgba(170,225,212,0.22)';
      c.setLineDash(r.entered || r === next ? [] : [4, 4]);
      c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      // room icons
      const cx = x + w / 2, cy = y + h / 2;
      c.setLineDash([]); c.strokeStyle = c.fillStyle = r.cleared ? 'rgba(170,225,212,0.5)' : 'rgba(225,245,240,0.8)';
      if (r.kind === 'lift') { c.beginPath(); c.moveTo(cx - 7, cy + 4); c.lineTo(cx, cy - 4); c.lineTo(cx + 7, cy + 4); c.stroke(); c.beginPath(); c.moveTo(cx - 7, cy + 10); c.lineTo(cx, cy + 2); c.lineTo(cx + 7, cy + 10); c.stroke(); }
      else if (r.kind === 'boss') { c.beginPath(); c.moveTo(cx, cy - 9); c.lineTo(cx + 9, cy); c.lineTo(cx, cy + 9); c.lineTo(cx - 9, cy); c.closePath(); c.stroke(); }
      else if (r.kind === 'fight' && !r.cleared) { c.beginPath(); c.moveTo(cx - 5, cy - 5); c.lineTo(cx + 5, cy + 5); c.moveTo(cx + 5, cy - 5); c.lineTo(cx - 5, cy + 5); c.stroke(); }
    }
    c.setLineDash([]);
    lv.doors.forEach(d => { c.fillStyle = d.open ? 'rgba(170,240,220,0.8)' : '#ff6a4a'; for (const i of d.cells) c.fillRect((i % lv.W) * s, ((i / lv.W) | 0) * s, s, s); });
    if (!lv.boss && lv.lift.active) { c.strokeStyle = `rgba(255,208,96,${0.6 + 0.4 * Math.sin(t * 6)})`; c.beginPath(); c.arc(lv.lift.x / CELL * s, lv.lift.z / CELL * s, 7, 0, 7); c.stroke(); }
    c.fillStyle = '#ff6a4a';
    for (const f of g.foes) if (!f.dead) c.fillRect(f.x / CELL * s - 2.5, f.z / CELL * s - 2.5, 5, 5);
    c.restore();
    // the courier: a small arrow along the aim
    c.save(); c.translate(W / 2, H / 2); c.rotate(-g.p.aimYaw + Math.PI);
    c.fillStyle = '#ffd060'; c.beginPath(); c.moveTo(0, -7); c.lineTo(5, 5); c.lineTo(0, 2); c.lineTo(-5, 5); c.closePath(); c.fill();
    c.restore();
  }
}

// ------------------------------------------------------------------- menus
export interface MenuItem { label: string; act: () => void; hint?: string; desc?: string; icon?: string; dim?: boolean; value?: () => string; left?: () => void; right?: () => void }

export class Menu {
  el = $('menu');
  private items: MenuItem[] = [];
  private sel = 0;
  private btns: HTMLElement[] = [];
  open = false;
  get index() { return this.sel; }
  show(title: string, sub: string, items: MenuItem[], cls = '', sel = 0) {
    this.items = items; this.sel = Math.max(0, Math.min(items.length - 1, sel)); this.open = true;
    this.el.className = 'on ' + cls;
    this.el.innerHTML = `<div class="mtitle">${title}</div>${sub ? `<div class="msub">${sub}</div>` : ''}<div class="mlist"></div>${items.some(it => it.desc) ? '<div class="mdesc"></div>' : ''}`;
    const list = this.el.querySelector('.mlist')!;
    this.btns = items.map((it, i) => {
      const b = document.createElement('div'); b.className = 'mitem';
      b.innerHTML = `${it.icon ? `<img src="${it.icon}" alt="">` : ''}<span>${it.label}</span>${it.value ? `<em>${it.value()}</em>` : ''}`;
      if (it.dim) b.classList.add('dim');
      b.addEventListener('pointerenter', e => { if ((e as PointerEvent).pointerType === 'mouse' && this.sel !== i) { this.sel = i; this.paint(); audio.play('tick'); } });
      b.addEventListener('click', () => { this.sel = i; this.choose(); });
      list.appendChild(b); return b;
    });
    this.paint();
  }
  hide() { this.open = false; this.el.className = ''; this.el.innerHTML = ''; }
  private paint() {
    this.btns.forEach((b, i) => { b.classList.toggle('sel', i === this.sel); const it = this.items[i]; if (it.value) b.querySelector('em')!.textContent = it.value(); });
    const d = this.el.querySelector('.mdesc'); if (d) d.innerHTML = this.items[this.sel]?.desc ?? '';
    if (this.el.classList.contains('shop')) this.btns[this.sel]?.scrollIntoView({ block: 'nearest' });
  }
  private choose() { const it = this.items[this.sel]; audio.unlock(); audio.play('chime'); it.act(); if (this.open) this.paint(); }
  input(m: MenuInput, onBack?: () => void) {
    if (!this.open) return;
    if (m.dy) { this.sel = (this.sel + m.dy + this.items.length) % this.items.length; audio.play('tick'); this.paint(); }
    const it = this.items[this.sel];
    if (m.dx && (it.left || it.right)) { (m.dx < 0 ? it.left : it.right)?.(); audio.play('tick'); this.paint(); }
    else if (m.confirm) this.choose();
    else if (m.back && onBack) { audio.play('tick'); onBack(); }
  }
}
