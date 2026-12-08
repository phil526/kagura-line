import { POWERS } from './powers';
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
  constructor() {
    ($('portrait') as HTMLImageElement).src = heroImg;
    ($('radioface') as HTMLImageElement).src = opImg;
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
    audio.play(who === 'op' ? 'tick' : 'static', 0.6, who === 'warden' ? 0.6 : 0.7);
  }
  banner(text: string, sub = '') {
    $('banner').innerHTML = `<b>${text}</b>${sub ? `<i>${sub}</i>` : ''}`;
    $('banner').classList.remove('on'); void $('banner').offsetWidth; $('banner').classList.add('on');
    this.bannerT = 2.2;
  }
  update(dt: number, g: Game) {
    const p = g.p;
    const z = zoneOf(g.floor);
    $('floor').textContent = `F${g.floor + 1}/${TOTAL_FLOORS}`;
    $('zone').textContent = z.boss ? 'THE CROWN' : `${z.zone.name} · DECK ${z.local + 1}`;
    $('score').textContent = String(g.score).padStart(7, '0');
    ($('hpbar') as HTMLElement).style.width = `${(p.hp / p.maxHp) * 100}%`;
    $('hpnum').textContent = String(Math.ceil(p.hp));
    $('hpbar').classList.toggle('low', p.hp < 30);
    ($('pulsebar') as HTMLElement).style.width = `${(1 - p.pulseCd / p.pulseMax) * 100}%`;
    $('pulse').classList.toggle('ready', p.pulseCd <= 0);
    ($('surgebar') as HTMLElement).style.width = `${p.surge}%`;
    $('surge').classList.toggle('ready', p.surge >= 100);
    $('chain').style.opacity = g.chain > 1 ? '1' : '0';
    $('chain').innerHTML = `×${g.chain}<i>CHAIN</i>`;
    $('status').textContent = g.status || (g.level.lift.active ? 'LIFT READY · STEP ON THE PAD' : '');
    $('status').style.opacity = $('status').textContent ? '1' : '0';
    const tags: string[] = [];
    const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
    if (p.power) tags.push(`<em style="--c:${hex(POWERS[p.power].col)}">${POWERS[p.power].name}${p.power === 'rail' ? ` <u style="width:${Math.min(1, p.rail / 0.7) * 3}em"></u>` : ''}<i>${Math.ceil(p.powerT)}s</i></em>`);
    for (const k of ['drone', 'slip', 'overclock', 'magnet', 'echo'] as const) if (p[k] > 0) tags.push(`<em style="--c:${hex(POWERS[k].col)}">${POWERS[k].name}<i>${Math.ceil(p[k])}s</i></em>`);
    if (p.shield > 0) tags.push(`<em style="--c:${hex(POWERS.shield.col)}">SHIELD<i>${'◆'.repeat(p.shield)}</i></em>`);
    const html = tags.join('');
    $('power').style.opacity = html ? '1' : '0';
    if (html && $('power').innerHTML !== html) $('power').innerHTML = html;
    document.body.classList.toggle('slip', p.slip > 0);
    const b = g.boss;
    $('bossbar').style.opacity = b && !b.dead ? '1' : '0';
    if (b) ($('bossfill') as HTMLElement).style.width = `${Math.max(0, b.hp / b.maxHp) * 100}%`;
    // radio typing
    if (this.radioText) {
      this.radioShown = Math.min(this.radioText.length, this.radioShown + dt * 55);
      $('radiotext').textContent = this.radioText.slice(0, Math.floor(this.radioShown));
      this.radioT -= dt;
      if (this.radioT <= 0) this.nextLine();
    }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').classList.remove('on'); }
    this.drawMini(g);
  }
  private miniLv: unknown = null; private corr: number[] = [];
  private drawMini(g: Game) {
    const lv = g.level, c = this.miniG, W = this.mini.width, H = this.mini.height;
    c.clearRect(0, 0, W, H);
    const s = 3.2, px = g.p.x / CELL, pz = g.p.z / CELL;
    c.save(); c.translate(W / 2 - px * s, H / 2 - pz * s);
    for (const r of lv.rooms) {
      c.fillStyle = r.cleared ? 'rgba(90,230,200,0.18)' : r.entered ? 'rgba(255,60,90,0.25)' : 'rgba(160,200,210,0.08)';
      c.strokeStyle = r.cleared ? 'rgba(90,230,200,0.7)' : r.entered ? 'rgba(255,80,110,0.8)' : 'rgba(160,200,210,0.35)';
      c.fillRect(r.x0 * s, r.z0 * s, r.w * s, r.h * s); c.strokeRect(r.x0 * s + 0.5, r.z0 * s + 0.5, r.w * s - 1, r.h * s - 1);
    }
    if (this.miniLv !== lv) {
      this.miniLv = lv; this.corr = [];
      for (let i = 0; i < lv.W * lv.H; i++) if (lv.cell[i] === C.FLOOR && !lv.roomAt(((i % lv.W) + 0.5) * CELL, (((i / lv.W) | 0) + 0.5) * CELL)) this.corr.push(i);
    }
    c.fillStyle = 'rgba(160,200,210,0.15)';
    for (const i of this.corr) c.fillRect((i % lv.W) * s, ((i / lv.W) | 0) * s, s, s);
    lv.doors.forEach(d => { c.fillStyle = d.open ? '#5fe0b0' : '#ff4060'; for (const i of d.cells) c.fillRect((i % lv.W) * s, ((i / lv.W) | 0) * s, s, s); });
    if (!lv.boss) { c.fillStyle = lv.lift.active ? '#40ffd0' : 'rgba(64,255,208,0.35)'; c.beginPath(); c.arc(lv.lift.x / CELL * s, lv.lift.z / CELL * s, 3, 0, 7); c.fill(); }
    c.fillStyle = '#ff4060';
    for (const f of g.foes) if (!f.dead) c.fillRect(f.x / CELL * s - 1.5, f.z / CELL * s - 1.5, 3, 3);
    c.restore();
    c.fillStyle = '#ffe070'; c.beginPath(); c.arc(W / 2, H / 2, 3, 0, 7); c.fill();
  }
}

// ------------------------------------------------------------------- menus
export interface MenuItem { label: string; act: () => void; hint?: string; value?: () => string; left?: () => void; right?: () => void }

export class Menu {
  el = $('menu');
  private items: MenuItem[] = [];
  private sel = 0;
  private btns: HTMLElement[] = [];
  open = false;
  show(title: string, sub: string, items: MenuItem[], cls = '') {
    this.items = items; this.sel = 0; this.open = true;
    this.el.className = 'on ' + cls;
    this.el.innerHTML = `<div class="mtitle">${title}</div>${sub ? `<div class="msub">${sub}</div>` : ''}<div class="mlist"></div>`;
    const list = this.el.querySelector('.mlist')!;
    this.btns = items.map((it, i) => {
      const b = document.createElement('div'); b.className = 'mitem';
      b.innerHTML = `<span>${it.label}</span>${it.value ? `<em>${it.value()}</em>` : ''}`;
      b.addEventListener('pointerenter', e => { if ((e as PointerEvent).pointerType === 'mouse' && this.sel !== i) { this.sel = i; this.paint(); audio.play('tick'); } });
      b.addEventListener('click', () => { this.sel = i; this.choose(); });
      list.appendChild(b); return b;
    });
    this.paint();
  }
  hide() { this.open = false; this.el.className = ''; this.el.innerHTML = ''; }
  private paint() { this.btns.forEach((b, i) => { b.classList.toggle('sel', i === this.sel); const it = this.items[i]; if (it.value) b.querySelector('em')!.textContent = it.value(); }); }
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
