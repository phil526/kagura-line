// Characters built from simple shapes, shaded in two flat tones with an ink outline (the 90s cel look).
// Every moving part is its own group with its pivot on the joint, posed by code each frame.
import * as THREE from 'three';
import { ramp } from './textures';

const INK = new THREE.MeshBasicMaterial({ color: 0x0a0a10, side: THREE.BackSide });
const matCache = new Map<string, THREE.MeshToonMaterial>();
export function toon(hex: number, emissive = 0): THREE.MeshToonMaterial {
  const k = hex + '/' + emissive;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshToonMaterial({ color: hex, gradientMap: ramp(), emissive: emissive ? new THREE.Color(emissive) : new THREE.Color(0) }); matCache.set(k, m); }
  return m;
}
export const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

/** A part with its ink outline (an inflated back-facing copy). */
export function part(geo: THREE.BufferGeometry, mat: THREE.Material, ink = 0.035): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (ink > 0) {
    const g2 = geo.clone();
    const pos = g2.getAttribute('position') as THREE.BufferAttribute, nor = g2.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + nor.getX(i) * ink, pos.getY(i) + nor.getY(i) * ink, pos.getZ(i) + nor.getZ(i) * ink);
    const o = new THREE.Mesh(g2, INK);
    o.userData.ink = true;
    m.add(o);
  }
  return m;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cap = (r: number, l: number, s = 6) => new THREE.CapsuleGeometry(r, l, 2, s);
const cyl = (r0: number, r1: number, h: number, s = 8) => new THREE.CylinderGeometry(r0, r1, h, s);
const sph = (r: number, s = 10) => new THREE.SphereGeometry(r, s, Math.max(6, s - 2));

export interface Rig {
  root: THREE.Group;   // placed at the feet, turned to face
  body: THREE.Group;   // hips (bobs)
  torso: THREE.Group;  // turns to aim
  head: THREE.Group;
  armL: THREE.Group; armR: THREE.Group; foreL: THREE.Group; foreR: THREE.Group;
  legL: THREE.Group; legR: THREE.Group; shinL: THREE.Group; shinR: THREE.Group;
  gun: THREE.Group; muzzle: THREE.Object3D;
  parts: THREE.Mesh[];
}

function limb(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

/**
 * The stand-in hero: a courier in a short orange jacket, dark trousers, a visor and a scarf.
 * Philip will design his own hero; this one only holds the place.
 */
export function makeHero(): Rig {
  const P: THREE.Mesh[] = [];
  const add = (p: THREE.Object3D, m: THREE.Mesh, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); p.add(m); P.push(m); return m; };
  const jacket = toon(0xe0702a), dark = toon(0x2a2d3a), skin = toon(0xf0c8a8), hair = toon(0x23222e), visor = toon(0x40e0ff, 0x1a6a80), scarf = toon(0xd83040), metal = toon(0x8a8f9a), boot = toon(0x1c1c22);
  const root = new THREE.Group();
  const body = limb(root, 0, 0.92, 0);
  add(body, part(box(0.36, 0.2, 0.24), dark));
  const torso = limb(body, 0, 0.08, 0);
  add(torso, part(cap(0.2, 0.26, 8), jacket), 0, 0.26, 0).scale.set(1, 1, 0.78);
  add(torso, part(box(0.34, 0.08, 0.2), toon(0x3a3e4c)), 0, 0.08, 0);
  add(torso, part(cyl(0.16, 0.2, 0.12, 8), scarf), 0, 0.53, 0);
  const tail = add(torso, part(box(0.1, 0.32, 0.04), scarf), 0.08, 0.4, -0.2); tail.rotation.x = 0.4;
  const head = limb(torso, 0, 0.62, 0);
  add(head, part(sph(0.16, 12), skin), 0, 0.13, 0);
  add(head, part(sph(0.175, 10), hair), 0, 0.18, -0.03).scale.set(1, 0.9, 1.05);
  add(head, part(box(0.3, 0.08, 0.12), visor), 0, 0.27, 0.1).rotation.x = -0.35;
  for (let k = 0; k < 5; k++) { const sp = add(head, part(new THREE.ConeGeometry(0.06, 0.2, 5), hair), -0.12 + k * 0.06, 0.3, -0.08); sp.rotation.x = -0.9; sp.rotation.z = (k - 2) * 0.25; }
  const armL = limb(torso, -0.27, 0.45, 0), armR = limb(torso, 0.27, 0.45, 0);
  for (const a of [armL, armR]) add(a, part(cap(0.075, 0.2), jacket), 0, -0.15, 0);
  const foreL = limb(armL, 0, -0.32, 0), foreR = limb(armR, 0, -0.32, 0);
  for (const f of [foreL, foreR]) { add(f, part(cap(0.065, 0.18), dark), 0, -0.13, 0); add(f, part(sph(0.07, 8), skin), 0, -0.29, 0); }
  const legL = limb(body, -0.11, -0.06, 0), legR = limb(body, 0.11, -0.06, 0);
  for (const l of [legL, legR]) add(l, part(cap(0.09, 0.26), dark), 0, -0.2, 0);
  const shinL = limb(legL, 0, -0.42, 0), shinR = limb(legR, 0, -0.42, 0);
  for (const s of [shinL, shinR]) { add(s, part(cap(0.08, 0.24), dark), 0, -0.2, 0); add(s, part(box(0.15, 0.11, 0.26), boot), 0, -0.4, 0.04); }
  // carbine in the right hand, held forward
  const gun = limb(foreR, 0, -0.3, 0.06); gun.rotation.x = Math.PI / 2;
  add(gun, part(box(0.08, 0.12, 0.56), metal), 0, 0, 0.18);
  add(gun, part(box(0.06, 0.16, 0.08), dark), 0, -0.1, 0.02);
  add(gun, part(cyl(0.025, 0.025, 0.2, 6), dark), 0, 0.01, 0.52).rotation.x = Math.PI / 2;
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.01, 0.65); gun.add(muzzle);
  return { root, body, torso, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, gun, muzzle, parts: P };
}

/** Pose a biped: run cycle from speed, upper body turned to the aim, arms holding the gun forward. */
export function poseBiped(r: Rig, t: number, speed: number, aimYaw: number, moveYaw: number, opts: { roll?: number; hurt?: number; recoil?: number; dead?: number } = {}) {
  const run = Math.min(1, speed / 6);
  const ph = t * (7 + run * 5);
  const s = Math.sin(ph), c = Math.cos(ph);
  // legs follow the way of travel; the torso looks at the aim
  let legYaw = speed > 0.3 ? moveYaw : aimYaw;
  // never let the hips twist more than 100 degrees from the aim: run backwards instead
  let d = angDiff(legYaw, aimYaw);
  let back = 1;
  if (Math.abs(d) > Math.PI * 0.6) { legYaw = legYaw + Math.PI; d = angDiff(legYaw, aimYaw); back = -1; }
  r.root.rotation.y = legYaw;
  r.torso.rotation.y = d * -1;
  r.torso.rotation.y = -angDiff(legYaw, aimYaw);
  r.legL.rotation.x = s * 0.75 * run * back; r.legR.rotation.x = -s * 0.75 * run * back;
  r.shinL.rotation.x = Math.max(0, -c) * 0.9 * run + 0.05; r.shinR.rotation.x = Math.max(0, c) * 0.9 * run + 0.05;
  r.body.position.y = 0.92 + Math.abs(s) * 0.05 * run - run * 0.04;
  r.body.rotation.x = run * 0.12;
  r.torso.rotation.x = -run * 0.06;
  // gun arms
  const rec = opts.recoil ?? 0;
  r.armR.rotation.set(-1.35 + rec * 0.25, 0, 0.05);
  r.foreR.rotation.set(-0.2, 0, 0);
  r.armL.rotation.set(-1.2, 0, 0.65);
  r.foreL.rotation.set(-0.5, 0, 0);
  r.head.rotation.set(0, 0, 0);
  if (opts.roll && opts.roll > 0) {
    // a forward roll: tuck and spin about the hips
    const a = (1 - opts.roll) * Math.PI * 2;
    r.root.rotation.y = moveYaw;
    r.torso.rotation.y = 0;
    r.body.rotation.x = a;
    r.body.position.y = 0.55 + Math.sin(a / 2) * 0.1;
    r.legL.rotation.x = r.legR.rotation.x = -1.4; r.shinL.rotation.x = r.shinR.rotation.x = 2.0;
    r.armL.rotation.set(-0.6, 0, 0.3); r.armR.rotation.set(-0.6, 0, -0.3);
  }
  if (opts.dead && opts.dead > 0) {
    const k = Math.min(1, opts.dead * 2);
    r.body.rotation.x = -k * 1.4; r.body.position.y = 0.92 - k * 0.7;
  }
}

export function angDiff(a: number, b: number) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

// ----------------------------------------------------------------- foes
export interface FoeRig { root: THREE.Group; spin?: THREE.Object3D; legs: THREE.Object3D[]; turret?: THREE.Object3D; parts: THREE.Mesh[]; muzzle: THREE.Object3D; core?: THREE.Mesh; rig?: Rig }

function collect(o: THREE.Object3D): THREE.Mesh[] { const out: THREE.Mesh[] = []; o.traverse(c => { if ((c as THREE.Mesh).isMesh && !c.userData.ink) out.push(c as THREE.Mesh); }); return out; }

/** GULL: a hovering survey drone, a disc with a lens and a rotor ring. */
export function makeGull(): FoeRig {
  const root = new THREE.Group();
  const hover = new THREE.Group(); hover.position.y = 1.5; root.add(hover);
  const shell = toon(0xd8d4c8), dark = toon(0x2a2e38), lens = toon(0xff3a6a, 0xaa1040);
  hover.add(part(cyl(0.45, 0.32, 0.22, 12), shell));
  const top = part(sph(0.3, 10), shell); top.position.y = 0.1; top.scale.y = 0.5; hover.add(top);
  const eye = part(sph(0.13, 8), lens); eye.position.set(0, -0.02, 0.36); hover.add(eye);
  const spin = new THREE.Group(); hover.add(spin);
  const ring = part(new THREE.TorusGeometry(0.62, 0.05, 6, 20), dark); ring.rotation.x = Math.PI / 2; spin.add(ring);
  for (let i = 0; i < 3; i++) { const b = part(box(0.08, 0.03, 0.6), dark); b.rotation.y = (i / 3) * Math.PI * 2; b.position.y = 0.0; spin.add(b); }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, -0.02, 0.5); hover.add(muzzle);
  return { root, spin, legs: [hover], parts: collect(root), muzzle, core: eye };
}

/** CRAWLER: a six-legged maintenance crab that runs you down and bites. */
export function makeCrawler(): FoeRig {
  const root = new THREE.Group();
  const shell = toon(0xc8a030), dark = toon(0x2c2a26), eye = toon(0x90ff50, 0x307010);
  const body = new THREE.Group(); body.position.y = 0.45; root.add(body);
  const b = part(sph(0.42, 10), shell); b.scale.set(1, 0.5, 1.2); body.add(b);
  const head = part(box(0.36, 0.2, 0.26), dark); head.position.set(0, 0.02, 0.45); body.add(head);
  const e = part(box(0.24, 0.06, 0.04), eye); e.position.set(0, 0.05, 0.59); body.add(e);
  const legs: THREE.Object3D[] = [];
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1, k = i % 3;
    const hip = new THREE.Group(); hip.position.set(side * 0.3, 0, -0.3 + k * 0.3); body.add(hip);
    const up = part(box(0.42, 0.06, 0.06), dark); up.position.x = side * 0.2; up.rotation.z = side * -0.5; hip.add(up);
    const lo = part(box(0.06, 0.42, 0.06), dark); lo.position.set(side * 0.4, -0.22, 0); hip.add(lo);
    hip.userData.side = side; hip.userData.k = k;
    legs.push(hip);
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.1, 0.6); body.add(muzzle);
  return { root, legs, parts: collect(root), muzzle, spin: body, core: e };
}

/** PICKET: a slim security android with a rifle; fires aimed bursts. */
export function makePicket(): FoeRig {
  const r = makeHeroLike(0xdad8e2, 0x3a3e50, 0xff4040);
  return { root: r.root, legs: [], parts: r.parts, muzzle: r.muzzle, rig: r };
}
function makeHeroLike(shellHex: number, darkHex: number, eyeHex: number): Rig {
  const P: THREE.Mesh[] = [];
  const add = (p: THREE.Object3D, m: THREE.Mesh, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); p.add(m); P.push(m); return m; };
  const shell = toon(shellHex), dark = toon(darkHex), eye = toon(eyeHex, eyeHex & 0x7f7f7f);
  const root = new THREE.Group();
  const body = limb(root, 0, 0.98, 0);
  add(body, part(box(0.3, 0.16, 0.2), dark));
  const torso = limb(body, 0, 0.08, 0);
  add(torso, part(box(0.42, 0.42, 0.26), shell), 0, 0.3, 0);
  add(torso, part(box(0.2, 0.2, 0.06), dark), 0, 0.28, 0.14);
  const head = limb(torso, 0, 0.6, 0);
  add(head, part(box(0.22, 0.26, 0.24), shell), 0, 0.1, 0);
  add(head, part(box(0.2, 0.05, 0.04), eye), 0, 0.12, 0.13);
  const armL = limb(torso, -0.29, 0.46, 0), armR = limb(torso, 0.29, 0.46, 0);
  for (const a of [armL, armR]) add(a, part(box(0.12, 0.34, 0.12), shell), 0, -0.16, 0);
  const foreL = limb(armL, 0, -0.34, 0), foreR = limb(armR, 0, -0.34, 0);
  for (const f of [foreL, foreR]) add(f, part(box(0.1, 0.32, 0.1), dark), 0, -0.15, 0);
  const legL = limb(body, -0.12, -0.06, 0), legR = limb(body, 0.12, -0.06, 0);
  for (const l of [legL, legR]) add(l, part(box(0.14, 0.44, 0.14), shell), 0, -0.2, 0);
  const shinL = limb(legL, 0, -0.44, 0), shinR = limb(legR, 0, -0.44, 0);
  for (const s of [shinL, shinR]) { add(s, part(box(0.12, 0.42, 0.12), dark), 0, -0.2, 0); add(s, part(box(0.16, 0.08, 0.26), dark), 0, -0.43, 0.04); }
  const gun = limb(foreR, 0, -0.3, 0.06); gun.rotation.x = Math.PI / 2;
  add(gun, part(box(0.1, 0.14, 0.7), toon(0x3a3a44)), 0, 0, 0.22);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 0.6); gun.add(muzzle);
  return { root, body, torso, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, gun, muzzle, parts: P };
}

/** HAULER: a big cargo loader on two thick legs with claw arms; slow, tough, fires rings and charges. */
export function makeHauler(): FoeRig {
  const root = new THREE.Group();
  const paint = toon(0xd85a2a), dark = toon(0x2a2a30), glass = toon(0x60d0ff, 0x205070), hazard = toon(0xe8c020);
  const body = new THREE.Group(); body.position.y = 1.7; root.add(body);
  body.add(part(box(1.5, 1.1, 1.2), paint, 0.05));
  const cab = part(box(0.9, 0.5, 0.2), glass, 0.04); cab.position.set(0, 0.1, 0.62); body.add(cab);
  const stripe = part(box(1.52, 0.14, 1.22), hazard, 0.0); stripe.position.y = -0.45; body.add(stripe);
  const turret = new THREE.Group(); turret.position.y = 0.6; body.add(turret);
  turret.add(part(cyl(0.3, 0.38, 0.3, 10), dark, 0.04));
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.55, -0.5, 0); body.add(hip);
    const th = part(box(0.36, 0.8, 0.42), dark, 0.04); th.position.y = -0.4; hip.add(th);
    const ft = part(box(0.5, 0.2, 0.8), paint, 0.04); ft.position.set(0, -1.1, 0.08); hip.add(ft);
    legs.push(hip);
    const arm = new THREE.Group(); arm.position.set(sx * 0.9, 0.1, 0.2); body.add(arm);
    const ua = part(box(0.26, 0.26, 0.9), dark, 0.04); ua.position.z = 0.4; arm.add(ua);
    const claw = part(box(0.42, 0.18, 0.36), paint, 0.04); claw.position.set(0, -0.05, 0.95); arm.add(claw);
    legs.push(arm);
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.1, 0.9); body.add(muzzle);
  return { root, legs, parts: collect(root), muzzle, turret, spin: body, core: cab };
}

/** TURRET: a floor-mounted spinner that sprays spirals. */
export function makeTurret(): FoeRig {
  const root = new THREE.Group();
  const base = toon(0x50545e), head = toon(0xc8c4b8), eye = toon(0xffa030, 0x804010);
  root.add(part(cyl(0.6, 0.75, 0.4, 10), base, 0.04)).position.y = 0.2;
  const turret = new THREE.Group(); turret.position.y = 0.6; root.add(turret);
  turret.add(part(sph(0.45, 10), head, 0.04));
  for (let i = 0; i < 4; i++) { const b = part(box(0.1, 0.1, 0.5), base, 0.03); const a = (i / 4) * Math.PI * 2; b.position.set(Math.sin(a) * 0.4, 0.05, Math.cos(a) * 0.4); b.rotation.y = a; turret.add(b); }
  const e = part(sph(0.14, 8), eye); e.position.y = 0.38; turret.add(e);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.05, 0.6); turret.add(muzzle);
  return { root, legs: [], parts: collect(root), muzzle, turret, core: e };
}

/** THE WARDEN CORE (final boss): a ring-armoured core on a spider frame, guarded by orbiting shields. */
export function makeBoss(): FoeRig {
  const root = new THREE.Group();
  const shell = toon(0xd8d4ca), dark = toon(0x24262e), core = toon(0xff3a8a, 0xb01050), cyan = toon(0x40f0ff, 0x107080);
  const body = new THREE.Group(); body.position.y = 2.6; root.add(body);
  const c = part(sph(1.0, 16), core, 0.06); body.add(c);
  const spin = new THREE.Group(); body.add(spin);
  for (let i = 0; i < 3; i++) { const r = part(new THREE.TorusGeometry(1.5 + i * 0.25, 0.12, 6, 28), i === 1 ? cyan : shell, 0.04); r.rotation.x = Math.PI / 2 + (i - 1) * 0.5; r.rotation.y = i * 0.8; spin.add(r); }
  const legs: THREE.Object3D[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const hip = new THREE.Group(); hip.position.set(Math.sin(a) * 0.9, -0.3, Math.cos(a) * 0.9); hip.rotation.y = a; body.add(hip);
    const up = part(box(0.24, 0.24, 1.6), dark, 0.04); up.position.set(0, 0.4, 0.75); up.rotation.x = -0.6; hip.add(up);
    const lo = part(box(0.2, 2.2, 0.2), shell, 0.04); lo.position.set(0, -0.6, 1.5); hip.add(lo);
    legs.push(hip);
  }
  const turret = new THREE.Group(); body.add(turret);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 1.2); turret.add(muzzle);
  return { root, spin, legs, parts: collect(root), muzzle, turret, core: c };
}
