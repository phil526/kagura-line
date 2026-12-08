// Sound: effects worked out once into buffers (the PALAX toolkit) and a synth score played by a step sequencer.
// Temporary until recorded sounds are chosen; nothing here is a recording.
import { type Buf, SR, amp, decay, drive, fade, filt, fm, grains, mix, noise, norm, osc, pluck, rng, slide, clang, comb } from './palaxdsp';
import { CHIME_LEVEL, menuChime, menuTick } from './chimes';

const done = (x: Buf, peak = 0.9) => fade(norm(filt(x, 'hp', 30), peak), 0.001, 0.02);

function makeSfx(): Record<string, Buf> {
  const r = rng(77);
  return {
    shot: done(mix([amp(filt(noise(0.09, r), 'bp', slide(3200, 900, 0.03), 1.2), decay(0.025)), 0.9], [amp(osc(0.08, slide(900, 160, 0.02), 'sq'), decay(0.018)), 0.35]), 0.55),
    shotBig: done(mix([amp(filt(noise(0.16, r), 'lp', slide(5000, 600, 0.05)), decay(0.05)), 1], [amp(osc(0.14, slide(300, 60, 0.04), 'saw'), decay(0.05)), 0.5]), 0.7),
    foeShot: done(amp(fm(0.16, slide(1400, 500, 0.08), 1.5, decay(0.05)), decay(0.06)), 0.35),
    foeRing: done(amp(fm(0.4, slide(300, 700, 0.15), 2.01, decay(0.15)), pluck(0.01, 0.15)), 0.45),
    hit: done(mix([amp(filt(noise(0.05, r), 'hp', 2500), decay(0.01)), 0.6], [amp(osc(0.05, 1800, 'tri'), decay(0.012)), 0.4]), 0.4),
    clank: done(comb(amp(clang(0.25, 520, [1, 2.7, 5.4], 0.05, r), decay(0.06)), 0.004, 0.4), 0.45),
    boom: done(drive(mix([amp(filt(noise(1.4, r, 'brown'), 'lp', slide(1800, 120, 0.3)), pluck(0.004, 0.35)), 1], [amp(osc(0.8, slide(110, 32, 0.25)), pluck(0.002, 0.3)), 0.8], [grains(1.2, 40, r, { from: 0.05, f0: 800, f1: 4000 }), 0.25]), 1.6), 0.95),
    pop: done(mix([amp(filt(noise(0.3, r), 'lp', slide(3000, 400, 0.08)), decay(0.07)), 1], [grains(0.3, 14, r, { f0: 1500, f1: 6000 }), 0.4]), 0.7),
    roll: done(amp(filt(noise(0.25, r, 'pink'), 'bp', slide(600, 2400, 0.15), 1.5), pluck(0.04, 0.08)), 0.4),
    hurt: done(drive(mix([amp(osc(0.25, slide(420, 120, 0.12), 'saw'), decay(0.08)), 0.7], [amp(filt(noise(0.2, r), 'lp', 1500), decay(0.05)), 0.6]), 2), 0.75),
    pulse: done(mix([amp(osc(0.9, slide(80, 900, 0.25), 'saw'), pluck(0.01, 0.25)), 0.4], [amp(filt(noise(0.9, r), 'bp', slide(400, 4000, 0.3), 2), pluck(0.02, 0.3)), 0.7], [amp(osc(0.9, 60), pluck(0.002, 0.2)), 0.6]), 0.85),
    surge: done(mix([amp(fm(1.8, slide(60, 220, 0.6), 3.01, slide(8, 1, 0.8)), pluck(0.05, 0.7)), 0.8], [amp(filt(noise(1.8, r), 'bp', slide(300, 6000, 0.8), 1.5), pluck(0.3, 0.6)), 0.6], [grains(1.8, 80, r, { f0: 2000, f1: 9000 }), 0.3]), 0.95),
    zap: done(amp(mix([osc(0.2, slide(2400, 300, 0.05), 'sq'), 0.4], [filt(noise(0.2, r), 'hp', 3000), 0.6]), decay(0.06)), 0.5),
    pickup: done(mix([amp(osc(0.3, 880, 'tri'), pluck(0.002, 0.08)), 0.6], [amp(osc(0.3, 1320, 'tri'), (t: number) => (t > 0.07 ? Math.exp(-(t - 0.07) / 0.1) : 0)), 0.6], [amp(osc(0.3, 1760, 'tri'), (t: number) => (t > 0.14 ? Math.exp(-(t - 0.14) / 0.1) : 0)), 0.5]), 0.6),
    door: done(mix([amp(filt(noise(0.9, r, 'brown'), 'lp', 500), pluck(0.05, 0.3)), 1], [amp(clang(0.9, 120, [1, 2.3, 4.1], 0.4, r), pluck(0.01, 0.3)), 0.4]), 0.7),
    alarm: done(amp(mix([osc(0.8, (t: number) => (Math.floor(t * 6) % 2 ? 660 : 880), 'sq'), 0.5]), (t: number) => Math.min(1, t * 30) * Math.max(0, 1 - t / 0.8)), 0.35),
    lift: done(mix([amp(osc(1.6, slide(60, 240, 0.8), 'saw'), pluck(0.3, 0.8)), 0.5], [amp(filt(noise(1.6, r, 'pink'), 'lp', slide(300, 2000, 0.8)), pluck(0.3, 0.8)), 0.6]), 0.7),
    bite: done(mix([amp(clang(0.15, 900, [1, 1.7, 3.1], 0.03, r), decay(0.04)), 0.7], [amp(filt(noise(0.1, r), 'bp', 2000), decay(0.02)), 0.6]), 0.55),
    charge: done(amp(osc(0.8, slide(200, 900, 0.5), 'saw'), (t: number) => Math.min(1, t * 3) * (t < 0.75 ? 1 : 0)), 0.35),
    spawn: done(amp(fm(0.5, slide(200, 1200, 0.3), 1.5, 2), pluck(0.2, 0.2)), 0.3),
    tick: menuTick(), chime: menuChime(),
    // story and title (0.2.0)
    static: done(mix([amp(filt(noise(0.5, r), 'bp', 2400, 0.8), (t: number) => (Math.sin(t * 90) > -0.3 ? 1 : 0.2) * Math.max(0, 1 - t / 0.5)), 1], [amp(grains(0.5, 30, r, { f0: 3000, f1: 8000 }), decay(0.3)), 0.4]), 0.45),
    thunder: done(drive(mix([amp(filt(noise(3.2, r, 'brown'), 'lp', slide(2400, 90, 0.6)), (t: number) => Math.min(1, t * 40) * Math.exp(-t / 1.1) * (0.7 + 0.3 * Math.sin(t * 13))), 1], [amp(filt(noise(0.3, r), 'hp', 1500), decay(0.06)), 0.5]), 1.4), 0.95),
    slam: done(drive(mix([amp(osc(1.2, slide(90, 30, 0.3)), pluck(0.002, 0.5)), 1], [amp(clang(1.2, 70, [1, 2.2, 3.9, 6.1], 0.6, r), pluck(0.002, 0.6)), 0.7], [amp(filt(noise(0.6, r, 'brown'), 'lp', 900), decay(0.15)), 0.8]), 1.8), 0.95),
    sting: done(mix([amp(osc(2.4, 110, 'saw'), pluck(0.005, 1.6)), 0.5], [amp(osc(2.4, 164.8, 'saw'), pluck(0.005, 1.6)), 0.4], [amp(osc(2.4, 220, 'sq'), pluck(0.005, 1.2)), 0.25], [amp(osc(2.4, 329.6, 'saw'), pluck(0.005, 1.4)), 0.3], [amp(filt(noise(2.4, r), 'bp', slide(6000, 500, 1.5), 1.5), pluck(0.002, 0.8)), 0.3]), 0.9),
    bike: done(amp(mix([osc(2.2, (t: number) => 70 + 50 * Math.sin(t * 2.6) + t * 30, 'saw'), 0.5], [filt(noise(2.2, r, 'pink'), 'bp', slide(500, 1600, 1.5), 1.2), 0.6]), (t: number) => Math.min(1, t * 1.5) * Math.max(0, 1 - Math.max(0, t - 1.4) / 0.8)), 0.6),
    tape: done(amp(osc(0.7, slide(900, 120, 0.6), 'sq'), (t: number) => Math.max(0, 1 - t / 0.7) * (0.6 + 0.4 * Math.sin(t * 200))), 0.3),
  };
}

const VOL: Record<string, number> = { shot: 0.22, shotBig: 0.3, foeShot: 0.22, foeRing: 0.3, hit: 0.2, clank: 0.25, boom: 0.7, pop: 0.45, roll: 0.3, hurt: 0.55, pulse: 0.6, surge: 0.75, zap: 0.35, pickup: 0.45, door: 0.4, alarm: 0.35, lift: 0.5, bite: 0.4, charge: 0.35, spawn: 0.18, tick: CHIME_LEVEL.tick, chime: CHIME_LEVEL.chime, static: 0.3, thunder: 0.8, slam: 0.85, sting: 0.7, bike: 0.55, tape: 0.3 };

export class Audio {
  ctx: AudioContext | null = null;
  private bufs: Record<string, AudioBuffer> = {};
  private sfxGain!: GainNode; private musGain!: GainNode;
  sfxVol = 0.8; musVol = 0.6;
  private last: Record<string, number> = {};
  private music: Music | null = null;

  /** Must run inside a user gesture the first time. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.sfxGain = this.ctx.createGain(); this.sfxGain.connect(this.ctx.destination);
      this.musGain = this.ctx.createGain(); this.musGain.connect(this.ctx.destination);
      this.setVol(this.sfxVol, this.musVol);
      const raw = makeSfx();
      for (const [k, b] of Object.entries(raw)) { const ab = this.ctx.createBuffer(1, b.length, SR); ab.copyToChannel(b as Float32Array<ArrayBuffer>, 0); this.bufs[k] = ab; }
      this.music = new Music(this.ctx, this.musGain);
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  setVol(s: number, m: number) { this.sfxVol = s; this.musVol = m; if (this.ctx) { this.sfxGain.gain.value = s; this.musGain.gain.value = m * 0.5; } }
  play(name: string, vol = 1, rate = 1, pan = 0) {
    if (!this.ctx || !this.bufs[name]) return;
    const now = this.ctx.currentTime;
    if (this.last[name] && now - this.last[name] < 0.03) return; // no machine-gun stacking
    this.last[name] = now;
    const s = this.ctx.createBufferSource(); s.buffer = this.bufs[name]; s.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
    const g = this.ctx.createGain(); g.gain.value = (VOL[name] ?? 0.4) * vol;
    let node: AudioNode = g;
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    s.connect(g); node.connect(this.sfxGain); s.start();
  }
  song(name: SongName | null) { this.music?.play(name); }
  duck(on: boolean) { if (this.ctx) this.musGain.gain.setTargetAtTime(on ? this.musVol * 0.2 : this.musVol * 0.5, this.ctx.currentTime, 0.2); }
  update() { this.music?.schedule(); }
}

// --------------------------------------------------------------------- music
export type SongName = 'title' | 'docks' | 'transit' | 'servers' | 'boss' | 'end';
interface Song { bpm: number; root: number; prog: number[][]; bass: number[]; arp: number[]; drums: string; lead?: number[]; pad: number }
const SONGS: Record<SongName, Song> = {
  // root in MIDI; prog = chord tones (semitones over root) per bar; bass and arp = 16-step patterns (index into chord, -1 rest)
  title: { bpm: 84, root: 45, prog: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -3, 0, 5], [-2, 2, 5, 9]], bass: [0, -1, -1, -1, -1, -1, 0, -1, -1, -1, -1, -1, 1, -1, -1, -1], arp: [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2], drums: 'k...............k.......s.......', pad: 0.5 },
  docks: { bpm: 112, root: 40, prog: [[0, 3, 7, 10], [0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 10]], bass: [0, -1, 0, 0, -1, 0, -1, 0, 0, -1, 0, 0, -1, 1, -1, 0], arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 3, 2, 1, 0], drums: 'k...h.s.k.k.h.s.k...h.s.k..kh.ss', lead: [12, -1, -1, 10, -1, 7, -1, -1, 10, -1, 12, -1, 15, -1, 14, -1], pad: 0.35 },
  transit: { bpm: 124, root: 42, prog: [[0, 4, 7, 11], [-3, 0, 4, 7], [-5, -1, 2, 7], [-7, -3, 0, 4]], bass: [0, 0, -1, 0, 0, -1, 0, 1, 0, 0, -1, 0, 0, -1, 2, 1], arp: [0, 2, 3, 2, 1, 3, 2, 3, 0, 2, 3, 2, 1, 3, 2, 1], drums: 'k.h.s.h.k.h.s.hhk.h.s.h.k.hks.h.', lead: [7, -1, 11, -1, 12, -1, 11, 7, -1, -1, 4, -1, 7, -1, -1, -1], pad: 0.3 },
  servers: { bpm: 100, root: 38, prog: [[0, 3, 7, 14], [1, 5, 8, 13], [0, 3, 7, 14], [-2, 2, 5, 12]], bass: [0, -1, -1, 0, -1, -1, 0, -1, 0, -1, -1, 0, -1, 1, -1, -1], arp: [3, 2, 1, 0, 3, 2, 1, 0, 3, 2, 1, 0, 3, 2, 1, 2], drums: 'k.....s...k...s.k.....s...k.k.s.', lead: [15, -1, -1, -1, 14, -1, 12, -1, -1, -1, 10, -1, 12, -1, -1, -1], pad: 0.45 },
  boss: { bpm: 140, root: 38, prog: [[0, 3, 6, 10], [0, 3, 6, 10], [1, 4, 8, 11], [-1, 3, 6, 9]], bass: [0, 0, 1, 0, 0, 1, 0, 2, 0, 0, 1, 0, 3, 2, 1, 0], arp: [0, 3, 1, 3, 2, 3, 1, 3, 0, 3, 1, 3, 2, 3, 2, 1], drums: 'k.hsk.hsk.hsk.ssk.hsk.hsk.hskkss', lead: [12, -1, 15, -1, 13, -1, 12, -1, 10, -1, 12, -1, 6, -1, 7, -1], pad: 0.25 },
  end: { bpm: 76, root: 45, prog: [[0, 4, 7, 11], [-3, 0, 4, 9], [-5, -1, 2, 7], [-7, -3, 0, 5]], bass: [0, -1, -1, -1, -1, -1, -1, -1, 1, -1, -1, -1, -1, -1, -1, -1], arp: [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 2, 1], drums: '................................', pad: 0.6 },
};

class Music {
  private song: Song | null = null; private name: SongName | null = null;
  private step = 0; private next = 0;
  private bus: GainNode; private noiseBuf: AudioBuffer;
  constructor(private ctx: AudioContext, out: GainNode) {
    this.bus = ctx.createGain(); this.bus.gain.value = 0.9;
    // a little echo for the 80s/90s anime sound
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.33; const fb = ctx.createGain(); fb.gain.value = 0.28; const wet = ctx.createGain(); wet.gain.value = 0.25;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    this.bus.connect(out); this.bus.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(wet); wet.connect(out);
    const n = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate); const d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = n;
  }
  play(name: SongName | null) {
    if (name === this.name) return;
    this.name = name; this.song = name ? SONGS[name] : null; this.step = 0; this.next = this.ctx.currentTime + 0.1;
  }
  schedule() {
    const s = this.song; if (!s) return;
    const spb = 60 / s.bpm / 4;
    while (this.next < this.ctx.currentTime + 0.2) {
      this.tick(s, this.step, this.next, spb);
      this.next += spb; this.step++;
    }
  }
  private note(t: number, midi: number, dur: number, type: OscillatorType, vol: number, cutoff = 3000, attack = 0.005) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff * 0.3), t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(f); f.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + 0.05);
  }
  private drum(t: number, k: string) {
    const c = this.ctx;
    if (k === 'k') { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.32); return; }
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; const f = c.createBiquadFilter(), g = c.createGain();
    if (k === 's') { f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8; g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); }
    else { f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); }
    src.connect(f); f.connect(g); g.connect(this.bus); src.start(t); src.stop(t + 0.25);
  }
  private tick(s: Song, step: number, t: number, spb: number) {
    const bar = Math.floor(step / 16) % s.prog.length, i = step % 16;
    const chord = s.prog[bar];
    if (i === 0) for (const n of chord) this.note(t, s.root + 24 + n, spb * 16, 'sawtooth', 0.035 * s.pad / 0.35, 1400, 0.4);
    const b = s.bass[i]; if (b >= 0) this.note(t, s.root + chord[b % chord.length] - (chord[b % chord.length] > 6 ? 12 : 0), spb * 1.8, 'sawtooth', 0.16, 900);
    const a = s.arp[i]; if (a >= 0) this.note(t, s.root + 24 + chord[a % chord.length] + (step % 32 >= 16 ? 12 : 0), spb * 0.9, 'square', 0.035, 2600);
    if (s.lead && (Math.floor(step / 64) % 2 === 1)) { const l = s.lead[i]; if (l >= 0) this.note(t, s.root + 24 + l, spb * 3, 'sawtooth', 0.05, 3200, 0.02); }
    const d = s.drums[(step % 32)]; if (d && d !== '.') this.drum(t, d);
  }
}

export const audio = new Audio();
