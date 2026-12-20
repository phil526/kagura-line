import { icon } from './icons';
// Keyboard + mouse, gamepads and touch (twin sticks or a D-pad), merged into one player input.
import { XBOX } from './platform';

/** ax/az: aim. aimMode 's' = a screen direction (x right, y down) from a stick or the arrow keys, 'w' = a world direction,
 *  'p' = a point on screen (px, py) such as the mouse cursor: the game turns these into a world aim through the camera. */
export interface PlayerInput { mx: number; mz: number; ax: number; az: number; fire: boolean; roll: boolean; pulse: boolean; surge: boolean; swap: boolean; aimed: boolean; aimMode: 's' | 'w' | 'p'; px: number; py: number }
export interface MenuInput { dx: number; dy: number; confirm: boolean; back: boolean; pause: boolean }

const DEAD = 0.22;
const stick = (x: number, y: number): [number, number] => {
  const l = Math.hypot(x, y);
  if (l < DEAD) return [0, 0];
  const k = Math.min(1, (l - DEAD) / (0.92 - DEAD)) / l;
  return [x * k, y * k];
};
const blank = (): PlayerInput => ({ mx: 0, mz: 0, ax: 0, az: 0, fire: false, roll: false, pulse: false, surge: false, swap: false, aimed: false, aimMode: 's', px: 0, py: 0 });

interface TouchStick { id: number; ox: number; oy: number; x: number; y: number; el: HTMLElement; knob: HTMLElement }

export class Input {
  private keys = new Set<string>();
  private mouseX = 0; private mouseY = 0; private mouseDown = false; private rightDown = false; mouseActive = false;
  /** Last touch, so the mouse events a phone or iPad fakes after a tap are ignored. */
  private lastTouch = -1e9;
  private fakeMouse() { return performance.now() - this.lastTouch < 1200; }
  private menu: MenuInput = { dx: 0, dy: 0, confirm: false, back: false, pause: false };
  private padPrev: Record<number, { x: number; y: number; a: boolean; b: boolean; start: boolean; t: number }> = {};
  private moveStick: TouchStick | null = null;
  private aimStick: TouchStick | null = null;
  private tBtn = { roll: false, pulse: false, surge: false, swap: false };
  /** 0.9.0: the touch SWAP pad (shown only when a heavy weapon is owned). */
  swapBtn: HTMLElement | null = null;
  touchUsed = false;
  touchDevice = false;
  padUsed = XBOX;
  private axisSeen: Record<number, boolean[]> = {};
  private mouseMovedAt = -1e9;
  /** Set by the game: screen point -> ground point. */
  screenToGround: (x: number, y: number) => { x: number; z: number } | null = () => null;
  /** Set by the game: the nearest foe's direction from the player, for aim assist. */
  nearestFoe: () => [number, number] | null = () => null;
  playerPos: () => { x: number; z: number } = () => ({ x: 0, z: 0 });

  constructor(private canvas: HTMLElement, private touchLayer: HTMLElement) {
    window.addEventListener('keydown', e => {
      if (e.key && e.key.startsWith('Gamepad')) {
        e.preventDefault();
        if (e.repeat || this.pads().length) return;
        switch (e.key) {
          case 'GamepadDPadUp': case 'GamepadLeftThumbstickUp': this.menu.dy = -1; break;
          case 'GamepadDPadDown': case 'GamepadLeftThumbstickDown': this.menu.dy = 1; break;
          case 'GamepadDPadLeft': case 'GamepadLeftThumbstickLeft': this.menu.dx = -1; break;
          case 'GamepadDPadRight': case 'GamepadLeftThumbstickRight': this.menu.dx = 1; break;
          case 'GamepadA': this.menu.confirm = true; break;
          case 'GamepadB': this.menu.back = true; break;
          case 'GamepadMenu': case 'GamepadView': this.menu.pause = true; break;
        }
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      switch (e.code) {
        case 'ArrowUp': case 'KeyW': this.menu.dy = -1; break;
        case 'ArrowDown': case 'KeyS': this.menu.dy = 1; break;
        case 'ArrowLeft': case 'KeyA': this.menu.dx = -1; break;
        case 'ArrowRight': case 'KeyD': this.menu.dx = 1; break;
        case 'Enter': case 'Space': this.menu.confirm = true; break;
        case 'Escape': this.menu.back = true; this.menu.pause = true; break;
        case 'KeyP': this.menu.pause = true; break;
      }
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; this.rightDown = false; });
    window.addEventListener('mousemove', e => { if (this.fakeMouse()) return; this.mouseX = e.clientX; this.mouseY = e.clientY; if (!XBOX) this.mouseActive = true; this.mouseMovedAt = performance.now(); });
    // on window, not the canvas: in play the touch layer covers the canvas and would swallow the click
    window.addEventListener('mousedown', e => {
      if (this.fakeMouse()) return;
      const t = e.target as HTMLElement;
      if (t !== canvas && (!t.closest('#touch') || t.closest('.tbtn'))) return;
      this.mouseX = e.clientX; this.mouseY = e.clientY; if (!XBOX) this.mouseActive = true; this.padUsed = false;
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.rightDown = true;
    });
    window.addEventListener('mouseup', e => { if (e.button === 0) this.mouseDown = false; if (e.button === 2) this.rightDown = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.getElementById('touch')?.addEventListener('contextmenu', e => e.preventDefault());
    this.initTouch();
  }

  get pointerMoving(): boolean { return performance.now() - this.mouseMovedAt < 4000; }

  // ---------------------------------------------------------------- touch
  dpad = false;
  private dpadEl: HTMLElement | null = null;
  setDpad(on: boolean) { this.dpad = on; this.touchLayer.classList.toggle('dp', on); }
  private dpadDir(s: TouchStick): [number, number] {
    const dx = s.x - s.ox, dy = s.y - s.oy;
    if (Math.hypot(dx, dy) < (this.dpadEl?.offsetWidth || 160) * 0.12) return [0, 0];
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
  }
  private makeStick(cls: string, label: string) {
    const el = document.createElement('div'); el.className = 'tstick ' + cls;
    const knob = document.createElement('div'); knob.className = 'tknob'; el.appendChild(knob);
    const tag = document.createElement('span'); tag.className = 'tlabel'; tag.textContent = label; el.appendChild(tag);
    this.touchLayer.appendChild(el);
    return { el, knob };
  }
  private initTouch() {
    const layer = this.touchLayer;
    const mv = this.makeStick('move', 'MOVE'), am = this.makeStick('aim', 'AIM + FIRE');
    const dp = document.createElement('div'); dp.className = 'tdpad';
    dp.innerHTML = '<b></b><i class="u"></i><i class="r"></i><i class="d"></i><i class="l"></i>';
    layer.appendChild(dp); this.dpadEl = dp;
    const arms = Array.from(dp.querySelectorAll('i')) as HTMLElement[];
    const showArms = (x: number, y: number) => { for (const a of arms) a.classList.toggle('on', (a.className.startsWith('u') && y < 0) || (a.className.startsWith('d') && y > 0) || (a.className.startsWith('l') && x < 0) || (a.className.startsWith('r') && x > 0)); };
    this.touchDevice = !XBOX && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    if (this.touchDevice) layer.classList.add('used');
    const btns: Record<string, HTMLElement> = {};
    // glass hex pads with the painted icon and a cooldown ring (0.4.0; Philip wanted this game off the usual arcade buttons)
    for (const [k, label] of [['roll', 'ROLL'], ['pulse', 'PULSE'], ['surge', 'SURGE'], ['swap', 'SWAP']] as const) {
      const b = document.createElement('div'); b.className = `tbtn tb-${k}`; b.dataset.k = k;
      b.innerHTML = `<i class="hx"></i><img src="${icon(k)}" alt=""><i class="cd"></i><i class="ring"></i><span>${label}</span>`; layer.appendChild(b); btns[k] = b;
    }
    this.swapBtn = btns.swap;
    const R = 56;
    const place = (s: TouchStick) => {
      if (s.el === dp) { const [x, y] = this.dpadDir(s); showArms(x, y); return; }
      let dx = s.x - s.ox, dy = s.y - s.oy; const l = Math.hypot(dx, dy);
      if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
      s.el.style.left = s.ox + 'px'; s.el.style.top = s.oy + 'px'; s.el.classList.add('on');
      s.knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    const release = (s: TouchStick) => {
      if (s.el === dp) { showArms(0, 0); return; }
      s.el.classList.remove('on'); s.el.style.left = ''; s.el.style.top = ''; s.knob.style.transform = '';
    };
    const btnIds: Record<number, string> = {};
    layer.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      this.lastTouch = performance.now();
      this.touchUsed = true; this.mouseActive = false; this.padUsed = false; layer.classList.add('used');
      const t = (e.target as HTMLElement).closest('.tbtn') as HTMLElement | null;
      if (t) { const k = t.dataset.k as 'roll'; this.tBtn[k] = true; btnIds[e.pointerId] = k; t.classList.add('dn'); e.preventDefault(); return; }
      const left = e.clientX < window.innerWidth / 2;
      if (left && !this.moveStick && this.dpad) { const r = dp.getBoundingClientRect(); this.moveStick = { id: e.pointerId, ox: r.left + r.width / 2, oy: r.top + r.height / 2, x: e.clientX, y: e.clientY, el: dp, knob: dp }; place(this.moveStick); }
      else if (left && !this.moveStick) { this.moveStick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, ...mv }; place(this.moveStick); }
      else if (!left && !this.aimStick) { this.aimStick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, ...am }; place(this.aimStick); }
      e.preventDefault();
    });
    layer.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') this.lastTouch = performance.now();
      for (const s of [this.moveStick, this.aimStick]) if (s && s.id === e.pointerId) { s.x = e.clientX; s.y = e.clientY; place(s); }
    });
    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') this.lastTouch = performance.now();
      const k = btnIds[e.pointerId];
      if (k) { (this.tBtn as any)[k] = false; btns[k].classList.remove('dn'); delete btnIds[e.pointerId]; }
      if (this.moveStick && this.moveStick.id === e.pointerId) { release(this.moveStick); this.moveStick = null; }
      if (this.aimStick && this.aimStick.id === e.pointerId) { release(this.aimStick); this.aimStick = null; }
    };
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
    layer.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  }
  private touchVec(s: TouchStick | null): [number, number] {
    if (!s) return [0, 0];
    if (s.el === this.dpadEl) { const [x, y] = this.dpadDir(s); const n = Math.hypot(x, y) || 1; return [x / n, y / n]; }
    const R = 56; const dx = (s.x - s.ox) / R, dy = (s.y - s.oy) / R; const l = Math.hypot(dx, dy);
    if (l < 0.18) return [0, 0];
    return l > 1 ? [dx / l, dy / l] : [dx, dy];
  }

  // ---------------------------------------------------------------- pads
  pads(): Gamepad[] {
    const list = navigator.getGamepads ? ((globalThis as typeof globalThis & { TrocaderoPad?: { read(): ReturnType<Navigator['getGamepads']> } }).TrocaderoPad?.read() ?? navigator.getGamepads()) : [];
    const out: Gamepad[] = [];
    for (const p of list) if (p && p.connected && p.axes.length >= 2 && p.buttons.length >= 4) out.push(p);
    return out;
  }
  rumble(strong: number, weak: number, ms: number) {
    for (const p of this.pads()) { const a = (p as any).vibrationActuator; try { a?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch { /* ignore */ } }
  }
  private padInput(p: Gamepad): PlayerInput {
    const inp = blank();
    const [lx, ly] = stick(p.axes[0] || 0, p.axes[1] || 0);
    const seen = this.axisSeen[p.index] || (this.axisSeen[p.index] = []);
    const axis = (i: number) => { const v = p.axes[i] || 0; if (Math.abs(v) < 0.2) seen[i] = true; return p.mapping === 'standard' || seen[i] ? v : 0; };
    const [rx, ry] = stick(axis(2), axis(3));
    const btn = (i: number) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.35);
    inp.mx = lx; inp.mz = ly;
    if (p.mapping === 'standard') { if (btn(14)) inp.mx = -1; if (btn(15)) inp.mx = 1; if (btn(12)) inp.mz = -1; if (btn(13)) inp.mz = 1; }
    inp.ax = rx; inp.az = ry;
    const aiming = Math.hypot(rx, ry) > 0.3;
    inp.aimed = aiming;
    inp.fire = aiming || btn(7);
    inp.roll = btn(0) || btn(6);
    inp.pulse = btn(4) || btn(2);
    inp.surge = btn(5) || btn(1);
    inp.swap = btn(3);
    if (aiming || inp.fire || inp.roll || inp.pulse || inp.surge || inp.swap || Math.hypot(lx, ly) > 0.3) { this.padUsed = true; this.mouseActive = false; }
    return inp;
  }
  private pollPadMenu() {
    const now = performance.now();
    for (const p of this.pads()) {
      const prev = this.padPrev[p.index] || (this.padPrev[p.index] = { x: 0, y: 0, a: false, b: false, start: false, t: 0 });
      const btn = (i: number) => !!p.buttons[i] && p.buttons[i].pressed;
      let x = Math.abs(p.axes[0]) > 0.55 ? Math.sign(p.axes[0]) : 0;
      let y = Math.abs(p.axes[1]) > 0.55 ? Math.sign(p.axes[1]) : 0;
      if (p.mapping === 'standard') { if (btn(14)) x = -1; if (btn(15)) x = 1; if (btn(12)) y = -1; if (btn(13)) y = 1; }
      if ((x !== prev.x || y !== prev.y) || ((x || y) && now - prev.t > 260)) {
        if (x !== prev.x || now - prev.t > 260) this.menu.dx = x || this.menu.dx;
        if (y !== prev.y || now - prev.t > 260) this.menu.dy = y || this.menu.dy;
        prev.t = now;
      }
      prev.x = x; prev.y = y;
      const a = btn(0), b = btn(1), start = btn(9) || btn(8) || (btn(10) && btn(11));
      if (a && !prev.a) { this.menu.confirm = true; this.padUsed = true; }
      if (b && !prev.b) this.menu.back = true;
      if (start && !prev.start) { this.menu.pause = true; this.padUsed = true; }
      prev.a = a; prev.b = b; prev.start = start;
    }
  }
  takeMenu(): MenuInput {
    this.pollPadMenu();
    const m = this.menu;
    this.menu = { dx: 0, dy: 0, confirm: false, back: false, pause: false };
    return m;
  }

  // ---------------------------------------------------------------- game
  private keyboard(): PlayerInput {
    const has = (c: string) => this.keys.has(c), inp = blank();
    inp.mx = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0);
    inp.mz = (has('KeyS') ? 1 : 0) - (has('KeyW') ? 1 : 0);
    inp.roll = has('Space') || has('ShiftLeft') || has('ShiftRight');
    inp.pulse = has('KeyQ') || this.rightDown;
    inp.surge = has('KeyE') || has('KeyF');
    inp.swap = has('KeyR') || has('Tab');
    const ax = (has('ArrowRight') ? 1 : 0) - (has('ArrowLeft') ? 1 : 0);
    const az = (has('ArrowDown') ? 1 : 0) - (has('ArrowUp') ? 1 : 0);
    if (ax || az) { const l = Math.hypot(ax, az); inp.ax = ax / l; inp.az = az / l; inp.fire = true; inp.aimed = true; this.mouseActive = false; return inp; }
    if (this.mouseActive && !this.fakeMouse()) {
      const g = this.screenToGround(this.mouseX, this.mouseY), p = this.playerPos();
      if (g) { const dx = g.x - p.x, dz = g.z - p.z, l = Math.hypot(dx, dz); if (l > 0.2) { inp.ax = dx / l; inp.az = dz / l; inp.aimed = true; inp.aimMode = 'p'; inp.px = this.mouseX; inp.py = this.mouseY; } }
      inp.fire = this.mouseDown;
    }
    if (has('KeyJ') || has('ControlLeft')) inp.fire = true;
    return inp;
  }
  private lastTouchAim: [number, number] | null = null;
  private touch(): PlayerInput {
    const inp = blank();
    const [mx, mz] = this.touchVec(this.moveStick);
    inp.mx = mx; inp.mz = mz;
    // 0.4.1 (Philip's iPad video: the gun swung to enemies instead of following his thumb): the aim stick never
    // hands over to auto-aim. A tiny push already aims, and a thumb resting in the middle keeps the last direction.
    const a = this.aimStick;
    if (a) {
      const dx = a.x - a.ox, dy = a.y - a.oy, l = Math.hypot(dx, dy);
      if (l > 5) this.lastTouchAim = [dx / l, dy / l];
      if (this.lastTouchAim) { inp.ax = this.lastTouchAim[0]; inp.az = this.lastTouchAim[1]; inp.aimed = true; }
    }
    inp.fire = !!a;
    inp.roll = this.tBtn.roll; inp.pulse = this.tBtn.pulse; inp.surge = this.tBtn.surge; inp.swap = this.tBtn.swap;
    return inp;
  }
  private merge(a: PlayerInput, b: PlayerInput): PlayerInput {
    const out = blank();
    if (Math.hypot(a.mx, a.mz) >= Math.hypot(b.mx, b.mz)) { out.mx = a.mx; out.mz = a.mz; } else { out.mx = b.mx; out.mz = b.mz; }
    const pick = b.aimed && !a.aimed ? b : a.aimed && !b.aimed ? a : b.fire && !a.fire ? b : a;
    out.ax = pick.ax; out.az = pick.az; out.aimMode = pick.aimMode; out.px = pick.px; out.py = pick.py; out.aimed = a.aimed || b.aimed;
    out.fire = a.fire || b.fire; out.roll = a.roll || b.roll; out.pulse = a.pulse || b.pulse; out.surge = a.surge || b.surge; out.swap = a.swap || b.swap;
    return out;
  }
  poll(): PlayerInput {
    let inp = this.merge(this.keyboard(), this.touch());
    for (const p of this.pads()) inp = this.merge(inp, this.padInput(p));
    // Firing with no aim given (fire key, touch tap, trigger): aim at the nearest foe.
    if (!inp.aimed && !this.aimStick) {
      const f = this.nearestFoe();
      if (f && (inp.fire || !this.mouseActive)) { inp.ax = f[0]; inp.az = f[1]; inp.aimMode = 'w'; }
      else if (Math.hypot(inp.mx, inp.mz) > 0.2) { const l = Math.hypot(inp.mx, inp.mz); inp.ax = inp.mx / l; inp.az = inp.mz / l; inp.aimMode = 'w'; }
    }
    return inp;
  }
}
