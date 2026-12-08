// 0.11.0 (Philip: "I want more detail around the lift as well. Make it look more cyberpunky."): the lift station.
// Blender parts (tools/blender/make_models.py: KLX_liftPad, KLX_liftGantry, KLX_liftKiosk, KLX_liftPower) dressed
// with neon signs baked into one picture (tools/signs/make_signs.cjs, so the kanji never depend on the player's
// fonts), a hologram over the pad, running lights up the guide rails and a lit runway on the floor.
// Locked deck: amber and red. Deck cleared: everything turns teal and green and starts to move.
import * as THREE from 'three';
import { buildPart, has } from './models';
import { glow } from './textures';
import neonUrl from '../../art/signs/lift_neon.jpg?url';
import markUrl from '../../art/decals/liftmark.png?url';

let neonTex: THREE.Texture | null = null, markTex: THREE.Texture | null = null;
function neon(): THREE.Texture {
  if (!neonTex) { neonTex = new THREE.TextureLoader().load(neonUrl); neonTex.colorSpace = THREE.SRGBColorSpace; neonTex.anisotropy = 4; }
  return neonTex;
}
function mark(): THREE.Texture {
  if (!markTex) { markTex = new THREE.TextureLoader().load(markUrl); markTex.colorSpace = THREE.SRGBColorSpace; markTex.anisotropy = 4; }
  return markTex;
}
/** Where each sign sits in the 1024 x 1024 picture: x, y, width, height in pixels. */
const AT = {
  main: [0, 0, 1024, 256], ticker: [0, 256, 1024, 64], ring: [0, 320, 1024, 64], lock: [0, 384, 512, 128], open: [512, 384, 512, 128],
  vert: [0, 512, 128, 512], sub: [128, 512, 640, 96], kiosk: [128, 608, 448, 288], arrows: [576, 608, 192, 288],
  keepOut: [768, 512, 256, 128], volts: [768, 640, 256, 128], cargo: [768, 768, 256, 128], deck: [576, 896, 448, 128],
} as const;
type SignKey = keyof typeof AT;

function signGeo(key: SignKey, w: number, h: number): THREE.PlaneGeometry {
  const [px, py, pw, ph] = AT[key];
  const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const u0 = px / 1024, u1 = (px + pw) / 1024, v1 = 1 - py / 1024, v0 = 1 - (py + ph) / 1024;
  uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
  return g;
}

const HOLO_VS = `varying vec2 vUv; varying float vF;
void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(modelMatrix) * normal); vec3 v = normalize(cameraPosition - wp.xyz); vF = abs(dot(n, v)); gl_Position = projectionMatrix * viewMatrix * wp; }`;
const HOLO_FS = `uniform vec3 uCol; uniform float uT, uK; varying vec2 vUv; varying float vF;
void main(){
  float scan = 0.5 + 0.5 * sin(vUv.y * 110.0 - uT * 7.0);
  float band = smoothstep(0.9, 1.0, fract(vUv.y * 2.5 - uT * 0.45));
  float cols = step(0.5, fract(vUv.x * 28.0));
  float edge = pow(1.0 - vF, 1.4);
  float fade = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.5, 1.0, vUv.y));
  float a = (0.05 + 0.2 * scan * edge + band * (0.35 + 0.3 * cols) + cols * 0.07 * edge) * fade * uK;
  gl_FragColor = vec4(uCol * a, 1.0);
}`;
const BEAM_FS = `uniform vec3 uCol; uniform float uT, uK; varying vec2 vUv; varying float vF;
void main(){ float a = pow(1.0 - vUv.y, 1.6) * pow(vF, 1.5) * (0.8 + 0.2 * sin(vUv.y * 40.0 - uT * 9.0)) * uK; gl_FragColor = vec4(uCol * a, 1.0); }`;
const RUN_FS = `uniform vec3 uCol; uniform float uT, uK, uMove; varying vec2 vUv; varying float vF;
void main(){
  float x = abs(vUv.x - 0.5);
  float f = fract(vUv.y * 5.0 + x * 1.7 - uT * uMove);
  float line = smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.2, 0.28, f));
  float dots = smoothstep(0.18, 0.3, fract(vUv.x * 13.0)) * (1.0 - smoothstep(0.82, 0.94, fract(vUv.x * 13.0)));
  float wave = 0.45 + 0.55 * smoothstep(0.75, 1.0, fract(vUv.y * 0.999 - uT * uMove * 0.2));
  float mask = (1.0 - smoothstep(0.36, 0.5, x)) * smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.9, 1.0, vUv.y));
  gl_FragColor = vec4(uCol * line * dots * wave * mask * uK, 1.0);
}`;

const LOCKED = new THREE.Color(0xff7a1c), LIVE = new THREE.Color(0x3cffd2), IDLE = new THREE.Color(0x8fd8e0);
const _c = new THREE.Color();

/** A seven-segment number (so it needs no font): the deck the lift goes to. */
function sevenSeg(n: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 96);
  const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
  const digit = (d: number, ox: number) => {
    const on = SEG[d], W = 40, H = 72, T = 9, y0 = 12;
    const seg = (k: string, x: number, y: number, w: number, h: number) => { g.globalAlpha = on.includes(k) ? 1 : 0.07; g.fillRect(ox + x, y0 + y, w, h); };
    g.fillStyle = '#ffa030'; g.shadowColor = '#ffa030'; g.shadowBlur = 8;
    seg('a', T, 0, W - 2 * T, T); seg('g', T, H / 2 - T / 2, W - 2 * T, T); seg('d', T, H - T, W - 2 * T, T);
    seg('f', 0, T, T, H / 2 - T * 1.5); seg('b', W - T, T, T, H / 2 - T * 1.5); seg('e', 0, H / 2 + T / 2, T, H / 2 - T * 1.5); seg('c', W - T, H / 2 + T / 2, T, H / 2 - T * 1.5);
  };
  digit(Math.floor(n / 10) % 10, 16); digit(n % 10, 72);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface LiftOpts { arrival?: boolean; nextDeck?: number; low?: boolean; own: <T extends THREE.Material>(m: T) => T }

export class LiftStation {
  group = new THREE.Group();
  /** Meshes of the Blender parts, for shadows and grime. */
  parts: THREE.Object3D[] = [];
  private leds: THREE.MeshToonMaterial[] = [];
  private neonParts: { m: THREE.MeshToonMaterial; base: number; ph: number }[] = [];
  private signs: { m: THREE.MeshBasicMaterial; base: number; flick: number; ph: number }[] = [];
  private lockSign?: THREE.Mesh; private openSign?: THREE.Mesh;
  private ticker?: THREE.Texture;
  private rings: { mesh: THREE.Mesh; tex: THREE.Texture; dir: number }[] = [];
  private holo?: THREE.ShaderMaterial; private beam?: THREE.ShaderMaterial; private runway?: THREE.ShaderMaterial;
  private arrows: THREE.Mesh[] = [];
  private railLights: THREE.Mesh[] = [];
  private pools: { m: THREE.MeshBasicMaterial; base: number; state: boolean }[] = [];
  private k = 0;   // 0 locked .. 1 live, eased
  private arrival: boolean;

  constructor(parent: THREE.Group, public x: number, public z: number, opts: LiftOpts) {
    const own = opts.own, g = this.group;
    this.arrival = !!opts.arrival;
    g.position.set(x, 0, z); parent.add(g);
    const part = (name: string, px = 0, pz = 0, ry = 0) => {
      const p = has(name) ? buildPart(name, { ink: 0.03 }) : null;
      if (!p) return null;
      p.position.set(px, 0, pz); p.rotation.y = ry; g.add(p); this.parts.push(p);
      p.traverse(o => {
        const m = o as THREE.Mesh, n = m.userData.matName as string;
        if (!m.isMesh || m.userData.ink) return;
        m.castShadow = !m.userData.eye;
        if (n === 'KL_LiftLed') { const mm = own((m.material as THREE.MeshToonMaterial).clone()); m.material = mm; this.leds.push(mm); }
        else if (n === 'KL_NeonCyan' || n === 'KL_NeonAmber' || n === 'KL_Screen') { const mm = own((m.material as THREE.MeshToonMaterial).clone()); m.material = mm; this.neonParts.push({ m: mm, base: 1.25, ph: Math.random() * 9 }); }
      });
      return p;
    };
    const pad = part('KLX_liftPad');
    if (!pad) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.12, 32), own(new THREE.MeshLambertMaterial({ color: 0x4a5058 })));
      plate.position.y = 0.06; g.add(plate);
    }
    const add = (m: THREE.Mesh, to: THREE.Object3D = g) => { m.renderOrder = 5; to.add(m); return m; };
    const sign = (key: SignKey, w: number, h: number, px: number, py: number, pz: number, o: { rx?: number; ry?: number; op?: number; flick?: number; to?: THREE.Object3D; back?: boolean } = {}) => {
      const mat = own(new THREE.MeshBasicMaterial({ map: neon(), transparent: true, opacity: o.op ?? 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const m = new THREE.Mesh(signGeo(key, w, h), mat);
      m.position.set(px, py, pz); m.rotation.set(o.rx ?? 0, o.ry ?? 0, 0);
      if (o.back) {   // a dark board behind it, so it reads against the wall
        const b = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.1, 0.05), own(new THREE.MeshLambertMaterial({ color: 0x0c0f12 })));
        b.position.copy(m.position); b.rotation.copy(m.rotation); b.translateZ(-0.035); (o.to ?? g).add(b);
      }
      this.signs.push({ m: mat, base: o.op ?? 1, flick: o.flick ?? 0, ph: Math.random() * 20 });
      return add(m, o.to);
    };
    const pool = (px: number, pz: number, col: number, size: number, op: number, state = false) => {
      const mat = own(new THREE.MeshBasicMaterial({ map: glow(), color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      m.rotation.x = -Math.PI / 2; m.position.set(px, 0.035, pz); g.add(m);
      this.pools.push({ m: mat, base: op, state });
      return m;
    };
    // the pad's own light on the floor (amber while locked, teal when live)
    pool(0, 0, 0xffffff, 6.2, this.arrival ? 0.14 : 0.3, true);
    if (this.arrival) return;

    const PZ = -2.55;
    part('KLX_liftGantry');
    const kiosk = part('KLX_liftKiosk', 2.75, -0.7, -0.55);
    const power = part('KLX_liftPower', -2.9, -1.1, 0.4);
    // ---- neon: the big sign on the tilted board, the ticker under it, the status frame, the rest round the walls
    sign('main', 3.6, 0.9, 0, 4.42 + 0.02, PZ + 0.02 + 0.045, { rx: -0.45 });
    this.lockSign = sign('lock', 0.88, 0.22, 0, 2.5, -2.86);
    this.openSign = sign('open', 0.88, 0.22, 0, 2.5, -2.86);
    sign('vert', 0.46, 1.84, -3.02, 2.15, PZ + 0.28, { flick: 1, back: true });
    sign('sub', 2.5, 0.375, 4.3, 2.55, -2.94, { op: 0.9, back: true });
    sign('cargo', 1.0, 0.5, 4.0, 1.75, -2.94, { op: 0.85, flick: 0.4, back: true });
    sign('keepOut', 1.0, 0.5, -4.3, 1.6, -2.94, { op: 0.9, back: true });
    sign('deck', 1.3, 0.37, -4.45, 2.45, -2.94, { op: 0.9, back: true });
    {
      const num = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.375), own(new THREE.MeshBasicMaterial({ map: sevenSeg(opts.nextDeck ?? 2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
      num.position.set(-3.5, 2.45, -2.94); add(num);
    }
    if (kiosk) sign('kiosk', 0.58, 0.38, 0, 1.22 + 0.03, 0.04 + 0.056, { rx: -0.5, to: kiosk });
    if (power) sign('volts', 0.56, 0.28, 0.18, 0.62, 0.335, { to: power, op: 0.9, flick: 0.6 });
    {
      const t = neon().clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping;
      t.repeat.set(0.62, 64 / 1024); t.offset.set(0, 1 - 320 / 1024);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.2), own(new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
      m.position.set(0, 3.48, PZ + 0.345); add(m); this.ticker = t;
    }
    // ---- the hologram over the pad: a scanned cylinder, two bands of text turning against each other, rising chevrons
    this.holo = own(new THREE.ShaderMaterial({ vertexShader: HOLO_VS, fragmentShader: HOLO_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uCol: { value: new THREE.Color() }, uT: { value: 0 }, uK: { value: 1 } } }));
    { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.46, 1.46, 3.0, 48, 1, true), this.holo); m.position.y = 1.62; add(m); }
    for (const [y, r, dir] of [[2.45, 1.32, 1], [0.75, 1.52, -1]] as const) {
      const t = neon().clone(); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping;
      t.repeat.set(2, 64 / 1024); t.offset.set(0, 1 - 384 / 1024);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 0.196, 48, 1, true), own(new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })));
      mesh.position.y = y; add(mesh); this.rings.push({ mesh, tex: t, dir });
    }
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(signGeo('arrows', 0.9, 1.35), own(new THREE.MeshBasicMaterial({ map: neon(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide })));
      m.rotation.x = -0.75; add(m); this.arrows.push(m);
    }
    this.beam = own(new THREE.ShaderMaterial({ vertexShader: HOLO_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uCol: { value: LIVE.clone() }, uT: { value: 0 }, uK: { value: 0 } } }));
    { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 8, 32, 1, true), this.beam); m.position.y = 4.1; add(m); }
    // ---- the floor: worn paint, and a runway of lights that chase towards the pad
    {
      const paint = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), own(new THREE.MeshLambertMaterial({ map: mark(), transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
      paint.rotation.x = -Math.PI / 2; paint.position.set(0, 0.03, 6.4); paint.renderOrder = 1; g.add(paint);
      this.runway = own(new THREE.ShaderMaterial({ vertexShader: HOLO_VS, fragmentShader: RUN_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: new THREE.Color() }, uT: { value: 0 }, uK: { value: 1 }, uMove: { value: 0 } } }));
      const run = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.2), this.runway);
      run.rotation.x = -Math.PI / 2; run.position.set(0, 0.04, 3.55); run.renderOrder = 2; g.add(run);
    }
    // ---- running lights up the two guide rails
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.05), own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
      m.position.set(i % 2 ? 0.93 : -0.93, 0, -2.7); add(m); this.railLights.push(m);
    }
    // ---- colour spilled on the wet floor by the tubes and the sign
    pool(-2.1, PZ + 1.1, 0x40ffe0, 3.4, 0.16); pool(2.1, PZ + 1.1, 0x40ffe0, 3.4, 0.16);
    pool(0, -1.9, 0xffa030, 5.5, 0.1); pool(-3.0, -1.6, 0xffa030, 2.6, 0.12);
    if (kiosk) pool(2.6, -0.1, 0x40e8ff, 2.2, 0.14);
  }

  update(dt: number, t: number, live: boolean, alarm = 0) {
    const want = this.arrival ? 0 : live ? 1 : 0;
    this.k += (want - this.k) * Math.min(1, dt * 3);
    const k = this.k;
    // the pad's light channel and the rail strips
    if (this.arrival) _c.copy(IDLE).multiplyScalar(0.55);
    else _c.copy(LOCKED).lerp(LIVE, k).multiplyScalar(k > 0.5 ? 0.85 + 0.25 * Math.sin(t * 6) : 0.6 + 0.3 * Math.sin(t * 2.2));
    for (const m of this.leds) { m.color.copy(_c); m.emissive.copy(_c); }
    for (const p of this.pools) { if (p.state) p.m.color.copy(_c); p.m.opacity = p.base * (p.state ? 0.7 + 0.3 * k : 0.85 + 0.15 * Math.sin(t * 3 + p.base * 40)); }
    for (const n of this.neonParts) n.m.emissiveIntensity = n.base * (0.92 + 0.08 * Math.sin(t * 50 + n.ph)) * (alarm > 0.3 && Math.sin(t * 23 + n.ph) > 0.8 ? 0.4 : 1);
    if (this.arrival) return;
    // signs hum; the tired ones cut out now and then
    for (const s of this.signs) {
      let v = 0.93 + 0.07 * Math.sin(t * 60 + s.ph);
      if (s.flick) { const q = (t * 0.37 + s.ph) % 7; if (q < 0.5 * s.flick) v *= Math.sin(q * 70) > 0 ? 0.25 : 1; else if (q > 6.8) v *= 0.5; }
      s.m.opacity = s.base * v;
    }
    if (this.lockSign && this.openSign) {
      (this.lockSign.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (0.75 + 0.25 * Math.sin(t * 4));
      (this.openSign.material as THREE.MeshBasicMaterial).opacity = k;
    }
    if (this.ticker) this.ticker.offset.x = (t * 0.06) % 1;
    _c.copy(LOCKED).lerp(LIVE, k);
    if (this.holo) { (this.holo.uniforms.uCol.value as THREE.Color).copy(_c); this.holo.uniforms.uT.value = t; this.holo.uniforms.uK.value = 0.35 + 0.65 * k; }
    for (const r of this.rings) {
      r.mesh.rotation.y = t * r.dir * (0.25 + 0.6 * k);
      const mm = r.mesh.material as THREE.MeshBasicMaterial; mm.color.copy(_c); mm.opacity = 0.35 + 0.5 * k;
    }
    this.arrows.forEach((a, i) => {
      const u = (t * 0.55 + i / 3) % 1;
      a.position.set(0, 0.5 + u * 2.6, 0.2);
      const mm = a.material as THREE.MeshBasicMaterial; mm.color.copy(LIVE); mm.opacity = k * Math.sin(u * Math.PI) * 0.75;
    });
    if (this.beam) { this.beam.uniforms.uT.value = t; this.beam.uniforms.uK.value = k * 0.5; }
    if (this.runway) { (this.runway.uniforms.uCol.value as THREE.Color).copy(_c); this.runway.uniforms.uT.value = t; this.runway.uniforms.uMove.value = 0.25 + 1.3 * k; this.runway.uniforms.uK.value = 0.75 + 0.75 * k; }
    this.railLights.forEach((m, i) => {
      const u = (t * (0.12 + 0.5 * k) + Math.floor(i / 2) / 4) % 1;
      m.position.y = 0.3 + u * 5.2;
      const mm = m.material as THREE.MeshBasicMaterial; mm.color.copy(_c); mm.opacity = Math.sin(u * Math.PI) * (0.5 + 0.5 * k);
    });
  }
}
