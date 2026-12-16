// Characters: the Blender parts (models.ts) on joint groups posed by code each frame, shaded in two flat tones
// with an ink outline (the 90s cel look). Falls back to the 0.1.0 primitive models if the GLB fails to load.
import * as THREE from 'three';
import { buildPart, DANGER, EYES, GOLD, has, inkMat, modelsReady, toonMat, ZONE_PAINT, type Paint } from './models';
import * as prim from './primitives';
import { CourierModel, courierSource } from './courier';
import { ramp } from './textures';
import type { ZoneKey } from '../zones';

const INK = new THREE.MeshBasicMaterial({ color: 0x0a0a10, side: THREE.BackSide });
export function toon(hex: number, emissive = 0): THREE.MeshToonMaterial { return toonMat(hex, emissive); }
export const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

/** A primitive part with its ink outline (an inflated back-facing copy). */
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

export interface Rig {
  root: THREE.Group;   // placed at the feet, turned to face
  body: THREE.Group;   // hips (bobs)
  torso: THREE.Group;  // turns to aim
  head: THREE.Group;
  armL: THREE.Group; armR: THREE.Group; foreL: THREE.Group; foreR: THREE.Group;
  legL: THREE.Group; legR: THREE.Group; shinL: THREE.Group; shinR: THREE.Group;
  gun: THREE.Group; muzzle: THREE.Object3D;
  parts: THREE.Mesh[];
  hair?: THREE.Group;
  neck?: THREE.Object3D;   // where the scarf hangs from
  heatMats?: THREE.MeshToonMaterial[]; ammoMats?: THREE.MeshToonMaterial[];
  eyes?: THREE.Mesh[];
  model?: CourierModel;     // 0.5.0: the rigged 3D courier, posed from this stand-in
  flatShadow?: THREE.Object3D[]; reflection?: THREE.Object3D[];   // 0.5.2
  /** 0.5.2: the aim heading (world yaw) the held carbine is squared to; unset while rolling or dead */
  aim?: number;
  /** 0.10.0: the heavy weapon models (hidden until swapped in), the carbine's own meshes, and a flip on swap */
  heavy?: Record<string, THREE.Object3D>; carbine?: THREE.Object3D[]; gunSpin?: number;
  /** 0.14.0: how far the weapon is driven back along its barrel by the last shot (m), and how far along the barrel
   *  the left hand holds it (the rifle's long handguard, or 0.3 for the heavy weapons). */
  kick?: number; foreGrip?: number;
}
export interface FoeRig {
  root: THREE.Group; spin?: THREE.Object3D; legs: THREE.Object3D[]; turret?: THREE.Object3D; parts: THREE.Mesh[]; muzzle: THREE.Object3D; core?: THREE.Mesh; rig?: Rig;
  eyes: THREE.Mesh[];          // their own materials, brightened for wind-up tells
  rings?: THREE.Group[];       // boss armour rings (break off by phase)
  panels?: THREE.Group;        // boss armour petals (close over the core)
}

function limb(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }
function collect(o: THREE.Object3D): THREE.Mesh[] { const out: THREE.Mesh[] = []; o.traverse(c => { if ((c as THREE.Mesh).isMesh && !c.userData.ink) out.push(c as THREE.Mesh); }); return out; }
/** Give each glowing part its own material, so one machine's tell can brighten without lighting up the rest. */
function ownEyes(root: THREE.Object3D): THREE.Mesh[] {
  const eyes: THREE.Mesh[] = [];
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.eye) { m.material = (m.material as THREE.Material).clone(); eyes.push(m); } });
  return eyes;
}
const add = (g: THREE.Object3D, name: string, opts: Parameters<typeof buildPart>[1] = {}) => { const p = buildPart(name, opts); if (p) g.add(p); return p; };

// ------------------------------------------------------------------------------------------------ the hero
/** Rim light for the hero only: a cyan edge so he pops off the dark floor. */
function rimify(m: THREE.MeshToonMaterial, rim: THREE.Color, k: { value: number }): THREE.MeshToonMaterial {
  const mm = m.clone();
  mm.onBeforeCompile = sh => {
    sh.uniforms.rimCol = { value: rim }; sh.uniforms.rimK = k;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimCol; uniform float rimK;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float f = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0); totalEmissiveRadiance += rimCol * smoothstep(0.72, 0.98, f) * rimK; }');
  };
  mm.customProgramCacheKey = () => 'rim';
  return mm;
}
export const heroFx = { rim: { value: 0.9 } };

/**
 * 0.5.1 (Philip picked idea 1: "real light on the courier"): his own key light from the follow spotlight above him,
 * through a three-tone ramp (lit, half-tone, shadow) with a soft terminator and a darker core-shadow band where the
 * light turns away, and less flat ambient, so the 3D model reads as solid rather than evenly lit.
 * The game sets the direction (view space) and colour each frame.
 */
export const heroLight = {
  dir: { value: new THREE.Vector3(0, 1, 0) }, col: { value: new THREE.Color(1.15, 1.08, 0.98) }, amb: { value: 0.32 },
  // 0.5.2: a cool bounce on his dark side (idea 4), a stepped sheen (idea 5), moving shadows of the hanging lamps and
  // cables over him (idea 7: a gobo pattern in world space, the same one the floor pool under him uses)
  bounce: { value: new THREE.Color(0.1, 0.16, 0.22) }, sheen: { value: 0.32 }, dissolve: { value: 0 }, gobo: { value: null as THREE.Texture | null }, goboOff: { value: new THREE.Vector2() },
  // 0.12.0 (colouring idea 4): the room's coloured light on one side of him, a hard-edged band like a cel's second
  // light: teal by a live lift, amber by a locked one and by the signs, a sweeping red in a lockdown.
  // `envW` is where it comes from in the world (the game sets it); the main loop turns it to view space in `env`.
  env: { value: new THREE.Vector3(1, 0, 0) }, envW: new THREE.Vector3(1, 0.2, 0), envCol: { value: new THREE.Color(0, 0, 0) },
  // 0.12.0 (colouring idea 5): thin glowing strips (goggles, shoulders, pack) that show his state
  glow: { value: null as THREE.Texture | null }, accent: { value: new THREE.Color(0.2, 0.9, 0.75) },
  // 0.13.0: the lift's transporter. `beam` 0 = all there .. 1 = all gone; `beamT` is the clock its glitter runs on.
  beam: { value: 0 }, beamT: { value: 0 },
};
/**
 * 0.13.0 (Philip: "sort of a transporter ... they sort of disappear and reappear somewhere else"): lets a material of
 * the hero (body, carbine, pack) break up into small upright slivers of light. The slivers are cells fixed in the room
 * that drift upward; each has its own moment to go, twinkles before it does, and a bright edge runs ahead of the gaps.
 * Keeps whatever the material's shader already did.
 */
export function beamify<T extends THREE.Material>(m: T): T {
  if (m.userData.beam) return m;
  m.userData.beam = true;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.uniforms.uBeam = heroLight.beam; sh.uniforms.uBeamT = heroLight.beamT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBeam, uBeamT; varying vec3 vBW;')
      .replace('#include <opaque_fragment>', `if (uBeam > 0.0) {
        vec3 bq = vec3(vBW.x * 24.0, vBW.y * 5.0 - uBeamT * 2.6, vBW.z * 24.0);
        float bh = fract(sin(dot(floor(bq), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float bh2 = fract(bh * 91.73);
        float btw = 0.5 + 0.5 * sin(uBeamT * (9.0 + bh2 * 16.0) + bh * 6.283);
        float bv = bh * 0.78 + btw * 0.22;          // this sliver's turn to go
        float bg = uBeam * 1.3 - 0.22;               // everything below this has gone
        if (bv < bg) discard;
        float glint = smoothstep(bg + 0.16, bg, bv) * 2.6 + smoothstep(0.0, 0.35, uBeam) * (0.22 + 1.5 * btw * step(0.72, bh2));
        // he turns to light before he goes: his own colours give way to a pale teal glow, then the slivers leave
        float wash = smoothstep(0.0, 0.75, uBeam);
        outgoingLight = mix(outgoingLight, vec3(0.42, 0.98, 0.9) * (0.8 + 0.35 * btw), wash * 0.82) + mix(vec3(0.2, 0.9, 0.8), vec3(0.9, 1.0, 1.0), clamp(glint * 0.3, 0.0, 1.0)) * glint;
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key() + '|beam';
  m.needsUpdate = true;
  return m;
}
let blackT: THREE.Texture | null = null;
function blackTex(): THREE.Texture { if (!blackT) { blackT = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat); blackT.needsUpdate = true; } return blackT; }
let keyRampTex: THREE.Texture | null = null;
function keyRamp(): THREE.Texture {
  if (keyRampTex) return keyRampTex;
  const N = 64, d = new Uint8Array(N * 4);
  const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);   // dot(normal, light) * 0.5 + 0.5
    const key = sm(0.47, 0.53, u) * 0.55 + sm(0.76, 0.8, u) * 0.4;                    // shadow | half-tone | lit
    const core = 1 - 0.5 * sm(0.3, 0.42, u) * (1 - sm(0.44, 0.5, u));                 // a darker band before the terminator
    d[i * 4] = Math.round(key * 255); d[i * 4 + 1] = Math.round(core * 255); d[i * 4 + 2] = 0; d[i * 4 + 3] = 255;
  }
  keyRampTex = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat);
  keyRampTex.minFilter = keyRampTex.magFilter = THREE.LinearFilter; keyRampTex.needsUpdate = true;
  return keyRampTex;
}
function courierShade(m: THREE.MeshToonMaterial): THREE.MeshToonMaterial {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    Object.assign(sh.uniforms, { uKeyDir: heroLight.dir, uKeyCol: heroLight.col, uAmbK: heroLight.amb, uKeyRamp: { value: keyRamp() }, uBounce: heroLight.bounce, uSheen: heroLight.sheen, uGobo: heroLight.gobo, uGoboOff: heroLight.goboOff, uDiss: heroLight.dissolve, uEnvDir: heroLight.env, uEnvCol: heroLight.envCol, uGlowMap: heroLight.glow, uAccent: heroLight.accent });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vKW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvKW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uKeyDir, uKeyCol, uBounce; uniform float uAmbK, uSheen, uDiss; uniform sampler2D uKeyRamp, uGobo, uGlowMap; uniform vec2 uGoboOff; uniform vec3 uEnvDir, uEnvCol, uAccent; varying vec3 vKW;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        // 0.7.0 (VFX idea 10): on death he comes apart in small blocks, a lit edge running ahead of the gaps
        float dh = fract(sin(dot(floor(vKW * 14.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 0.85 + clamp(1.9 - vKW.y, 0.0, 1.9) * 0.08;
        if (uDiss > 0.0 && dh < uDiss) discard;
        float nl = dot(normal, uKeyDir);
        vec2 kr = texture2D(uKeyRamp, vec2(clamp(nl * 0.5 + 0.5, 0.01, 0.99), 0.5)).rg;
        float gobo = mix(1.0, texture2D(uGobo, vKW.xz / 7.0 + uGoboOff).r, 0.7);
        reflectedLight.indirectDiffuse *= uAmbK * kr.g;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * (1.0 - kr.r) * clamp(0.6 - nl, 0.0, 1.0) * 2.0;
        reflectedLight.directDiffuse = reflectedLight.directDiffuse * 0.5 + diffuseColor.rgb * uKeyCol * kr.r * 1.25 * gobo;
        // stepped highlight: brighter on light, smooth parts (goggles, buckles, the wet jacket's top)
        vec3 hv = normalize(uKeyDir + vec3(0.0, 0.0, 1.0));
        float sp = smoothstep(0.86, 0.9, dot(normal, hv)) * gobo;
        float shiny = 0.35 + 0.65 * smoothstep(0.25, 0.6, dot(diffuseColor.rgb, vec3(0.333)));
        reflectedLight.directDiffuse += uKeyCol * sp * shiny * uSheen;   // toon has no specular term: add it as light
        // 0.12.0: the room's colour as a hard-edged side light, strongest on the side that faces it, plus a thin
        // edge of the same colour where he turns away from the camera
        float el = smoothstep(0.18, 0.30, dot(normal, uEnvDir));
        float eedge = smoothstep(0.55, 0.8, 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0)) * smoothstep(-0.2, 0.25, dot(normal, uEnvDir));
        reflectedLight.directDiffuse += (diffuseColor.rgb * 0.9 + 0.1) * uEnvCol * (el * 0.85 + eedge * 0.9);
        #ifdef USE_MAP
        totalEmissiveRadiance += uAccent * texture2D(uGlowMap, vMapUv).r;   // 0.12.0: the state strips
        #endif
        if (uDiss > 0.0 && dh < uDiss + 0.07) reflectedLight.directDiffuse += vec3(0.5, 0.9, 1.0) * 3.0;
      }`);
  };
  m.customProgramCacheKey = () => 'courier-key4';
  return m;
}

/**
 * The stand-in hero: a courier in an orange jacket, olive cargo trousers, goggles on the forehead and a red scarf
 * (as in the title painting). Philip will design his own hero; this one holds the place.
 */
export function makeHero(ghost?: THREE.Material): Rig {
  if (!modelsReady || !has('KLH_torso')) return prim.makeHeroPrim();
  const root = new THREE.Group();
  const body = limb(root, 0, 0.92, 0);
  const torso = limb(body, 0, 0.08, 0);
  const head = limb(torso, 0, 0.62, 0);
  const hair = limb(head, 0, 0, 0);
  const armL = limb(torso, -0.27, 0.45, 0), armR = limb(torso, 0.27, 0.45, 0);
  const foreL = limb(armL, 0, -0.32, 0), foreR = limb(armR, 0, -0.32, 0);
  const legL = limb(body, -0.11, -0.06, 0), legR = limb(body, 0.11, -0.06, 0);
  const shinL = limb(legL, 0, -0.42, 0.02), shinR = limb(legR, 0, -0.42, 0.02);
  const gun = limb(foreR, 0, -0.3, 0.06); gun.rotation.x = Math.PI / 2;
  const o = { ink: ghost ? 0 : 0.034 };
  add(body, 'KLH_body', o); add(torso, 'KLH_torso', o); add(head, 'KLH_head', o); add(hair, 'KLH_hair', o);
  add(armL, 'KLH_armL', o); add(armR, 'KLH_armR', o); add(foreL, 'KLH_foreL', o); add(foreR, 'KLH_foreR', o);
  add(legL, 'KLH_legL', o); add(legR, 'KLH_legR', o); add(shinL, 'KLH_shinL', o); add(shinR, 'KLH_shinR', o);
  add(gun, 'KLH_gun', { ink: ghost ? 0 : 0.018 });
  const carbine = [...gun.children];
  const heavy: Record<string, THREE.Object3D> = {};
  if (!ghost) for (const id of Object.keys(HEAVY_MZ)) { const h = new THREE.Group(); h.userData.heavy = true; if (add(h, 'HVY_' + id, { ink: 0.016 })) { h.visible = false; gun.add(h); heavy[id] = h; } }
  const muzzle = new THREE.Object3D(); muzzle.position.copy(CARBINE_MZ); gun.add(muzzle);
  const neck = new THREE.Object3D(); neck.position.set(0, 0.56, -0.1); torso.add(neck);
  const eyes: THREE.Mesh[] = [];
  const rim = new THREE.Color(0xffc48c);   // 0.8.3: a warm, thin rim (the cold cyan one washed him out)
  root.traverse(q => {
    const m = q as THREE.Mesh;
    if (!m.isMesh) return;
    if (ghost) { m.material = ghost; return; }
    if (m.userData.ink) { m.material = inkMat(0x07070c); return; }
    if (m.userData.eye) { m.material = (m.material as THREE.Material).clone(); eyes.push(m); return; }
    m.material = rimify(m.material as THREE.MeshToonMaterial, rim, heroFx.rim);
  });
  const heatMats: THREE.MeshToonMaterial[] = [], ammoMats: THREE.MeshToonMaterial[] = [];
  const rig: Rig = { root, body, torso, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, gun, muzzle, parts: collect(root), hair, neck, eyes, heavy, carbine, heatMats, ammoMats };
  // 0.5.0: the rigged 3D courier wears the stand-in's pose; the stand-in hides, all but its carbine
  const src = courierSource;
  if (src) {
    heroLight.glow.value = src.glow ?? blackTex();
    const look = (map: THREE.Texture | null) => ghost ?? courierShade(rimify(new THREE.MeshToonMaterial({ map, color: 0xffffff, gradientMap: ramp() }), rim, heroFx.rim));
    const model = new CourierModel(src.scene, look, src.texture, ghost ? 0 : 0.021, COURIER_FACING);   // 0.8.3: thicker ink (was 0.012)
    if (model.ok) {
      root.traverse(q => { if ((q as THREE.Mesh).isMesh && !isUnder(q, gun)) q.visible = false; });
      root.add(model.group);
      // the carbine leaves the stand-in's hand for the model's: a marker keeps the stand-in's grip for its aim
      const gunRef = new THREE.Object3D(); gunRef.position.copy(gun.position); gunRef.quaternion.copy(gun.quaternion);
      foreR.add(gunRef); foreR.remove(gun); root.add(gun); gun.scale.setScalar(0.82);
      model.gun = gun; model.gunRef = gunRef;
      // a worn gunmetal carbine rather than a toy one (Philip: "more realistic and authentic")
      if (!ghost) gun.traverse(q => {
        const m = q as THREE.Mesh;
        if (!m.isMesh || m.userData.ink || isHeavy(m)) return;
        const mm = (m.material as THREE.MeshToonMaterial).clone();
        const l = mm.color.r * 0.3 + mm.color.g * 0.59 + mm.color.b * 0.11;
        mm.color.lerp(new THREE.Color(l, l, l), 0.6).multiplyScalar(0.8);
        mm.emissive.multiplyScalar(0.45);
        m.material = mm;
      });
      rig.model = model; rig.parts = [...model.meshes]; rig.eyes = [];
      if (!ghost) { rig.flatShadow = model.flat('shadow', null); rig.reflection = model.flat('reflect', src.texture); }
    }
  }
  // 0.11.0: the parts of each gun that come alive (after the recolour above, which hands out new materials)
  if (!ghost) gun.traverse(q => {
    const m = q as THREE.Mesh;
    if (!m.isMesh || m.userData.ink) return;
    if (m.userData.matName === 'KL_HeatCoil') heatMats.push(m.material as THREE.MeshToonMaterial);
    if (m.userData.matName === 'KL_AmmoLed') { const mm = (m.material as THREE.MeshToonMaterial); mm.emissiveIntensity = 1; ammoMats.push(mm); }
  });
  return rig;
}
/** Which way the generated model faces in its own file (turned so it faces +Z like the stand-in). */
const COURIER_FACING = 0;
const CARBINE_MZ = new THREE.Vector3(0, 0.02, 0.96);   // 0.14.0: the rifle's longer barrel
/** 0.10.0: where each heavy weapon's shots leave, in the gun's frame (tools/blender/make_models.py make_weapons). */
export const HEAVY_MZ: Record<string, THREE.Vector3> = {
  scatter: new THREE.Vector3(0, 0.03, 0.72), cutter: new THREE.Vector3(0, 0.02, 0.53), blade: new THREE.Vector3(0, 0, 0.6),
  emp: new THREE.Vector3(0, 0.03, 0.5), arc: new THREE.Vector3(0, 0.03, 0.54), line: new THREE.Vector3(0, 0.02, 0.9),
  twin: new THREE.Vector3(0, 0.03, 0.31), cable: new THREE.Vector3(0, 0.05, 0.48), grapple: new THREE.Vector3(0, 0.02, 0.53),
  mines: new THREE.Vector3(0, 0.04, 0.33),
};
const HEAT_HOT = new THREE.Color(0xff5a10), AMMO_OK = new THREE.Color(0x40ff90), AMMO_LOW = new THREE.Color(0xffb030), AMMO_OUT = new THREE.Color(0xff3020);
/** 0.11.0: the guns' live details. heat 0..1 makes the muzzle rings and cooling fins glow; ammo 0..1 turns the round
 *  counters from green to amber to a blinking red (pass -1 for the carbine, which never runs dry). */
export function gunGlow(rig: Rig, heat: number, ammo: number, t: number) {
  const h = heat * heat;
  for (const m of rig.heatMats ?? []) { m.emissive.copy(HEAT_HOT).multiplyScalar(h * 1.6); }
  const c = ammo < 0 || ammo > 0.5 ? AMMO_OK : ammo > 0.2 ? AMMO_LOW : AMMO_OUT;
  const k = ammo >= 0 && ammo <= 0.2 ? (Math.sin(t * 14) > 0 ? 1 : 0.15) : 1;
  for (const m of rig.ammoMats ?? []) { m.color.copy(c); m.emissive.copy(c).multiplyScalar(k); }
}
/** Put a heavy weapon (or '' for the carbine) in the courier's hands. */
export function setHeavy(rig: Rig, id: string) {
  if (!rig.heavy) return;
  const has = !!id && !!rig.heavy[id];
  for (const o of rig.carbine ?? []) o.visible = !has;
  for (const [k, o] of Object.entries(rig.heavy)) o.visible = has && k === id;
  rig.muzzle.position.copy(has ? HEAVY_MZ[id] : CARBINE_MZ);
}
function isHeavy(o: THREE.Object3D) { for (let x: THREE.Object3D | null = o; x; x = x.parent) if (x.userData.heavy) return true; return false; }
function isUnder(o: THREE.Object3D, top: THREE.Object3D) { for (let x: THREE.Object3D | null = o; x; x = x.parent) if (x === top) return true; return false; }

/** Pose a biped: run cycle from speed, upper body turned to the aim, both hands on the gun. */
export function poseBiped(r: Rig, t: number, speed: number, aimYaw: number, moveYaw: number, opts: { roll?: number; hurt?: number; recoil?: number; dead?: number; shot?: number; melee?: number; down?: number; shrug?: number; rifle?: number; firing?: number } = {}) {
  const run = Math.min(1, speed / 6);
  const ph = t * (7 + run * 5);
  const s = Math.sin(ph), c = Math.cos(ph);
  let legYaw = speed > 0.3 ? moveYaw : aimYaw;
  let back = 1;
  if (Math.abs(angDiff(legYaw, aimYaw)) > Math.PI * 0.6) { legYaw = legYaw + Math.PI; back = -1; }
  r.root.rotation.y = legYaw;
  // 0.5.2: the upper body turns TO the aim (the sign was flipped, so firing on the run pointed the gun away from the shots)
  const twist = angDiff(legYaw, aimYaw);
  r.torso.rotation.set(0, twist, 0);
  r.aim = opts.roll || opts.dead || opts.down || (opts.melee ?? 0) > 0 ? undefined : opts.shot !== undefined && Math.abs(angDiff(opts.shot, aimYaw)) < 0.7 ? opts.shot : aimYaw;
  r.legL.rotation.set(s * 0.8 * run * back, 0, 0); r.legR.rotation.set(-s * 0.8 * run * back, 0, 0);
  r.shinL.rotation.x = Math.max(0, -c) * 1.0 * run + 0.05; r.shinR.rotation.x = Math.max(0, c) * 1.0 * run + 0.05;
  // breathing when still, a lean into the run, a bob on each stride
  const breathe = (1 - run) * Math.sin(t * 2.2);
  r.body.position.y = 0.92 + Math.abs(s) * 0.06 * run - run * 0.05 + breathe * 0.008;
  r.body.rotation.set(run * 0.16, 0, Math.sin(ph) * 0.04 * run);
  r.torso.rotation.x = -run * 0.05 + breathe * 0.02;
  // two hands on the carbine; a kick on every shot
  const rec = opts.recoil ?? 0;
  r.torso.rotation.x -= rec * 0.07;
  r.armR.rotation.set(-1.35 + rec * 0.3, 0, 0.05);
  r.foreR.rotation.set(-0.2 - rec * 0.15, 0, 0);
  r.armL.rotation.set(-1.25 + rec * 0.15, 0, 0.72);
  r.foreL.rotation.set(-0.55, 0, -0.35);
  r.head.rotation.set(0.05 - rec * 0.05, 0, 0);
  if (r.hair) r.hair.rotation.set(-run * 0.08 + Math.abs(s) * 0.05 * run + breathe * 0.01, 0, Math.sin(ph * 0.5) * 0.03 * run);
  // 0.14.0 (Philip: "a rifle with bullets ... make the animations and visual closer to the original video reference"):
  // the rifle is held in at the shoulder, not out at arm's length: the right elbow down and back with the hand at his
  // chest, cheek on the stock, the body leaning into it. While he fires standing still he drops into a braced stance,
  // one foot forward and the knees bent; every shot jolts the shoulder back.
  const rf = opts.rifle ?? 0;
  if (rf > 0) {
    const fs = opts.firing ?? 0, st = fs * (1 - run);
    r.armR.rotation.set(-0.12 + rec * 0.16, 0, 0.34);
    r.foreR.rotation.set(-1.95 + rec * 0.1, 0, 0);
    r.armL.rotation.set(-0.95 + rec * 0.1, 0, 0.5);
    r.foreL.rotation.set(-0.8, 0, -0.3);
    r.torso.rotation.x += 0.1 + fs * 0.08 - rec * 0.05;
    r.torso.rotation.z = -0.05 * fs;
    r.head.rotation.set(0.16 - rec * 0.06, 0, -0.14);
    r.body.position.y -= 0.06 * st;
    r.legL.rotation.x -= 0.34 * st; r.shinL.rotation.x += 0.36 * st;
    r.legR.rotation.x += 0.26 * st; r.shinR.rotation.x += 0.3 * st;
  }
  // 0.6.0 (combat idea 7): a stock strike, a short sweep of the shoulders with the carbine swung across
  const ml = opts.melee ?? 0;
  if (ml > 0) {
    const k = Math.sin(Math.min(1, ml) * Math.PI), sweep = 0.7 - ml * 1.5;
    r.torso.rotation.y += sweep * k; r.torso.rotation.x += 0.18 * k;
    r.armR.rotation.x = -1.35 + 0.25 * k; r.armR.rotation.z = 0.05 - 0.5 * k; r.foreR.rotation.x = -0.2 - 0.6 * k;
    r.armL.rotation.x = -1.25 + 0.2 * k;
  }
  const hurt = opts.hurt ?? 0;
  if (hurt > 0) { r.torso.rotation.x += hurt * 0.35; r.head.rotation.x -= hurt * 0.3; r.head.rotation.z = Math.sin(t * 40) * 0.1 * hurt; r.armL.rotation.x += hurt * 0.4; }
  if (opts.roll && opts.roll > 0) {
    // a tucked forward roll about the hips
    const a = (1 - opts.roll) * Math.PI * 2;
    r.root.rotation.y = moveYaw;
    r.torso.rotation.set(0.5, 0, 0);
    r.body.rotation.set(a, 0, 0);
    r.body.position.y = 0.5 + Math.sin(a / 2) * 0.12;
    r.legL.rotation.x = r.legR.rotation.x = -1.6; r.shinL.rotation.x = r.shinR.rotation.x = 2.2;
    r.armL.rotation.set(-0.9, 0, 0.3); r.armR.rotation.set(-0.9, 0, -0.3); r.foreL.rotation.set(-1.2, 0, 0); r.foreR.rotation.set(-1.2, 0, 0);
    r.head.rotation.set(0.6, 0, 0);
  }
  if (opts.dead && opts.dead > 0) {
    const k = Math.min(1, opts.dead * 2);
    r.body.rotation.x = -k * 1.4; r.body.position.y = 0.92 - k * 0.7;
  }
  // 0.10.0 (Philip picked death ideas 1 and 7): going down in stages (0 standing .. 1 lying on his side), and the
  // same stages played back to get up on the lift pad; shrug = a roll of the shoulder once he is up
  const dn = opts.down ?? 0;
  if (dn > 0) {
    const ease = (a: number, b: number) => { const x = Math.max(0, Math.min(1, (dn - a) / (b - a))); return x * x * (3 - 2 * x); };
    const buckle = ease(0, 0.35), kneel = ease(0.3, 0.65), side = ease(0.62, 1);
    r.torso.rotation.set(0.25 * buckle + 0.45 * kneel - 0.3 * side, twist * (1 - buckle), 0.1 * side);
    r.body.position.y = 0.92 - 0.3 * buckle - 0.2 * kneel - 0.22 * side;
    r.body.rotation.set(0.12 * buckle - 0.05 * kneel, 0, 1.42 * side);
    r.legL.rotation.set(-0.7 * buckle - 0.7 * kneel + 0.6 * side, 0, 0); r.legR.rotation.set(-0.4 * buckle - 1.0 * kneel + 0.9 * side, 0, 0);
    r.shinL.rotation.x = 1.2 * buckle + 1.0 * kneel - 0.6 * side; r.shinR.rotation.x = 0.9 * buckle + 1.4 * kneel - 0.8 * side;
    // the arms let go of the gun and hang, then fall loose
    const loose = Math.max(buckle, kneel);
    r.armR.rotation.set(-1.35 + 1.2 * loose, 0, 0.05 + 0.15 * loose); r.foreR.rotation.set(-0.2 - 0.3 * loose, 0, 0);
    r.armL.rotation.set(-1.25 + 1.1 * loose, 0, 0.72 - 0.6 * loose); r.foreL.rotation.set(-0.55 + 0.1 * loose, 0, -0.35 + 0.3 * loose);
    r.head.rotation.set(0.05 + 0.5 * kneel - 0.2 * side, 0, 0.2 * side);
  }
  const sh = opts.shrug ?? 0;
  if (sh > 0) { const k = Math.sin(sh * Math.PI); r.armR.rotation.z += 0.35 * k; r.torso.rotation.z = -0.12 * k; r.head.rotation.z = 0.15 * k; r.armR.rotation.x += 0.25 * Math.sin(sh * Math.PI * 2); }
  r.model?.sync(r);
}

export function angDiff(a: number, b: number) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

// ------------------------------------------------------------------------------------------------ foes
export type Look = { zone: ZoneKey; champion: boolean };
function paintFor(type: string, look: Look): Paint {
  const z = ZONE_PAINT[look.zone];
  const p: Paint = { ...z.any, ...(z[type] ?? {}) };
  // 0.5.0: muted, worn paint like the reference's machines (Philip: "more realistic and authentic")
  for (const k of Object.keys(p)) { const c = new THREE.Color(p[k]!); const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.lerp(new THREE.Color(l, l, l), 0.25).multiplyScalar(0.95); p[k] = c.getHex(); }
  for (const e of EYES) p[e] = DANGER;
  if (look.champion) { p.KL_Trim = GOLD; p.KL_Dark2 = 0x8a6a20; }
  return p;
}
const optsFor = (type: string, look: Look, ink = 0.03) => ({ paint: paintFor(type, look), ink, inkCol: look.champion ? GOLD : undefined });
const fallback = (r: Omit<FoeRig, 'eyes'>): FoeRig => ({ ...r, eyes: r.core ? [r.core] : [] });

/** GULL: a flat survey drone with swept wings and a rotor ring. */
export function makeGull(look: Look): FoeRig {
  if (!has('KLG_body')) return fallback(prim.makeGullPrim());
  const root = new THREE.Group();
  const hover = limb(root, 0, 1.5, 0);
  add(hover, 'KLG_body', optsFor('gull', look));
  const spin = limb(hover, 0, 0, 0);
  add(spin, 'KLG_rotor', optsFor('gull', look, 0.02));
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, -0.02, 0.5); hover.add(muzzle);
  const eyes = ownEyes(root);
  return { root, spin, legs: [hover], parts: collect(root), muzzle, core: eyes[0], eyes };
}

/** CRAWLER: a low, wide six-legged maintenance crab that runs you down and bites. */
export function makeCrawler(look: Look): FoeRig {
  if (!has('KLC_body')) return fallback(prim.makeCrawlerPrim());
  const root = new THREE.Group();
  const body = limb(root, 0, 0.45, 0);
  add(body, 'KLC_body', optsFor('crawler', look));
  const legs: THREE.Object3D[] = [];
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1, k = i % 3;
    const hip = limb(body, side * 0.3, 0, -0.3 + k * 0.3);
    add(hip, 'KLC_leg', { ...optsFor('crawler', look, 0.02), mirror: side < 0 });
    hip.userData.side = side; hip.userData.k = k;
    legs.push(hip);
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.1, 0.6); body.add(muzzle);
  const eyes = ownEyes(root);
  return { root, legs, parts: collect(root), muzzle, spin: body, core: eyes[0], eyes };
}

function makeBiped(prefix: string, look: Look, hipY: number): Rig {
  const root = new THREE.Group();
  const body = limb(root, 0, hipY, 0);
  const torso = limb(body, 0, 0.08, 0);
  const head = limb(torso, 0, 0.6, 0);
  const armL = limb(torso, -0.29, 0.46, 0), armR = limb(torso, 0.29, 0.46, 0);
  const foreL = limb(armL, 0, -0.34, 0), foreR = limb(armR, 0, -0.34, 0);
  const legL = limb(body, -0.12, -0.06, 0), legR = limb(body, 0.12, -0.06, 0);
  const shinL = limb(legL, 0, -0.44, 0), shinR = limb(legR, 0, -0.44, 0);
  const gun = limb(foreR, 0, -0.32, 0.06); gun.rotation.x = Math.PI / 2;
  const o = optsFor('picket', look);
  for (const [g, n] of [[body, 'body'], [torso, 'torso'], [head, 'head'], [armL, 'armL'], [armR, 'armR'], [foreL, 'foreL'], [foreR, 'foreR'], [legL, 'legL'], [legR, 'legR'], [shinL, 'shinL'], [shinR, 'shinR'], [gun, 'gun']] as const) add(g, prefix + n, o);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 0.92); gun.add(muzzle);
  return { root, body, torso, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, gun, muzzle, parts: collect(root) };
}

/** PICKET: a tall thin security android with a long rifle; fires aimed bursts after its visor flares. */
export function makePicket(look: Look): FoeRig {
  if (!has('KLP_torso')) return fallback(prim.makePicketPrim());
  const r = makeBiped('KLP_', look, 0.98);
  const eyes = ownEyes(r.root);
  r.parts = collect(r.root);
  return { root: r.root, legs: [], parts: r.parts, muzzle: r.muzzle, rig: r, eyes, core: eyes[0] };
}

/** HAULER: a wide hunched cargo loader on two thick legs with claw arms; slow, tough, fires rings and charges. */
export function makeHauler(look: Look): FoeRig {
  if (!has('KLU_body')) return fallback(prim.makeHaulerPrim());
  const root = new THREE.Group();
  const body = limb(root, 0, 1.7, 0);
  const o = optsFor('hauler', look, 0.04);
  add(body, 'KLU_body', o);
  const turret = limb(body, 0, 0.6, 0.3);
  add(turret, 'KLU_turret', o);
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const hip = limb(body, sx * 0.55, -0.5, 0);
    add(hip, 'KLU_leg', { ...o, mirror: sx < 0 });
    legs.push(hip);
    const arm = limb(body, sx * 0.9, 0.1, 0.2);
    add(arm, 'KLU_arm', { ...o, mirror: sx < 0 });
    legs.push(arm);
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.1, 0.9); body.add(muzzle);
  const eyes = ownEyes(root);
  return { root, legs, parts: collect(root), muzzle, turret, spin: body, core: eyes[0], eyes };
}

/** TURRET: a squat floor gun dome that unfolds, spins up and sprays spirals. */
export function makeTurret(look: Look): FoeRig {
  if (!has('KLT_base')) return fallback(prim.makeTurretPrim());
  const root = new THREE.Group();
  add(root, 'KLT_base', optsFor('turret', look, 0.04));
  const turret = limb(root, 0, 0.6, 0);
  add(turret, 'KLT_head', optsFor('turret', look, 0.04));
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 0.95); turret.add(muzzle);
  const eyes = ownEyes(root);
  return { root, legs: [], parts: collect(root), muzzle, turret, core: eyes[eyes.length - 1], eyes };
}

/** THE WARDEN CORE: a glowing core in three rotating armour rings on six spider legs, with petals of armour that
 *  close over the core between attacks (it only takes full damage while they are open). */
export function makeBoss(look: Look): FoeRig {
  if (!has('KLB_core')) return fallback(prim.makeBossPrim());
  const root = new THREE.Group();
  const body = limb(root, 0, 2.6, 0);
  const o = optsFor('boss', look, 0.05);
  add(body, 'KLB_core', { ...o, ink: 0 });
  add(body, 'KLB_frame', o);
  const spin = limb(body, 0, 0, 0);
  const rings: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) { const g = limb(spin, 0, 0, 0); add(g, 'KLB_ring' + i, o); g.rotation.set((i - 1) * 0.5, i * 0.8, 0); rings.push(g); }
  const panels = limb(body, 0, 0, 0);
  for (let i = 0; i < 4; i++) { const hinge = limb(panels, 0, 0, 0); hinge.rotation.y = (i / 4) * Math.PI * 2; add(hinge, 'KLB_panel', o); }
  const legs: THREE.Object3D[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const hip = limb(body, Math.sin(a) * 0.9, -0.3, Math.cos(a) * 0.9); hip.rotation.y = a;
    add(hip, 'KLB_leg', o);
    legs.push(hip);
  }
  const turret = limb(body, 0, 0, 0);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 1.2); turret.add(muzzle);
  const eyes = ownEyes(root);
  const core = eyes.find(e => e.userData.matName === 'KL_EyeMagenta' && e.parent?.parent === body) ?? eyes[0];
  return { root, spin, legs, parts: collect(root), muzzle, turret, core, eyes, rings, panels };
}
