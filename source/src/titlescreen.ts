// The opening cinematic (five shots, ~36 s), the PRESS START screen and the living title behind the menu.
import * as THREE from 'three';
import { TitleFx } from './render/titlefx';
import { audio } from './audio/audio';
import { INTRO_SUB, SISTER } from './story';
import titleImg from '../art/ui/title.jpg';

const introArt = import.meta.glob('../art/intro/*.jpg', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const logoArt = import.meta.glob('../art/ui/logo.{png,jpg}', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const art = (n: string) => introArt[`../art/intro/${n}.jpg`];
const $ = (id: string) => document.getElementById(id)!;

type Phase = 'intro' | 'press' | 'menu' | 'off';
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class TitleScreen {
  fx: TitleFx;
  phase: Phase = 'off';
  private t = 0; private introT = 0;
  private cues = new Set<string>();
  private mx = 0; private my = 0;
  onPress?: () => void;
  constructor(renderer: THREE.WebGLRenderer) {
    const arts: Record<string, string> = { title: titleImg };
    for (const k of ['01-tether', '02-aoi', '02-warden', '03-ride', '04-gate']) if (art(k)) arts[k] = art(k);
    this.fx = new TitleFx(renderer, arts);
    this.fx.onThunder = d => setTimeout(() => audio.play('thunder', 0.5 + Math.random() * 0.5, 0.85 + Math.random() * 0.3), d * 1000);
    window.addEventListener('pointermove', e => { this.mx = e.clientX / innerWidth - 0.5; this.my = e.clientY / innerHeight - 0.5; });
    const logo = Object.values(logoArt)[0];
    if (logo) { ($('logoimg') as HTMLImageElement).src = logo; document.body.classList.add('paintedlogo'); document.querySelector('#logo i')!.textContent = 'CLIMB THE TETHER'; }
  }

  /** The living title: the key art with every effect on. */
  private titleLook() {
    this.fx.setArt('title');
    this.fx.look({ rain: 1, slant: -0.1, lamp: 1, search: 1, tether: 1, scarf: 1, darkY: 1, red: 0, static: 0, vhs: 1, fade: 0, par: 1, sky: 1 });
    this.fx.eye(0, 0, 0);
  }
  startIntro() {
    this.phase = 'intro'; this.introT = 0; this.cues.clear();
    $('title').classList.add('intro'); $('title').classList.remove('logo-in', 'press');
    this.sub('');
  }
  showPress(best: string) {
    this.phase = 'press';
    this.titleLook(); this.fx.cx = 0.42; this.fx.cy = 0.55; this.fx.zoom = 1.06;
    $('title').classList.remove('intro'); $('title').classList.add('logo-in', 'press');
    $('pressbest').innerHTML = best;
    this.sub('');
  }
  showMenu() {
    this.phase = 'menu';
    this.titleLook();
    $('title').classList.remove('intro', 'press'); $('title').classList.add('logo-in');
  }
  hide() { this.phase = 'off'; $('title').classList.remove('intro', 'press', 'logo-in'); this.sub(''); }
  skip() { if (this.phase === 'intro') { audio.play('tape'); this.introDone(); } }
  private introDone() { this.phase = 'press'; this.onPress?.(); }

  private sub(text: string, cls = '') {
    const el = $('isub');
    if (el.dataset.t === text + cls) return;
    el.dataset.t = text + cls; el.className = cls; el.innerHTML = text;
  }
  private cue(name: string, at: number, fn: () => void) { if (this.introT >= at && !this.cues.has(name)) { this.cues.add(name); fn(); } }

  update(dt: number) {
    this.t += dt;
    if (this.phase === 'off') return;
    if (this.phase === 'intro') this.intro(dt);
    else {
      // gentle parallax: a slow drift plus the mouse
      this.fx.parX = Math.sin(this.t * 0.11) * 0.006 + this.mx * 0.014;
      this.fx.parY = Math.cos(this.t * 0.08) * 0.004 + this.my * 0.01;
    }
    this.fx.render(this.t, dt, this.phase !== 'intro');
  }

  private intro(dt: number) {
    const T = (this.introT += dt);
    const fx = this.fx;
    fx.parX = fx.parY = 0;
    if (T < 9) {
      // 1 · the storm: pan up the tether while its lights die floor by floor
      fx.setArt('01-tether');
      const k = ease(T / 9);
      fx.zoom = 1; fx.cx = 0.5; fx.cy = lerp(0.85, 0.12, k);
      fx.look({ rain: 1, slant: -0.18, lamp: -1, search: 0, tether: 0, scarf: 0, darkY: lerp(1.05, -0.05, ease((T - 1.5) / 7)), red: 0, static: 0, vhs: 1, par: 0, sky: 0, fade: Math.max(1 - T / 1.2, T > 8.4 ? (T - 8.4) / 0.6 : 0) });
      this.cue('s1', 0, () => audio.play('thunder', 0.4, 0.7));
      this.cue('l1', 1.6, () => fx.strike());
      this.cue('l2', 5.6, () => fx.strike());
      this.sub(T > 2 && T < 8 ? INTRO_SUB.storm : '', 'film');
    } else if (T < 18) {
      // 2 · the nightly broadcast: her twelve seconds, cut off mid-word
      const s = T - 9;
      const glitch = s > 7.1 && s < 7.45;
      fx.setArt(glitch ? '02-warden' : '02-aoi');
      fx.zoom = 0.74 + s * 0.008; fx.cx = 0.5; fx.cy = 0.5;
      const st = s < 1 ? 1 - s * 0.85 : s > 7.45 ? Math.min(1, 0.4 + (s - 7.45) * 0.8) : glitch ? 0.45 : 0.12 + Math.max(0, Math.sin(s * 9) - 0.85) * 2;
      fx.look({ rain: 0, lamp: -1, search: 0, tether: 0, scarf: 0, darkY: 1, red: glitch ? 0.6 : 0, static: st, vhs: 1.6, par: 0, sky: 0, fade: s > 8.4 ? (s - 8.4) / 0.6 : 0 });
      this.cue('s2', 9, () => audio.play('static', 1, 0.8));
      this.cue('s2b', 16.1, () => { audio.play('static', 1, 0.5); audio.play('tape'); });
      const line = INTRO_SUB.radio;
      const n = Math.max(0, Math.min(line.length, Math.floor((s - 1.2) * 13)));
      this.sub(s > 1 && s < 8.2 ? `<span class="who">${SISTER} · CROWN DECK · NIGHTLY BROADCAST</span>${line.slice(0, n)}` : '', 'radio');
    } else if (T < 25.5) {
      // 3 · the ride through the rain
      const s = T - 18;
      if (fx.has('03-ride')) { fx.setArt('03-ride'); fx.zoom = 1.18; fx.cx = lerp(0.3, 0.7, s / 7.5); fx.cy = 0.5; }
      else { fx.setArt('title'); fx.zoom = 1.3; fx.cx = lerp(0.6, 0.85, s / 7.5); fx.cy = 0.45; }
      fx.look({ rain: 1.4, slant: 0.55, lamp: -1, search: 0, tether: 0, scarf: 0, darkY: 1, red: 0, static: s < 0.3 ? 1 - s / 0.3 : 0, vhs: 1, par: 0, sky: 1, fade: s > 7 ? (s - 7) / 0.5 : 0 });
      this.cue('s3', 18.1, () => audio.play('bike'));
      this.sub(s > 1.5 && s < 7 ? INTRO_SUB.ride : '', 'film');
    } else if (T < 31.5) {
      // 4 · the gate slams, lockdown, an eye opens
      const s = T - 25.5;
      if (fx.has('04-gate')) { fx.setArt('04-gate'); fx.cx = 0.5; fx.cy = 0.5; }
      else { fx.setArt('title'); fx.cx = 0.8; fx.cy = 0.6; }
      fx.zoom = lerp(1.3, 1.08, ease(s / 6));
      const shake = s > 0.25 && s < 0.9 ? (0.9 - s) * 0.02 : 0;
      fx.cx += (Math.random() - 0.5) * shake; fx.cy += (Math.random() - 0.5) * shake;
      fx.look({ rain: 1, slant: -0.1, lamp: -1, search: 0, tether: 0, scarf: 0, darkY: 1, red: s > 0.4 ? 0.3 + 0.22 * Math.sin(s * 6.5) : 0, static: 0, vhs: 1, par: 0, sky: 1, fade: s > 5.5 ? (s - 5.5) / 0.5 : 0 });
      fx.eye(0.512, 0.175, s > 2.4 ? Math.min(1, (s - 2.4) * 1.5) * (Math.random() < 0.06 ? 0.3 : 1) : 0);
      this.cue('slam', 25.75, () => { audio.play('slam'); fx.strike(false); });
      this.cue('alarm', 26.3, () => audio.play('alarm'));
      this.cue('alarm2', 27.4, () => audio.play('alarm'));
      this.cue('eye', 27.9, () => audio.play('foeRing', 0.8, 0.6));
      this.sub(s > 0.5 && s < 5.6 ? INTRO_SUB.gate : '', 'stencil');
    } else if (T < 37) {
      // 5 · the courier draws; lightning; the logo slams in
      const s = T - 31.5;
      this.titleLook();
      fx.zoom = lerp(1.55, 1.06, ease((s - 0.2) / 3.6)); fx.cx = lerp(0.27, 0.42, ease((s - 0.2) / 3.6)); fx.cy = lerp(0.52, 0.55, ease(s / 3.6));
      fx.look({ fade: s < 0.4 ? 1 - s / 0.4 : 0, par: 0 });
      this.cue('l5', 32.6, () => fx.strike());
      this.cue('logo', 33.4, () => { $('title').classList.add('logo-in'); audio.play('sting'); audio.play('boom', 0.6, 0.6); });
      this.sub('');
    } else this.introDone();
  }
}
