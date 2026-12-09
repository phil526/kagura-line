// The Blender models (tools/blender/make_models.py, packed into assets/packed): the cast in parts with their
// origins on the joints, and the props. Read straight from the inlined bytes (the Claude link blocks data: fetches).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import castUrl from '../../assets/packed/kl_cast.glb?url';
import propsUrl from '../../assets/packed/kl_props.glb?url';
import type { ZoneKey } from '../zones';
import { ramp } from './textures';
import { setCourierSource } from './courier';
// 0.5.0: the courier as a rigged 3D model (tools/rider3d/README.md), its colour texture beside it as a JPEG.
// Optional: the jointed stand-in is used if these are missing or fail to load.
const courierFiles = import.meta.glob('../../assets/models/kl_courier{.glb,.jpg,_glow.png}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const courierGlb = Object.entries(courierFiles).find(([k]) => k.endsWith('.glb'))?.[1];
const courierJpg = Object.entries(courierFiles).find(([k]) => k.endsWith('.jpg'))?.[1];
const courierGlow = Object.entries(courierFiles).find(([k]) => k.endsWith('_glow.png'))?.[1];   // 0.12.0: where his accent strips sit

export interface Piece { geo: THREE.BufferGeometry; mat: string; col: number; emit: number }
const kit = new Map<string, Piece[]>();
export let modelsReady = false;
export const modelErrors: string[] = [];

async function bytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  return (await fetch(url)).arrayBuffer();
}

export async function loadModels() {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  for (const url of [castUrl, propsUrl]) {
    try {
      const buf = await bytes(url);
      const g = await new Promise<any>((res, rej) => loader.parse(buf, '', res, rej));
      for (const node of g.scene.children as THREE.Object3D[]) {
        const pieces: Piece[] = [];
        node.updateMatrix();
        node.traverse(o => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const geo = m.geometry.clone();
          // child meshes of a multi-material node sit at identity; a single mesh node carries the joint itself
          if (m !== node) { m.updateMatrix(); geo.applyMatrix4(m.matrix); }
          const mm = m.material as THREE.MeshStandardMaterial;
          const e = mm.emissive ? mm.emissive.getHex() : 0;
          geo.userData.shared = true;
          const piece = { geo, mat: mm.name, col: mm.color.getHex(), emit: e && (mm.emissiveIntensity ?? 1) > 0 ? e : 0 };
          // 0.5.2: no pink on the props (Philip): the transit benches' and kiosks' ad screens glow a cold cyan instead
          if (/ScreenPink/.test(mm.name)) { piece.col = 0x5ec8dc; if (piece.emit) piece.emit = 0x5ec8dc; }
          pieces.push(piece);
        });
        kit.set(node.name, pieces);
      }
    } catch (e) { modelErrors.push(String(e)); }
  }
  modelsReady = kit.size > 0;
  if (courierGlb) {
    try {
      const buf = await bytes(courierGlb);
      const g = await new Promise<any>((res, rej) => loader.parse(buf, '', res, rej));
      let texture: THREE.Texture | null = null;
      if (courierJpg) {
        texture = await new THREE.TextureLoader().loadAsync(courierJpg);
        texture.flipY = false; texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
      }
      let glow: THREE.Texture | null = null;
      if (courierGlow) { glow = await new THREE.TextureLoader().loadAsync(courierGlow); glow.flipY = false; glow.colorSpace = THREE.NoColorSpace; }
      setCourierSource({ scene: g.scene, texture, glow });
    } catch (e) { modelErrors.push('courier: ' + e); }
  }
}

export function has(name: string) { return kit.has(name); }

// ---- materials: two flat tones (a 4-step ramp) and per-zone paint jobs for the machines
const matCache = new Map<string, THREE.MeshToonMaterial>();
export function toonMat(hex: number, emissive = 0): THREE.MeshToonMaterial {
  const k = hex + '/' + emissive;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshToonMaterial({ color: hex, gradientMap: ramp(), emissive: new THREE.Color(emissive || 0) }); matCache.set(k, m); }
  return m;
}

export type Paint = Partial<Record<string, number>>;
/** The machines' paint per zone (Philip: "rusty dock bots, clean white transit droids, green-lit server crawlers"). */
export const ZONE_PAINT: Record<ZoneKey, Record<string, Paint>> = {
  // 0.8.2 (Philip: "does the characters colours match the tone of the game?" -> "go ahead"): grim industrial machines.
  // Worn gunmetal and dirty off-white with rust and grime, hazard yellow only as small stripes, and one danger
  // colour (hot amber, DANGER below) for every eye, core and screen. No pink or purple anywhere.
  docks: {
    any: { KL_Shell: 0x8c857a, KL_Trim: 0x8a7032, KL_Metal: 0x3c4046, KL_Dark: 0x141518, KL_Dark2: 0x24262a, KL_Steel: 0x34373c, KL_SteelDark: 0x1a1b1e, KL_Hazard: 0x9c7a26, KL_GunMetal: 0x1c1d20 },
    crawler: { KL_Paint: 0x6e4428 }, hauler: { KL_Paint: 0x6a4630, KL_Shell: 0x7a756c }, picket: { KL_Shell: 0x76736c }, gull: { KL_Shell: 0x6e6c68 }, turret: {}, boss: {},
  },
  transit: {
    any: { KL_Shell: 0x9a9ca0, KL_Trim: 0x8a7032, KL_Metal: 0x3a3e46, KL_Dark: 0x15171b, KL_Dark2: 0x252830, KL_Steel: 0x363a42, KL_SteelDark: 0x1a1c20, KL_Hazard: 0x9c7a26, KL_GunMetal: 0x1c1d20 },
    crawler: { KL_Paint: 0x5c6068 }, hauler: { KL_Paint: 0x464e5a, KL_Shell: 0x84868a }, picket: { KL_Shell: 0x84868c }, gull: { KL_Shell: 0x76787e }, turret: {}, boss: {},
  },
  servers: {
    any: { KL_Shell: 0x7c8684, KL_Trim: 0x7a6a34, KL_Metal: 0x343c3c, KL_Dark: 0x121616, KL_Dark2: 0x1e2626, KL_Steel: 0x30383a, KL_SteelDark: 0x181c1e, KL_Hazard: 0x8e7426, KL_GunMetal: 0x1a1c1e },
    crawler: { KL_Paint: 0x3a4c46 }, hauler: { KL_Paint: 0x3c4846, KL_Shell: 0x6e7876 }, picket: { KL_Shell: 0x6c7472 }, gull: { KL_Shell: 0x646c6a }, turret: {}, boss: {},
  },
};
/** Every machine's eyes, cores and screens: one hot amber, so threats read at a glance in the dark. */
export const DANGER = 0xff7a18;
export const EYES = ['KL_EyeMagenta', 'KL_EyeCyan', 'KL_EyeGreen', 'KL_EyePink', 'KL_EyeAmber', 'KL_EyeViolet', 'KL_Glass'];
export const GOLD = 0xffc030;

const INK = new THREE.MeshBasicMaterial({ color: 0x0a0a10, side: THREE.BackSide });
const inkCache = new Map<number, THREE.MeshBasicMaterial>();
export function inkMat(col = 0x0a0a10) {
  if (col === 0x0a0a10) return INK;
  let m = inkCache.get(col);
  if (!m) { m = new THREE.MeshBasicMaterial({ color: col, side: THREE.BackSide }); inkCache.set(col, m); }
  return m;
}
const hullCache = new WeakMap<THREE.BufferGeometry, Map<number, THREE.BufferGeometry>>();
/** The ink outline: a welded copy pushed out along smooth normals, drawn back faces only. */
export function hull(geo: THREE.BufferGeometry, w: number): THREE.BufferGeometry {
  let byW = hullCache.get(geo);
  if (!byW) { byW = new Map(); hullCache.set(geo, byW); }
  let h = byW.get(w);
  if (h) return h;
  let g = new THREE.BufferGeometry(); g.setAttribute('position', geo.getAttribute('position').clone()); if (geo.index) g.setIndex(geo.index.clone());
  g = mergeVertices(g, 1e-4); g.computeVertexNormals();
  const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * w, p.getY(i) + n.getY(i) * w, p.getZ(i) + n.getZ(i) * w);
  g.userData.shared = true;
  byW.set(w, g);
  return g;
}

/** A model part as meshes (one per material) with ink outlines. `paint` swaps named materials' colours. */
export function buildPart(name: string, opts: { paint?: Paint; ink?: number; inkCol?: number; mirror?: boolean } = {}): THREE.Group | null {
  const pieces = kit.get(name);
  if (!pieces) return null;
  const g = new THREE.Group();
  const w = opts.ink ?? 0.038;
  for (const pc of pieces) {
    const col = opts.paint?.[pc.mat] ?? pc.col;
    const mesh = new THREE.Mesh(pc.geo, toonMat(col, pc.emit ? (opts.paint?.[pc.mat] ?? pc.emit) : 0));
    mesh.userData.matName = pc.mat;
    if (pc.emit) mesh.userData.eye = true;
    g.add(mesh);
    // 0.11.0: fine detail (materials named *Det: screws, slots, rail teeth, labels) carries no ink, so it stays crisp
    if (w > 0 && !pc.emit && !/Det$/.test(pc.mat)) { const o = new THREE.Mesh(hull(pc.geo, w), inkMat(opts.inkCol)); o.userData.ink = true; g.add(o); }
  }
  if (opts.mirror) g.scale.x = -1;
  return g;
}

/** Many copies of Blender parts baked into one mesh per material (0.5.0 wall dressing: one draw call per material,
 *  however many wall faces and pillars a deck has). No ink: these sit flat on walls. */
export function mergeParts(items: { name: string; m: THREE.Matrix4 }[]): THREE.Group {
  const by = new Map<string, { geos: THREE.BufferGeometry[]; col: number; emit: number }>();
  for (const it of items) for (const pc of kit.get(it.name) ?? []) {
    const k = pc.col + '/' + pc.emit;
    let e = by.get(k);
    if (!e) { e = { geos: [], col: pc.col, emit: pc.emit }; by.set(k, e); }
    const g = pc.geo.clone(); g.applyMatrix4(it.m);
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
    e.geos.push(g);
  }
  const out = new THREE.Group();
  for (const e of by.values()) {
    const geo = mergeGeometries(e.geos.map(g => g.index ? g.toNonIndexed() : g));
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, toonMat(e.col, e.emit));
    if (e.emit) mesh.userData.eye = true;
    out.add(mesh);
  }
  return out;
}
