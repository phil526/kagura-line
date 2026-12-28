// Sound (0.3.0): recorded effects and soundtrack made in Higgsfield (Mirelo takes for effects, ElevenLabs instrumentals
// for music). Effects are shaped into one-shots by tools/audio/shape.py and inlined; music streams from music/*.mp3 next
// to index.html through two <audio> elements, crossfaded at the loop. The old synth effects and step-sequencer score stay
// as the fallback (a file that fails to load or decode), and the PALAX menu tick and three-bell chime stay synth.
import { type Buf, SR, amp, decay, drive, fade, filt, fm, grains, mix, noise, norm, osc, pluck, rng, slide, clang, comb, hump } from './palaxdsp';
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

/** The 0.8.0 sounds, built a moment after the first tap so that tap does not stall. */
function makeSfx2(): Record<string, Buf> {
  const r = rng(808);
  return {
    // 0.8.0 sound pass (all synthesised in code, no credits)
    // 1: the mechanical half of a shot: bolt clack + a low body thump under the recorded crack
    clack: done(mix([amp(clang(0.09, 2300, [1, 1.9, 3.3], 0.012, r), decay(0.015)), 0.6], [amp(filt(noise(0.06, r), 'bp', 4200, 2), decay(0.008)), 0.5], [amp(osc(0.07, slide(180, 70, 0.02)), decay(0.025)), 0.7]), 0.6),
    // 2: new mechanics
    hiss: done(amp(filt(noise(1.2, r, 'pink'), 'hp', slide(5000, 1800, 0.5)), (t: number) => Math.min(1, t * 25) * Math.exp(-t / 0.5)), 0.6),
    cool: done(mix([amp(osc(0.6, 1568, 'tri'), pluck(0.002, 0.2)), 0.6], [amp(osc(0.6, 2349, 'sin'), (t: number) => (t > 0.06 ? Math.exp(-(t - 0.06) / 0.25) : 0)), 0.5], [amp(filt(noise(0.4, r), 'hp', 6000), decay(0.08)), 0.15]), 0.55),
    whoosh: done(amp(filt(noise(0.55, r, 'pink'), 'bp', (t: number) => 300 + 3800 * Math.sin(Math.min(1, t / 0.5) * Math.PI), 1.4), hump(0.55, 1.4)), 0.65),
    thud: done(drive(mix([amp(osc(0.45, slide(120, 38, 0.08)), pluck(0.002, 0.16)), 1], [amp(filt(noise(0.2, r, 'brown'), 'lp', 700), decay(0.05)), 0.8], [amp(clang(0.3, 210, [1, 2.4], 0.05, r), decay(0.04)), 0.25]), 1.7), 0.9),
    // 3: impacts by material
    hitMetal: done(comb(mix([amp(clang(0.3, 1150, [1, 2.76, 5.4, 8.9], 0.07, r), decay(0.08)), 0.7], [amp(filt(noise(0.04, r), 'hp', 3000), decay(0.006)), 0.5]), 0.0023, 0.35), 0.5),
    hitStone: done(mix([amp(filt(noise(0.18, r, 'brown'), 'lp', 1400), decay(0.03)), 1], [grains(0.25, 9, r, { from: 0.02, f0: 1800, f1: 5000, fall: 4 }), 0.5], [amp(osc(0.08, slide(160, 80, 0.02)), decay(0.02)), 0.4]), 0.5),
    hitGlass: done(mix([amp(clang(0.5, 2600, [1, 1.53, 2.38, 3.6], 0.09, r), decay(0.12)), 0.5], [grains(0.5, 22, r, { from: 0.01, f0: 4000, f1: 11000, fall: 3 }), 0.7]), 0.5),
    hitWood: done(mix([amp(filt(noise(0.12, r), 'bp', 900, 3), decay(0.025)), 1], [amp(osc(0.12, slide(320, 210, 0.02), 'tri'), decay(0.03)), 0.6], [grains(0.18, 5, r, { from: 0.02, f0: 1200, f1: 3000 }), 0.3]), 0.5),
    // 4: enemy movement
    servo: done(amp(mix([osc(0.28, (t: number) => 520 + 380 * Math.sin(Math.min(1, t / 0.28) * Math.PI), 'saw'), 0.3], [filt(noise(0.28, r), 'bp', 1800, 3), 0.4]), hump(0.28, 0.7)), 0.3),
    hydra: done(mix([amp(filt(noise(0.5, r, 'pink'), 'bp', slide(2400, 700, 0.25), 1.2), hump(0.5, 0.8)), 0.7], [amp(osc(0.5, slide(70, 45, 0.3), 'saw'), hump(0.5, 1)), 0.4]), 0.5),
    rotor: done(amp(filt(noise(0.45, r, 'pink'), 'bp', 260, 1.6), (t: number) => (0.35 + 0.65 * Math.max(0, Math.sin(t * 2 * Math.PI * 22))) * hump(0.45, 0.4)(t)), 0.5),
    // 7: explosion tails
    debris: done(mix([grains(1.6, 46, r, { from: 0.05, f0: 1400, f1: 7000, fall: 2.5 }), 0.8], [amp(filt(noise(1.6, r, 'brown'), 'lp', 300), (t: number) => Math.min(1, t * 4) * Math.exp(-t / 0.6)), 0.5]), 0.6),
    rumble: done(amp(filt(noise(2.6, r, 'brown'), 'lp', slide(400, 60, 1.2)), (t: number) => Math.min(1, t * 6) * Math.exp(-t / 0.9)), 0.8),
    ear: done(amp(osc(2.2, 3720, 'sin'), (t: number) => Math.min(1, t * 8) * Math.exp(-t / 0.7)), 0.25),
    // 8: footsteps by surface
    stepWet: done(mix([amp(filt(noise(0.16, r), 'bp', slide(2600, 1200, 0.05), 1.4), pluck(0.004, 0.03)), 1], [grains(0.16, 6, r, { from: 0.01, f0: 2500, f1: 6000 }), 0.5]), 0.4),
    stepMetal: done(mix([amp(clang(0.18, 340, [1, 2.4, 4.6], 0.04, r), decay(0.04)), 0.5], [amp(filt(noise(0.06, r, 'brown'), 'lp', 900), decay(0.015)), 0.7]), 0.4),
    // 9: low health
    heart: done(mix([amp(osc(0.5, slide(70, 42, 0.05)), (t: number) => Math.exp(-t / 0.07) * (t < 0.2 ? 1 : 0)), 1], [amp(osc(0.5, slide(62, 38, 0.05)), (t: number) => (t > 0.2 ? Math.exp(-(t - 0.2) / 0.08) * 0.7 : 0)), 1]), 0.9),
    breath: done(amp(filt(noise(0.9, r, 'pink'), 'bp', (t: number) => 700 + 500 * Math.sin(t * 3.4), 1.1), (t: number) => hump(0.38, 1.2)(t) * 0.8 + hump(0.5, 1.4)(t - 0.4)), 0.45),
    // 10: music stings (sit on the music bus)
    waveSting: done(mix([amp(osc(1.1, 220, 'saw'), pluck(0.004, 0.4)), 0.4], [amp(osc(1.1, 277.2, 'saw'), pluck(0.004, 0.4)), 0.35], [amp(osc(1.1, 329.6, 'sq'), pluck(0.004, 0.35)), 0.2], [amp(osc(1.1, 440, 'saw'), (t: number) => (t > 0.12 ? Math.exp(-(t - 0.12) / 0.45) : 0)), 0.35], [amp(filt(noise(0.4, r), 'hp', 6000), decay(0.06)), 0.2]), 0.8),
    arrive: done(drive(mix([amp(osc(2.6, 55, 'saw'), pluck(0.01, 1.4)), 0.7], [amp(osc(2.6, 58.3, 'saw'), pluck(0.01, 1.4)), 0.6], [amp(osc(2.6, 82.4, 'sq'), pluck(0.3, 1.2)), 0.3], [amp(osc(2.6, slide(120, 40, 0.2)), pluck(0.002, 0.5)), 1], [amp(filt(noise(2.6, r), 'bp', slide(400, 3000, 1.5), 1.2), pluck(0.6, 0.8)), 0.25]), 1.5), 0.9),
    // 0.13.0: the lift's transporter (our own sound: a glassy chord that climbs with a fast flutter, fine sparkles, a
    // low hum under it and a breath of air at the end; coming back it falls and lands on a soft thump and a bell)
    beamOut: done(mix(
      ...[392, 587.3, 880, 1318.5].map((f, i): [Buf, number] => [amp(osc(2.0, (t: number) => f * (1 + 0.006 * i) * (1 + 0.55 * (t / 2) ** 2.2), i ? 'sin' : 'tri'), (t: number) => hump(2.0, 0.6)(t) * (0.62 + 0.38 * Math.sin(t * 6.283 * (10 + i * 2.7) + i))), 0.34 - i * 0.05]),
      [grains(2.0, 90, r, { from: 0.2, f0: 3200, f1: 9500, tau0: 0.004, tau1: 0.02, fall: 0.4 }), 0.3],
      [amp(filt(osc(2.0, (t: number) => 55 + 30 * t, 'saw'), 'lp', 420), hump(2.0, 0.7)), 0.3],
      [amp(filt(noise(2.0, r, 'pink'), 'bp', (t: number) => 1400 + 4200 * (t / 2) ** 2, 2.2), (t: number) => hump(2.0, 1.3)(t) * 0.8 + hump(0.5, 1)(t - 1.5) * 0.9), 0.34]), 0.8),
    beamIn: done(mix(
      ...[392, 587.3, 880, 1318.5].map((f, i): [Buf, number] => [amp(osc(1.5, (t: number) => f * (1 + 0.006 * i) * (1.5 - 0.5 * Math.min(1, t / 1.1) ** 0.6), i ? 'sin' : 'tri'), (t: number) => hump(1.5, 0.6)(t) * (0.62 + 0.38 * Math.sin(t * 6.283 * (10 + i * 2.7) + i))), 0.34 - i * 0.05]),
      [grains(1.3, 70, r, { from: 0.02, f0: 3200, f1: 9500, tau0: 0.004, tau1: 0.02, fall: 1.6 }), 0.3],
      [amp(filt(osc(1.5, (t: number) => 85 - 22 * t, 'saw'), 'lp', 420), hump(1.5, 0.7)), 0.3],
      [amp(filt(noise(1.2, r, 'pink'), 'bp', (t: number) => 5200 - 3600 * (t / 1.2), 2.2), hump(1.2, 1.3)), 0.3],
      [amp(osc(0.5, slide(110, 46, 0.07)), pluck(0.004, 0.14)), 0.75, 1.2],
      [amp(osc(0.7, 1568, 'tri'), pluck(0.002, 0.22)), 0.22, 1.22], [amp(osc(0.7, 2349, 'sin'), pluck(0.002, 0.3)), 0.14, 1.26]), 0.8),
  };
}

// recorded effects: name -> data URL; shot1..shot4 are variants of 'shot'
const REC = import.meta.glob('../../assets/sfx/*.mp3', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
function b64ToBuf(url: string): ArrayBuffer {
  const bin = atob(url.slice(url.indexOf(',') + 1)); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
const TRACKS = ['title', 'docks', 'transit', 'servers', 'boss', 'end'];

const VOL: Record<string, number> = { shot: 0.22, shotBig: 0.3, foeShot: 0.22, foeRing: 0.3, hit: 0.2, clank: 0.25, boom: 0.7, pop: 0.45, roll: 0.3, hurt: 0.55, pulse: 0.6, surge: 0.75, zap: 0.35, pickup: 0.45, door: 0.4, alarm: 0.35, lift: 0.5, bite: 0.4, charge: 0.35, spawn: 0.18, tick: CHIME_LEVEL.tick, chime: CHIME_LEVEL.chime, static: 0.3, thunder: 0.8, slam: 0.85, sting: 0.7, bike: 0.55, tape: 0.3,
  // new with the recorded set (0.3.0)
  rail: 0.6, drone: 0.4, shieldBreak: 0.5, shieldOn: 0.4, slip: 0.5, echo: 0.5, overclock: 0.45, step: 0.12, skid: 0.3, skitter: 0.2,
  stomp: 0.45, gull: 0.25, turret: 0.25, shells: 0.18, twirl: 0.35, reprint: 0.6, clear: 0.4,
  // 0.8.0
  clack: 0.16, hiss: 0.35, cool: 0.4, whoosh: 0.45, thud: 0.75, hitMetal: 0.22, hitStone: 0.25, hitGlass: 0.3, hitWood: 0.28,
  servo: 0.14, hydra: 0.3, rotor: 0.16, debris: 0.4, rumble: 0.55, ear: 0.09, stepWet: 0.14, stepMetal: 0.12, heart: 0.55, breath: 0.22,
  waveSting: 0.5, arrive: 0.75, beamOut: 0.55, beamIn: 0.55 };
/** 1: how much of each sound goes into the zone's room (echo on the docks, tiles in transit, dead air in the stacks). */
const VERB: Record<string, number> = { shot: 0.45, shotBig: 0.55, rail: 0.6, boom: 0.7, rumble: 0.5, foeShot: 0.3, foeRing: 0.35, slam: 0.6, thud: 0.4, door: 0.5, alarm: 0.5, pulse: 0.5, surge: 0.5,
  hitMetal: 0.3, hitStone: 0.25, hitGlass: 0.3, hitWood: 0.25, clank: 0.3, stomp: 0.4, hydra: 0.3, tick: 0, chime: 0, waveSting: 0, arrive: 0, beamOut: 0.3, beamIn: 0.3, ear: 0, heart: 0, breath: 0 };
/** Sounds that are part of the score: they skip the slow-motion pitch drop and the room. */
const MUSICAL = new Set(['waveSting', 'arrive', 'sting', 'tick', 'chime', 'clear']);
export interface PlayOpts { lp?: number; verb?: number; delay?: number }
/** Recorded takes sit a little hotter than the synth ones: scale them so the mix holds. */
const REC_TRIM: Record<string, number> = { shot: 0.75, hit: 0.8, foeShot: 0.8, boom: 0.9, thunder: 1, sting: 0.9 };

/** 1: a small room made of decaying noise, one per zone. */
function roomIR(ctx: AudioContext, key: string): AudioBuffer {
  const R: Record<string, { len: number; tau: number; lp: number; taps: number[] }> = {
    docks: { len: 2.6, tau: 0.55, lp: 0.25, taps: [0.19, 0.41, 0.66] }, // open quay, slap-back off the containers
    transit: { len: 1.6, tau: 0.42, lp: 0.6, taps: [0.03, 0.055] }, // hard tiles, bright and close
    servers: { len: 0.55, tau: 0.12, lp: 0.12, taps: [] }, // racks soak it up
    crown: { len: 3.4, tau: 0.9, lp: 0.3, taps: [0.3] },
  };
  const c = R[key] ?? R.docks, sr = ctx.sampleRate, n = Math.floor(c.len * sr), b = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let y = 0;
    for (let i = 0; i < n; i++) { const t = i / sr; y += c.lp * ((Math.random() * 2 - 1) - y); d[i] = y * Math.exp(-t / c.tau) * Math.min(1, t * 200); }
    for (const tap of c.taps) { const at = Math.floor((tap + ch * 0.013) * sr); for (let k = 0; k < sr * 0.03 && at + k < n; k++) d[at + k] += (Math.random() * 2 - 1) * 0.5 * Math.exp(-k / (sr * 0.008)) * Math.exp(-tap / c.tau); }
  }
  return b;
}

export class Audio {
  ctx: AudioContext | null = null;
  private bufs: Record<string, AudioBuffer> = {};
  private sfxGain!: GainNode; private musGain!: GainNode;
  sfxVol = 0.8; musVol = 0.6;
  private last: Record<string, number> = {};
  private music: Music | null = null;
  private rec: Record<string, AudioBuffer[]> = {};
  private files: FileMusic | null = null;
  private amb: { src: AudioBufferSourceNode; g: GainNode; name: string; vol: number } | null = null;
  private wantAmb: string | null = null;
  // 0.8.0 mix: sfx -> fxLP (slow-mo / ear-ring muffle) -> out; music -> musLP (low health / slow-mo) -> musDip -> out
  private fxLP!: BiquadFilterNode; private musLP!: BiquadFilterNode; private musDip!: GainNode;
  private room!: ConvolverNode; private roomIn!: GainNode; private rooms: Record<string, AudioBuffer> = {}; zone = '';
  private loops: Record<string, { src: AudioScheduledSourceNode; f: BiquadFilterNode; g: GainNode; p: StereoPannerNode | null; o?: OscillatorNode; lfo?: OscillatorNode }> = {};
  private noiseBuf: AudioBuffer | null = null;
  /** 5: the game tells us where a world point is on screen: [pan -1..1, how far off screen 0..1]. */
  locate: ((x: number, z: number) => [number, number]) | null = null;
  private slowK = 0; private dangerK = 0; private earT = 0;
  private drums = { on: false, bpm: 120, step: 0, next: 0, lvl: 0, gain: null as GainNode | null };

  /** Must run inside a user gesture the first time. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.fxLP = c.createBiquadFilter(); this.fxLP.type = 'lowpass'; this.fxLP.frequency.value = 20000; this.fxLP.connect(c.destination);
      this.musDip = c.createGain(); this.musDip.connect(c.destination);
      this.musLP = c.createBiquadFilter(); this.musLP.type = 'lowpass'; this.musLP.frequency.value = 20000; this.musLP.connect(this.musDip);
      this.sfxGain = c.createGain(); this.sfxGain.connect(this.fxLP);
      this.musGain = c.createGain(); this.musGain.connect(this.musLP);
      this.room = c.createConvolver(); this.roomIn = c.createGain(); this.roomIn.gain.value = 1;
      const roomOut = c.createGain(); roomOut.gain.value = 0.5; this.roomIn.connect(this.room); this.room.connect(roomOut); roomOut.connect(this.sfxGain);
      this.setZone(this.zone || 'docks');
      const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); let pk = 0; for (let i = 0; i < nd.length; i++) { pk = 0.97 * pk + 0.03 * (Math.random() * 2 - 1); nd[i] = pk * 6; } this.noiseBuf = nb;
      this.drums.gain = c.createGain(); this.drums.gain.gain.value = 0; this.drums.gain.connect(this.musGain);
      this.setVol(this.sfxVol, this.musVol);
      const raw = makeSfx();
      for (const [k, b] of Object.entries(raw)) { const ab = c.createBuffer(1, b.length, SR); ab.copyToChannel(b as Float32Array<ArrayBuffer>, 0); this.bufs[k] = ab; }
      setTimeout(() => { for (const [k, b] of Object.entries(makeSfx2())) { const ab = c.createBuffer(1, b.length, SR); ab.copyToChannel(b as Float32Array<ArrayBuffer>, 0); this.bufs[k] = ab; } }, 60);
      this.music = new Music(c, this.musGain);
      this.files = new FileMusic(c, this.musGain, name => this.music?.play(name as SongName));
      this.loadRec();
    }
    this.files?.prime();
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  private loadRec() {
    const ctx = this.ctx!;
    for (const [path, url] of Object.entries(REC)) {
      const file = path.slice(path.lastIndexOf('/') + 1, -4), name = file.replace(/\d+$/, '');
      let data: ArrayBuffer; try { data = b64ToBuf(url); } catch { continue; }
      const done = (b: AudioBuffer) => { (this.rec[name] ||= []).push(b); if (name === this.wantAmb) this.ambience(name); };
      try { const p = ctx.decodeAudioData(data, done, () => {}); if (p && (p as Promise<AudioBuffer>).catch) (p as Promise<AudioBuffer>).catch(() => {}); } catch { /* keep the synth one */ }
    }
  }
  /** 1: switch the room the sounds ring in. */
  setZone(key: string) {
    this.zone = key; if (!this.ctx) return;
    const b = (this.rooms[key] ||= roomIR(this.ctx, key));
    if (this.room.buffer !== b) this.room.buffer = b;
  }
  /** A looping bed (rain on the docks); null stops it. */
  ambience(name: string | null, vol = 0.35) {
    this.wantAmb = name;
    if (!this.ctx) return;
    if (this.amb && this.amb.name === name) return;
    if (this.amb) { const a = this.amb; a.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4); setTimeout(() => { try { a.src.stop(); } catch { /* gone */ } }, 1500); this.amb = null; }
    const b = name ? this.rec[name]?.[0] : null; if (!b || !name) return;
    const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.6);
    src.connect(g); g.connect(this.sfxGain); src.start();
    this.amb = { src, g, name, vol };
  }
  setVol(s: number, m: number) { this.sfxVol = s; this.musVol = m; if (this.ctx) { this.sfxGain.gain.value = s; this.musGain.gain.value = m * 0.5; } }
  play(name: string, vol = 1, rate = 1, pan = 0, o: PlayOpts = {}) {
    // a stray NaN position must never stop the game: Web Audio throws on non-finite values
    if (!Number.isFinite(vol) || !Number.isFinite(rate)) return;
    if (!Number.isFinite(pan)) pan = 0;
    if (o.lp !== undefined && !Number.isFinite(o.lp)) o = { ...o, lp: undefined };
    if (o.verb !== undefined && !Number.isFinite(o.verb)) o = { ...o, verb: undefined };
    const recs = this.rec[name];
    if (!this.ctx || (!this.bufs[name] && !recs)) return;
    const c = this.ctx, now = c.currentTime + (o.delay ?? 0);
    if (this.last[name] && Math.abs(now - this.last[name]) < 0.03) return; // no machine-gun stacking
    this.last[name] = now;
    const musical = MUSICAL.has(name);
    const s = c.createBufferSource(); s.buffer = recs ? recs[Math.floor(Math.random() * recs.length)] : this.bufs[name];
    // 6: everything drops in pitch while time is slowed
    s.playbackRate.value = rate * (0.97 + Math.random() * 0.06) * (musical ? 1 : 1 - 0.28 * this.slowK);
    const g = c.createGain(); g.gain.value = (VOL[name] ?? 0.4) * vol * (recs ? REC_TRIM[name] ?? 1 : 1);
    let head: AudioNode = s;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; s.connect(f); head = f; }
    head.connect(g);
    let node: AudioNode = g;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p; }
    node.connect(musical ? this.musGain : this.sfxGain);
    const send = musical ? 0 : o.verb ?? VERB[name] ?? 0.15;
    if (send > 0) { const sg = c.createGain(); sg.gain.value = send; node.connect(sg); sg.connect(this.roomIn); }
    s.start(now);
  }
  /** 5: a sound at a point in the world: panned by where it is on screen, quieter and muffled when it is off screen. */
  at(name: string, x: number, z: number, vol = 1, rate = 1) {
    if (!this.locate) { this.play(name, vol, rate); return; }
    if (!Number.isFinite(x) || !Number.isFinite(z)) { this.play(name, vol, rate); return; }
    const [pan, off] = this.locate(x, z);
    if (!(off < 1)) return;
    this.play(name, vol * (1 - 0.65 * off), rate, pan * 0.8, off > 0.02 ? { lp: 4200 - 3500 * off, verb: (VERB[name] ?? 0.15) + 0.25 * off } : {});
  }
  /** A held sound driven every frame (heat whine, gull rotors). level 0 lets it fade out. */
  tone(name: 'whine' | 'rotor' | 'drone', level: number, freq: number, pan = 0) {
    if (!this.ctx || !this.noiseBuf) return;
    if (!Number.isFinite(level)) level = 0;
    if (!Number.isFinite(freq) || freq <= 0) freq = 440;
    if (!Number.isFinite(pan)) pan = 0;
    const c = this.ctx, t = c.currentTime;
    let L = this.loops[name];
    if (!L) {
      if (level <= 0.001) return;
      const f = c.createBiquadFilter(), g = c.createGain(); g.gain.value = 0;
      const p = c.createStereoPanner ? c.createStereoPanner() : null;
      let src: AudioScheduledSourceNode; let o: OscillatorNode | undefined; let lfo: OscillatorNode | undefined;
      if (name === 'whine') { o = c.createOscillator(); o.type = 'sawtooth'; src = o; f.type = 'bandpass'; f.Q.value = 6; }
      else { const b = c.createBufferSource(); b.buffer = this.noiseBuf; b.loop = true; src = b; f.type = 'bandpass'; f.Q.value = name === 'rotor' ? 1.4 : 3; }
      src.connect(f);
      if (name === 'rotor') { // chop the noise like blades
        const chop = c.createGain(); chop.gain.value = 0.55; lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 22; const d = c.createGain(); d.gain.value = 0.45; lfo.connect(d); d.connect(chop.gain); lfo.start();
        f.connect(chop); chop.connect(g);
      } else f.connect(g);
      if (p) { g.connect(p); p.connect(this.sfxGain); } else g.connect(this.sfxGain);
      src.start(); L = this.loops[name] = { src, f, g, p, o, lfo };
    }
    const slow = 1 - 0.3 * this.slowK;
    L.g.gain.setTargetAtTime(Math.max(0, level), t, 0.06);
    if (L.o) L.o.frequency.setTargetAtTime(freq * slow, t, 0.05);
    L.f.frequency.setTargetAtTime(freq * slow * (L.o ? 1 : 1), t, 0.05);
    if (L.lfo) L.lfo.frequency.setTargetAtTime(22 * slow, t, 0.1);
    if (L.p) L.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1);
  }
  /** Stop every held sound (pause, death, floor change). */
  hush() { this.slowK = this.dangerK = 0; this.earT = 0; for (const k of Object.keys(this.loops)) { const L = this.loops[k]; try { L.g.gain.value = 0; L.src.stop(); L.lfo?.stop(); } catch { /* gone */ } delete this.loops[k]; } }
  /** 6 and 9, every frame: slow = how slowed time is (0..1), danger = how close to death (0..1). */
  mood(slow: number, danger: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.slowK += (slow - this.slowK) * 0.25; this.dangerK += (danger - this.dangerK) * 0.08;
    const ear = Math.max(0, this.earT - t) / 1.2;
    const fxHz = Math.min(20000 * (1 - 0.86 * this.slowK), 20000 * (1 - 0.95 * ear));
    this.fxLP.frequency.setTargetAtTime(Math.max(600, fxHz), t, 0.04);
    const musHz = 20000 * (1 - 0.85 * this.slowK) * (1 - 0.95 * this.dangerK) * (1 - 0.9 * ear);
    this.musLP.frequency.setTargetAtTime(Math.max(380, musHz), t, 0.08);
    this.musDip.gain.setTargetAtTime(1 - 0.35 * this.slowK - 0.3 * this.dangerK - 0.4 * ear, t, 0.08);
  }
  /** 7: a big blast leaves the ears ringing: a thin tone, everything muffled for a moment, the rain knocked quiet. */
  earRing(k = 1) {
    if (!this.ctx) return;
    this.earT = Math.max(this.earT, this.ctx.currentTime + 1.2 * k);
    this.play('ear', k);
    if (this.amb) { const g = this.amb.g.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(this.amb.vol * 0.15, t + 0.08); g.setTargetAtTime(this.amb.vol, t + 0.9, 0.7); }
  }
  /** 10: a drum line over the zone music while the doors are locked. */
  drumsOn(on: boolean, bpm = 120) {
    this.drums.on = on; if (on) this.drums.bpm = bpm;
    if (this.ctx && this.drums.gain) this.drums.gain.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, on ? 0.3 : 0.8);
    if (on && this.ctx && this.drums.next < this.ctx.currentTime) { this.drums.next = this.ctx.currentTime + 0.05; this.drums.step = 0; }
  }
  private drumTick() {
    const d = this.drums, c = this.ctx; if (!c || !d.gain || (!d.on && d.gain.gain.value < 0.01)) return;
    const spb = 60 / d.bpm / 4, pat = 'k.h.s.hkk.h.s.hhk.h.s.hkk.hks.ss';
    while (d.next < c.currentTime + 0.2) {
      const k = pat[d.step % 32], t = d.next;
      if (k === 'k') { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.11); g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); o.connect(g); g.connect(d.gain); o.start(t); o.stop(t + 0.3); }
      else if (k !== '.' && this.noiseBuf) {
        const src = c.createBufferSource(); src.buffer = this.noiseBuf; const f = c.createBiquadFilter(), g = c.createGain();
        if (k === 's') { f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 0.7; g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); }
        else { f.type = 'highpass'; f.frequency.value = 6500; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); }
        src.connect(f); f.connect(g); g.connect(d.gain); src.start(t, Math.random()); src.stop(t + 0.25);
      }
      d.next += spb; d.step++;
    }
  }
  song(name: SongName | null) { if (this.files) this.files.play(name); else this.music?.play(name); }
  /** True once a recorded effect has loaded (tests). */
  get recorded() { return Object.keys(this.rec).length; }
  duck(on: boolean) { if (this.ctx) this.musGain.gain.setTargetAtTime(on ? this.musVol * 0.2 : this.musVol * 0.5, this.ctx.currentTime, 0.2); if (on) { this.hush(); this.slowK = this.dangerK = 0; this.earT = 0; this.mood(0, 0); } }
  update() { this.music?.schedule(); this.drumTick(); }
}

// --------------------------------------------------------------------- recorded music
/** Two <audio> elements per the Toll Breakers recipe: the playing one hands over to the other a little before the end,
 *  so a track never stops at its loop. A track that fails to load falls back to the synth score. */
class FileMusic {
  private els: { el: HTMLAudioElement; g: GainNode | null }[] = [];
  private cur: { name: string; slot: number; crossing: boolean } | null = null;
  private failed = new Set<string>();
  private timer = 0;
  private fade = 2.5;
  constructor(private ctx: AudioContext, private out: GainNode, private fallback: (name: string | null) => void) {
    for (let i = 0; i < 2; i++) {
      const el = document.createElement('audio'); el.preload = 'auto'; el.crossOrigin = 'anonymous';
      let g: GainNode | null = null;
      try { const src = ctx.createMediaElementSource(el); g = ctx.createGain(); g.gain.value = 0; src.connect(g); g.connect(out); } catch { g = null; el.volume = 0; }
      el.addEventListener('error', () => { const n = this.cur?.name; if (n && el.src.includes('/' + n + '.mp3')) { this.failed.add(n); this.cur = null; this.fallback(n); } });
      this.els.push({ el, g });
    }
  }
  /** iOS lets an element play later only if it was started inside a tap once: start both, silent, right away. */
  private primed = false;
  prime() {
    if (this.primed) return; this.primed = true;
    for (const o of this.els) { if (!o.el.src) o.el.src = 'music/title.mp3'; const p = o.el.play(); if (p && p.then) p.then(() => { if (!this.cur || this.els[this.cur.slot] !== o) o.el.pause(); }).catch(() => {}); }
  }
  private vol(o: { el: HTMLAudioElement; g: GainNode | null }, v: number, secs: number) {
    if (o.g) { const t = this.ctx.currentTime; o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(v, t + Math.max(0.01, secs)); }
    else o.el.volume = Math.max(0, Math.min(1, v));
  }
  play(name: string | null) {
    if (name && this.cur && this.cur.name === name) return;
    if (this.cur) { const o = this.els[this.cur.slot]; this.vol(o, 0, 0.8); const e = o.el; setTimeout(() => { if (!this.cur || this.els[this.cur.slot].el !== e) e.pause(); }, 900); }
    this.cur = null;
    if (!name) { this.fallback(null); return; }
    if (this.failed.has(name) || !TRACKS.includes(name)) { this.fallback(name); return; }
    this.fallback(null);
    const slot = this.els.findIndex(o => o.el.paused) >= 0 ? this.els.findIndex(o => o.el.paused) : 0;
    this.start(name, slot, 0.6);
    if (!this.timer) this.timer = window.setInterval(() => this.tick(), 200);
  }
  private start(name: string, slot: number, fadeIn: number) {
    const o = this.els[slot]; const url = 'music/' + name + '.mp3';
    if (!o.el.src.endsWith(url)) o.el.src = url;
    try { o.el.currentTime = 0; } catch { /* not loaded yet */ }
    this.vol(o, 0, 0.01); this.vol(o, 1, fadeIn);
    const p = o.el.play(); if (p && p.catch) p.catch(() => {});
    this.cur = { name, slot, crossing: false };
  }
  private tick() {
    const c = this.cur; if (!c) return; const el = this.els[c.slot].el;
    if (!el.duration || isNaN(el.duration)) return;
    if (el.currentTime > el.duration - this.fade - 0.25 && !c.crossing) {
      c.crossing = true; const old = this.els[c.slot];
      this.start(c.name, 1 - c.slot, this.fade);
      this.vol(old, 0, this.fade); const e = old.el; setTimeout(() => e.pause(), this.fade * 1000 + 300);
    }
  }
}

// --------------------------------------------------------------------- synth music (fallback)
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
