// Dressing for a floor (0.2.0, Philip "Add all 10" level ideas and "Add all 5" lighting ideas): Blender wall
// pieces on the tall walls, windows onto the world outside, alarm beacons for lockdowns, light shafts under the
// lamps, wet reflections, steam vents, conveyor belts, blinking server lights, painted decals and the painted
// backdrop far below the deck.
import * as THREE from 'three';
import { CELL, C, type Level } from '../world';
import { buildPart, has } from './models';
import { glow } from './textures';

const backdrops = import.meta.glob('../../art/backdrop/*.jpg', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const decalFiles = import.meta.glob('../../art/decals/*.png', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const texCache = new Map<string, THREE.Texture>();
function tex(url: string, srgb = true): THREE.Texture {
  let t = texCache.get(url);
  if (!t) { t = new THREE.TextureLoader().load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; texCache.set(url, t); }
  return t;
}
export function backdropTex(zone: string): THREE.Texture | null {
  const f = Object.keys(backdrops).find(k => k.endsWith('/' + zone + '.jpg'));
  return f ? tex(backdrops[f]) : null;
}
function decalTex(name: string): THREE.Texture | null {
  const f = Object.keys(decalFiles).find(k => k.endsWith('/' + name + '.png'));
  return f ? tex(decalFiles[f]) : null;
}

/** A vertical fade for light shafts and reflections. */
let shaftTex: THREE.Texture | null = null;
function shaft(): THREE.Texture {
  if (shaftTex) return shaftTex;
  const c = document.createElement('canvas'); c.width = 8; c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 8, 128);
  shaftTex = new THREE.CanvasTexture(c);
  return shaftTex;
}
/** Soft on all sides: for the wet streaks on the floor. */
let streakTex: THREE.Texture | null = null;
function streak(): THREE.Texture {
  if (streakTex) return streakTex;
  const c = document.createElement('canvas'); c.width = 32; c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(32, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) {
    const u = (x + 0.5) / 32 - 0.5, v = y / 127;
    const a = Math.exp(-u * u * 28) * Math.pow(1 - v, 1.6) * (0.75 + 0.25 * Math.sin(y * 0.9 + x * 0.2));
    const i = (y * 32 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0);
  streakTex = new THREE.CanvasTexture(c);
  return streakTex;
}
/** A light cone that fades at its silhouette (so it never shows hard edges from above). */
function shaftMat(col: THREE.Color, op: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uCol: { value: col }, uOp: { value: op } },
    vertexShader: `varying float vY; varying float vF; void main(){ vY = uv.y; vec4 wp = modelMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(modelMatrix) * normal); vec3 v = normalize(cameraPosition - wp.xyz); vF = abs(dot(n, v)); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uOp; varying float vY; varying float vF; void main(){ float a = pow(vF, 2.5) * smoothstep(0.0, 0.9, vY) * uOp; gl_FragColor = vec4(uCol * a, 1.0); }`,
  });
}
let beltTex: THREE.CanvasTexture | null = null;
function belt(): THREE.CanvasTexture {
  if (beltTex) return beltTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1c1e22'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#2c3036' : '#24272c'; g.fillRect(0, i * 16, 64, 14); g.fillStyle = '#3a3e46'; g.fillRect(0, i * 16 + 14, 64, 2); }
  g.fillStyle = '#d8b030'; g.fillRect(0, 0, 4, 64); g.fillRect(60, 0, 4, 64);
  beltTex = new THREE.CanvasTexture(c); beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping; beltTex.colorSpace = THREE.SRGBColorSpace;
  return beltTex;
}
/** A night view through a window when the painted backdrop is missing. */
let viewTex: THREE.CanvasTexture | null = null;
function fallbackView(): THREE.Texture {
  if (viewTex) return viewTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#0a1020'); gr.addColorStop(1, '#203048');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 160; i++) { g.fillStyle = Math.random() < 0.5 ? '#ffb060' : '#60e0ff'; g.globalAlpha = Math.random(); g.fillRect(Math.random() * 256, 70 + Math.random() * 58, 2, 2); }
  viewTex = new THREE.CanvasTexture(c); viewTex.colorSpace = THREE.SRGBColorSpace;
  return viewTex;
}
/** A climber car silhouette with lit windows that slides past the transit windows. */
let trainTex: THREE.CanvasTexture | null = null;
function train(): THREE.Texture {
  if (trainTex) return trainTex;
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0c0e14'; g.fillRect(0, 10, 512, 44);
  for (let i = 0; i < 20; i++) { g.fillStyle = i % 5 === 2 ? '#e8b030' : '#ffe0a0'; g.fillRect(10 + i * 25, 20, 16, 14); }
  g.fillStyle = '#40e8ff'; g.fillRect(0, 44, 512, 3);
  trainTex = new THREE.CanvasTexture(c); trainTex.colorSpace = THREE.SRGBColorSpace;
  return trainTex;
}

export interface Decor {
  vents: { x: number; z: number }[];
  puddles: { x: number; z: number; r: number }[];
  update(dt: number, t: number, alarm: number): void;
}

const DRESS: Record<string, string[]> = {
  docks: ['KLW_pipes', 'KLW_pipes', 'KLW_vent', 'KLW_cables', 'KLW_lockers', 'KLW_window', 'KLW_window'],
  transit: ['KLW_screen', 'KLW_window', 'KLW_window', 'KLW_lockers', 'KLW_vent', 'KLW_cables', 'KLW_screen'],
  servers: ['KLW_pipes', 'KLW_cables', 'KLW_cables', 'KLW_vent', 'KLW_screen', 'KLW_pipes'],
};

export function zoneDecor(group: THREE.Group, lv: Level, tallFaces: { cx: number; cz: number; x: number; z: number }[], glowParts: THREE.Mesh[], own: <T extends THREE.Material>(m: T) => T): Decor {
  const R = lv.rand, zk = lv.zone.key;
  const beacons: { obj: THREE.Object3D; cone: THREE.Mesh; light: THREE.Mesh }[] = [];
  const windows: { train?: THREE.Mesh; phase: number }[] = [];
  const shafts: { m: THREE.Mesh; lamp: any; base: number }[] = [];
  const vents: { x: number; z: number }[] = [];
  const puddles: { x: number; z: number; r: number }[] = [];
  const belts: THREE.Texture[] = [];
  const view = backdropTex(zk) ?? fallbackView();
  const addPart = (name: string, x: number, z: number, ry = 0) => {
    const p = has(name) ? buildPart(name, { ink: 0.025 }) : null;
    if (!p) return null;
    p.position.set(x, 0, z); p.rotation.y = ry; group.add(p);
    p.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.ink) glowParts.push(m); });
    return p;
  };
  // ---- tall walls: dressing every few cells, a beacon per room, windows onto the world outside
  const beaconRooms = new Set<number>();
  for (const f of tallFaces) {
    const room = lv.rooms.find(r => f.cx >= r.x0 && f.cx < r.x0 + r.w && f.cz === r.z0 - 1);
    // 0.11.0: the lift gantry stands against the far wall of the lift room: keep that stretch of wall clear,
    // and hang that room's alarm beacon to the left of it
    const byLift = !!room && room.kind === 'lift' && Math.abs(f.x - lv.lift.x) < 6.2;
    if (room && room.kind !== 'start' && !beaconRooms.has(room.i) && f.cx === (room.kind === 'lift' ? Math.max(room.x0, room.x0 + Math.floor(room.w / 2) - 4) : room.x0 + Math.floor(room.w / 2) - 2)) {
      beaconRooms.add(room.i);
      const b = addPart('KLW_beacon', f.x, f.z);
      if (b) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.6, 5, 16, 1, true), own(new THREE.MeshBasicMaterial({ map: shaft(), color: 0xff2020, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
        cone.geometry.translate(0, -2.5, 0); cone.rotation.z = Math.PI / 2; cone.position.set(f.x, 2.9, f.z + 0.15);
        const holder = new THREE.Group(); holder.position.set(f.x, 2.9, f.z + 0.15); cone.position.set(0, 0, 0); holder.add(cone); group.add(holder);
        const light = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), own(new THREE.MeshBasicMaterial({ map: glow(), color: 0xff2020, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })));
        light.rotation.x = -Math.PI / 2; light.position.set(f.x, 0.04, f.z + 2.5); group.add(light);
        beacons.push({ obj: holder, cone, light });
      }
      continue;
    }
    if (byLift) continue;
    if ((f.cx * 7 + f.cz * 3) % 3 !== 0) continue;
    const list = DRESS[zk];
    const name = list[Math.floor(R() * list.length)];
    if (name === 'KLW_window') {
      if (!addPart(name, f.x, f.z)) continue;
      // the painted view, set into the frame
      const u0 = R() * 0.75;
      const vm = own(new THREE.MeshBasicMaterial({ map: view.clone(), fog: false }));
      (vm.map as THREE.Texture).needsUpdate = true;
      (vm.map as THREE.Texture).repeat.set(0.25, 0.4); (vm.map as THREE.Texture).offset.set(u0, 0.3);
      vm.color.setScalar(0.85);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), vm); pane.position.set(f.x, 1.75, f.z + 0.02); group.add(pane);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), own(new THREE.MeshBasicMaterial({ color: 0x80c0ff, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false })));
      glass.position.set(f.x, 1.75, f.z + 0.1); group.add(glass);
      const w: { train?: THREE.Mesh; phase: number } = { phase: R() * 10 };
      if (zk === 'transit') {
        const tm = own(new THREE.MeshBasicMaterial({ map: train(), transparent: true, fog: false }));
        const tr = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.5), tm); tr.position.set(f.x, 1.65, f.z + 0.04); group.add(tr);
        (tm.map as THREE.Texture).wrapS = THREE.ClampToEdgeWrapping;
        w.train = tr;
      }
      windows.push(w);
    } else addPart(name, f.x, f.z);
  }
  // ---- light shafts under the room lamps, and long wet reflections on the docks' floors
  for (const r of lv.rooms) for (const l of r.lamps) {
    const col = new THREE.Color(...lv.zone.lamps[l.col]);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 2.1, l.y, 20, 1, true), own(shaftMat(col, 0.2) as any));
    m.position.set(l.x, l.y / 2, l.z); group.add(m);
    shafts.push({ m, lamp: l, base: 0.1 });
    if (zk === 'docks' || zk === 'transit') {
      const rf = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 4.5), own(new THREE.MeshBasicMaterial({ map: streak(), color: col, transparent: true, opacity: zk === 'docks' ? 0.16 : 0.09, blending: THREE.AdditiveBlending, depthWrite: false })));
      rf.rotation.x = -Math.PI / 2; rf.position.set(l.x, 0.035, l.z + 2.4); rf.rotation.z = Math.PI; group.add(rf);
    }
    // a few lamps sputter
    l.flicker = R() < 0.18 ? 1 + R() * 3 : 0;
  }
  // ---- steam vents and puddles on free floor cells
  for (const r of lv.rooms) {
    if (r.kind === 'start') continue;
    const free = (cx: number, cz: number) => lv.at(cx, cz) === C.FLOOR;
    for (let k = 0; k < 2; k++) {
      const cx = r.x0 + 1 + Math.floor(R() * (r.w - 2)), cz = r.z0 + 1 + Math.floor(R() * (r.h - 2));
      if (!free(cx, cz)) continue;
      const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL;
      if (k === 0 && R() < (zk === 'servers' ? 0.8 : 0.5)) { if (addPart('KLX_steamVent', x, z)) vents.push({ x, z }); }
      else if (zk !== 'servers') puddles.push({ x, z, r: 0.8 + R() * 0.9 });
    }
    // a conveyor belt along one side of some dock rooms
    if (zk === 'docks' && R() < 0.4) {
      const cz = r.z0 + r.h - 2, len = r.w - 2;
      const bt = belt().clone(); bt.needsUpdate = true; bt.repeat.set(len, 1); bt.rotation = Math.PI / 2;
      const bm = new THREE.Mesh(new THREE.PlaneGeometry(len * CELL, 1.2), own(new THREE.MeshLambertMaterial({ map: bt })));
      bm.rotation.x = -Math.PI / 2; bm.position.set((r.x0 + 1 + len / 2) * CELL, 0.025, (cz + 0.5) * CELL); group.add(bm);
      belts.push(bt);
    }
  }
  // dark glossy puddles
  for (const p of puddles) {
    const pm = new THREE.Mesh(new THREE.CircleGeometry(p.r, 20), own(new THREE.MeshPhongMaterial({ color: 0x0a0e14, shininess: 160, specular: 0x8090a0, transparent: true, opacity: 0.7, depthWrite: false })));
    pm.rotation.x = -Math.PI / 2; pm.position.set(p.x, 0.03, p.z); pm.scale.set(1, 0.7 + R() * 0.3, 1); group.add(pm);
  }
  // ---- painted decals from the ChatGPT sheet
  const decal = (name: string, x: number, z: number, w: number, h: number, rot: number, op = 0.85) => {
    const t = decalTex(name); if (!t) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), own(new THREE.MeshLambertMaterial({ map: t, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.set(x, 0.028, z); m.renderOrder = 1; group.add(m);
  };
  for (const d of lv.doors) { decal('hazard', d.x, d.z + 1.6, d.w * 0.95, 0.6, 0); decal('arrow', d.x, d.z + 3.6, 1.4, 1.4, 0, 0.6); }
  for (const r of lv.rooms) {
    const cx = (r.x0 + r.w / 2) * CELL, cz = (r.z0 + r.h / 2) * CELL;
    if (r.kind === 'start') { decal('deck', cx, cz + 1, 2.4, 2.4, 0, 0.75); continue; }
    if (r.kind === 'lift') decal('circle', lv.lift.x, lv.lift.z, 4.6, 4.6, 0, 0.7);
    for (let k = 0; k < 3; k++) {
      const x = (r.x0 + 1 + R() * (r.w - 2)) * CELL, z = (r.z0 + 1 + R() * (r.h - 2)) * CELL;
      const kind = ['oil', 'grime', 'oil', 'grime', 'stencil', 'drain'][Math.floor(R() * 6)];
      const s = kind === 'stencil' ? 2.2 : kind === 'drain' ? 1.6 : 1.8 + R() * 1.6;
      decal(kind, x, z, s, s, kind === 'stencil' ? 0 : R() * 6.28, kind === 'grime' ? 0.6 : 0.8);
    }
  }
  // ---- the world far below the deck: the painted backdrop on a huge plane
  if (view) {
    const bt = view.clone(); bt.needsUpdate = true; bt.wrapS = bt.wrapT = THREE.MirroredRepeatWrapping; bt.repeat.set(2, 2);
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(lv.W * CELL * 3, lv.H * CELL * 3), own(new THREE.MeshBasicMaterial({ map: bt, fog: false, color: 0x6a6a7a })));
    bm.rotation.x = -Math.PI / 2; bm.position.set(lv.W * CELL / 2, -22, lv.H * CELL / 2); bm.renderOrder = -1; group.add(bm);
  }
  // ---- blinking server lights and screens: three phases of their own materials
  const blink: THREE.MeshToonMaterial[][] = [[], [], []];
  for (const m of glowParts) {
    const n = m.userData.matName as string;
    if (!n || !/Led|Screen/.test(n)) continue;
    const k = Math.floor(R() * 3);
    const own2 = (m.material as THREE.MeshToonMaterial).clone(); m.material = own2; blink[k].push(own2);
  }
  return {
    vents, puddles,
    update(dt, t, alarm) {
      for (const b of beacons) {
        b.obj.rotation.y = t * 7;
        (b.cone.material as THREE.MeshBasicMaterial).opacity = alarm * 0.35;
        (b.light.material as THREE.MeshBasicMaterial).opacity = alarm * (0.25 + 0.25 * Math.max(0, Math.sin(t * 7)));
      }
      for (const s of shafts) (s.m.material as THREE.ShaderMaterial).uniforms.uOp.value = s.base * (s.lamp.f ?? 1);
      for (const w of windows) if (w.train) {
        const ph = ((t + w.phase) % 9) / 9;
        w.train.visible = ph < 0.25;
        (w.train.material as THREE.MeshBasicMaterial).map!.offset.x = 1 - ph * 8;
      }
      for (const b of belts) b.offset.y -= dt * 0.6;
      blink.forEach((list, k) => { const v = 0.5 + 0.5 * (Math.sin(t * (3 + k * 2.3) + k) > -0.3 ? 1 : 0.15) * (0.8 + 0.2 * Math.sin(t * 17 + k)); for (const m of list) m.emissiveIntensity = v * 1.4; });
    },
  };
}
