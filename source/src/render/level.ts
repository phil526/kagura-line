// Turns a Level into meshes: painted floors, walls, cover, props, doors, lamps and the lift.
import * as THREE from 'three';
import { C, CELL, type Level, type Prop } from '../world';
import { aoEdge, aoRect, blob as blobTex, glow, swatch } from './textures';
import { buildPart, has, mergeParts } from './models';
import { fadeable, fadeInk } from './fade';
import { zoneDecor, type Decor } from './decor';

class Builder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  quad(p: number[][], n: number[], uv: number[][], c: number[] | number[][] = [1, 1, 1]) {
    const b = this.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      this.pos.push(...p[i]); this.nor.push(...n); this.uv.push(...uv[i]);
      const cc = Array.isArray(c[0]) ? (c as number[][])[i] : (c as number[]);
      this.col.push(cc[0], cc[1], cc[2]);
    }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** An axis-aligned box's visible faces (no bottom). */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, uvScale: number, shade = 1, sides = true) {
    const s = uvScale, k = shade;
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[x0 / s, z1 / s], [x1 / s, z1 / s], [x1 / s, z0 / s], [x0 / s, z0 / s]], [k, k, k]);
    if (!sides) return;
    const ks = k * 0.78, kd = k * 0.55;
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[x0 / s, y0 / s], [x1 / s, y0 / s], [x1 / s, y1 / s], [x0 / s, y1 / s]], [ks, ks, ks]);
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[x1 / s, y0 / s], [x0 / s, y0 / s], [x0 / s, y1 / s], [x1 / s, y1 / s]], [kd, kd, kd]);
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [[z1 / s, y0 / s], [z0 / s, y0 / s], [z0 / s, y1 / s], [z1 / s, y1 / s]], [k * 0.68, k * 0.68, k * 0.68]);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [[z0 / s, y0 / s], [z1 / s, y0 / s], [z1 / s, y1 / s], [z0 / s, y1 / s]], [k * 0.68, k * 0.68, k * 0.68]);
  }
  mesh(mat: THREE.Material): THREE.Mesh | null {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}

export interface PropView { prop: Prop; obj: THREE.Object3D }
export interface DoorView { obj: THREE.Object3D; light: THREE.Mesh }

/** 0.8.0 (VFX idea 2): a cone of light under a lamp, lit through the rain, steam and dust (motes drift down it). */
const SHAFT_VS = `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SHAFT_FS = `uniform vec3 uCol; uniform float uK, uT, uMotes; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  float face = pow(abs(vN.z), 1.6);                // soft at the silhouette, so it reads as a volume
  float down = smoothstep(0.0, 0.35, vUv.y) * (0.35 + 0.65 * vUv.y);   // brightest by the lamp, fading toward the floor
  float streak = 0.75 + 0.25 * sin(vUv.x * 50.0 + sin(vUv.x * 13.0) * 2.0);
  vec2 g = vec2(vUv.x * 40.0, vUv.y * 18.0 + uT * 1.6); vec2 id = floor(g); vec2 fr = fract(g) - 0.5;
  float mote = step(0.93, h(id)) * smoothstep(0.18, 0.0, length(fr)) * uMotes;
  float a = (face * down * streak * 0.1 + mote * 0.5 * down) * uK;
  gl_FragColor = vec4(uCol * a, a);
}`;

const _red = new THREE.Color(1.1, 0.3, 0.22);

export class LevelView {
  shafts: { m: THREE.Mesh; mat: THREE.ShaderMaterial; lamp: { f?: number }; base: THREE.Color }[] = [];
  group = new THREE.Group();
  doors: DoorView[] = [];
  props: PropView[] = [];
  liftRing!: THREE.Mesh;
  liftGlow!: THREE.Mesh;
  lampSprites: THREE.Mesh[] = [];
  glowParts: THREE.Mesh[] = [];
  decor!: Decor;
  private mats: THREE.Material[] = [];

  constructor(public lv: Level) {
    const z = lv.zone.key, W = lv.W, H = lv.H;
    // 0.4.0: the painted rust plates pulled towards the reference's cold grey-teal concrete (Philip: no pink shading)
    const cold = <T extends THREE.Material>(m: T, keep = 0.38): T => {
      keep = Math.max(keep, 0.8); // all three sets are repainted cold now // the docks set is repainted cold already (0.5.0)
      m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        { float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); diffuseColor.rgb = mix(vec3(l) * vec3(0.86, 1.0, 1.04), diffuseColor.rgb, ${keep.toFixed(2)}); }`); };
      m.customProgramCacheKey = () => 'cold' + keep; return fadeable(m);
    };
    const floorMat = (n: number) => cold(this.m(new THREE.MeshPhongMaterial({ map: swatch(z, n), vertexColors: true, shininess: z === 'docks' ? 110 : 70, specular: new THREE.Color(z === 'docks' ? 0x4a5a66 : n === 3 ? 0x3a4a50 : 0x26292e) })));
    const wallMat = (n: number) => cold(this.m(new THREE.MeshLambertMaterial({ map: swatch(z, n), vertexColors: true })), 0.45);
    const floors = [new Builder(), new Builder(), new Builder()];
    const wallsA = new Builder(), wallsB = new Builder(), caps = new Builder(), blocks = new Builder(), blockTops = new Builder();
    const wallH = lv.zone.wallH, lowH = 0.55, FS = CELL * 2; // floor swatch spans 2x2 cells
    const solidish = (c: number) => c === C.WALL || c === C.VOID || c === C.PILLAR;
    const R = lv.rand;
    // ---- baked bounce light: every lamp tints the floor and walls round it (worked out once, at load)
    const allLamps = [...lv.rooms.flatMap(r => r.lamps), ...lv.corridorLamps];
    const lampCols = allLamps.map(l => lv.zone.lamps[l.col]);
    const bounce = (x: number, zz: number, y = 0): number[] => {
      let r = 0, g = 0, b = 0;
      allLamps.forEach((l, i) => { const d = Math.hypot(l.x - x, l.z - zz, (l.y - y) * 0.6); if (d < 9) { const k = (1 - d / 9) ** 2 * 0.4; r += lampCols[i][0] * k; g += lampCols[i][1] * k; b += lampCols[i][2] * k; } });
      return [r, g, b];
    };
    const lit = (c: number[], x: number, zz: number, y = 0) => { const b = bounce(x, zz, y); return [c[0] * (0.82 + b[0]), c[1] * (0.82 + b[1]), c[2] * (0.82 + b[2])]; };
    // ---- floors, darker next to walls and cover (painted ambient occlusion)
    for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
      const c = lv.at(cx, cz);
      if (c === C.WALL || c === C.VOID || c === C.PILLAR) continue;
      const x0 = cx * CELL, x1 = x0 + CELL, z0 = cz * CELL, z1 = z0 + CELL;
      const occ = (dx: number, dz: number) => { let n = 0; for (const [ax, az] of [[0, 0], [dx, 0], [0, dz], [dx, dz]]) { const k = lv.at(cx + ax + (ax ? 0 : 0), cz + az); if (solidish(k)) n++; } return n; };
      // corner shade: count walls round each corner
      const corner = (sx: number, sz: number) => {
        let n = 0;
        for (const [ax, az] of [[sx - 1, sz - 1], [sx, sz - 1], [sx - 1, sz], [sx, sz]]) { const k = lv.at(cx + ax, cz + az); if (solidish(k)) n += 1; else if (k === C.BLOCK || k === C.PROP) n += 0.5; }
        const v = 1 - Math.min(0.62, n * 0.24);
        return [v, v, v];
      };
      void occ;
      const tint = 0.9 + R() * 0.14;
      const cs = [[corner(0, 1), x0, z1], [corner(1, 1), x1, z1], [corner(1, 0), x1, z0], [corner(0, 0), x0, z0]].map(([v, x, zz]) => lit((v as number[]).map(q => q * tint), x as number, zz as number));
      const t = lv.floorTex[cz * W + cx] - 1;
      floors[t].quad([[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], [0, 1, 0], [[x0 / FS, z1 / FS], [x1 / FS, z1 / FS], [x1 / FS, z0 / FS], [x0 / FS, z0 / FS]], cs);
    }
    // ---- 0.5.1 contact shadows (Philip picked idea 3): a dark falloff on the floor along every wall, pillar and
    // cover block, so they sit in the floor instead of on it (the corners, where two strips meet, go darkest)
    {
      const pos: number[] = [], uv: number[] = [], AO = 0.85, Y = 0.022;
      const dark = (k: number) => solidish(k) || k === C.BLOCK;
      const strip = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
        // edge a-b on the floor, falling off along (nx, nz) into the cell
        const cx2 = ax + nx * AO, cz2 = az + nz * AO, dx2 = bx + nx * AO, dz2 = bz + nz * AO;
        pos.push(ax, Y, az, bx, Y, bz, dx2, Y, dz2, ax, Y, az, dx2, Y, dz2, cx2, Y, cz2);
        uv.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
      };
      for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
        const c = lv.at(cx, cz);
        if (dark(c) || c === C.VOID) continue;
        const x0 = cx * CELL, x1 = x0 + CELL, z0 = cz * CELL, z1 = z0 + CELL;
        if (dark(lv.at(cx, cz - 1))) strip(x0, z0, x1, z0, 0, 1);
        if (dark(lv.at(cx, cz + 1))) strip(x1, z1, x0, z1, 0, -1);
        if (dark(lv.at(cx - 1, cz))) strip(x0, z1, x0, z0, 1, 0);
        if (dark(lv.at(cx + 1, cz))) strip(x1, z0, x1, z1, -1, 0);
      }
      if (pos.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        const m = new THREE.Mesh(g, this.m(new THREE.MeshBasicMaterial({ map: aoEdge(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide })));
        m.renderOrder = 0; this.group.add(m);
      }
    }
    // ---- walls: faces towards the floor; walls on the camera side of a room are kept low so they don't hide it
    const WS = 3.2;
    const tallFaces: { cx: number; cz: number; x: number; z: number }[] = [];
    for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
      const c = lv.at(cx, cz);
      if (c !== C.WALL && c !== C.PILLAR) continue;
      const open = (k: number) => k === C.FLOOR || k === C.DOOR || k === C.BLOCK || k === C.PROP;
      const below = lv.at(cx, cz + 1), above = lv.at(cx, cz - 1);
      const camSide = c === C.WALL && open(above) && !open(below);
      const h = camSide ? lowH : wallH;
      const x0 = cx * CELL, x1 = x0 + CELL, z0 = cz * CELL, z1 = z0 + CELL;
      const b = (cx * 7 + cz * 13) % 5 === 0 ? wallsB : wallsA;
      const sh = 0.82 + ((cx * 31 + cz * 17) % 7) * 0.03;
      if (open(below)) b.quad([[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]], [0, 0, 1], [[x0 / WS, 0], [x1 / WS, 0], [x1 / WS, h / WS], [x0 / WS, h / WS]], [lit([0.55 * sh, 0.55 * sh, 0.55 * sh], x0, z1 + 1, 0.5), lit([0.55 * sh, 0.55 * sh, 0.55 * sh], x1, z1 + 1, 0.5), lit([sh, sh, sh], x1, z1 + 1, h), lit([sh, sh, sh], x0, z1 + 1, h)]);
      if (open(below) && !camSide) tallFaces.push({ cx, cz, x: (x0 + x1) / 2, z: z1 });
      if (open(above)) b.quad([[x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0]], [0, 0, -1], [[x1 / WS, 0], [x0 / WS, 0], [x0 / WS, h / WS], [x1 / WS, h / WS]], [[0.4, 0.4, 0.4], [0.4, 0.4, 0.4], [0.7, 0.7, 0.7], [0.7, 0.7, 0.7]]);
      if (open(lv.at(cx + 1, cz))) b.quad([[x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1]], [1, 0, 0], [[z1 / WS, 0], [z0 / WS, 0], [z0 / WS, h / WS], [z1 / WS, h / WS]], [[0.45 * sh, 0.45 * sh, 0.45 * sh], [0.45 * sh, 0.45 * sh, 0.45 * sh], [0.85 * sh, 0.85 * sh, 0.85 * sh], [0.85 * sh, 0.85 * sh, 0.85 * sh]]);
      if (open(lv.at(cx - 1, cz))) b.quad([[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]], [-1, 0, 0], [[z0 / WS, 0], [z1 / WS, 0], [z1 / WS, h / WS], [z0 / WS, h / WS]], [[0.45 * sh, 0.45 * sh, 0.45 * sh], [0.45 * sh, 0.45 * sh, 0.45 * sh], [0.85 * sh, 0.85 * sh, 0.85 * sh], [0.85 * sh, 0.85 * sh, 0.85 * sh]]);
      // a dark top, lit a little along the edge that faces the room
      const k = c === C.PILLAR ? 0.5 : 0.28;
      caps.quad([[x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0]], [0, 1, 0], [[x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]], [k, k, k]);
    }
    // ---- 0.5.0 built walls (Philip: "busier props/walls", more realistic): a kick plate, seams and conduit along every
    // tall wall, steel corner guards and hazard bands round each pillar, air conditioners and switch panels here and there
    if (has('KLW_trim')) {
      const items: { name: string; m: THREE.Matrix4 }[] = [];
      const M = (x: number, zz: number, ry = 0, sy = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, 0, zz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, sy, 1));
      for (const f of tallFaces) {
        items.push({ name: 'KLW_trim', m: M(f.x, f.z) });
        const k = (f.cx * 7 + f.cz * 3) % 3 === 0 ? -1 : (f.cx * 11 + f.cz * 5) % 7;   // not where decor.ts dresses the wall
        if (k === 4) items.push({ name: 'KLW_ac', m: M(f.x, f.z + 0.07) });
        else if (k === 1) items.push({ name: 'KLW_panel', m: M(f.x, f.z + 0.07) });
      }
      for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) if (lv.at(cx, cz) === C.PILLAR) items.push({ name: 'KLW_pillar', m: M((cx + 0.5) * CELL, (cz + 0.5) * CELL, 0, wallH / 3.2) });
      const built = mergeParts(items);
      grimeProps(built, swatch(z, 9, false), 'grime');
      built.traverse(o => { if ((o as THREE.Mesh).isMesh && o.userData.eye) this.glowParts.push(o as THREE.Mesh); });
      this.group.add(built);
    }
    // ---- low cover blocks
    for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
      if (lv.at(cx, cz) !== C.BLOCK) continue;
      const x0 = cx * CELL + 0.06, x1 = x0 + CELL - 0.12, z0 = cz * CELL + 0.06, z1 = z0 + CELL - 0.12, h = 1.15;
      blocks.box(x0, 0, z0, x1, h, z1, 2.2, 0.95);
      blockTops.box(x0, h, z0, x1, h + 0.01, z1, CELL, 1, false);
    }
    const add = (m: THREE.Mesh | null) => { if (m) { m.receiveShadow = false; this.group.add(m); } };
    floors.forEach((f, i) => add(f.mesh(floorMat(i + 1))));
    add(wallsA.mesh(wallMat(4)));
    add(wallsB.mesh(wallMat(5)));
    add(caps.mesh(cold(this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 9), vertexColors: true, color: 0x555555 })), 0.45)));
    add(blocks.mesh(wallMat(5)));
    add(blockTops.mesh(cold(this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 9), vertexColors: true })), 0.45)));
    // ---- props
    for (const p of lv.props) if (!p.dead) { const o = this.propMesh(p); this.group.add(o); this.props.push({ prop: p, obj: o }); }
    // ---- doors
    const doorMat = this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 8) }));
    for (const d of lv.doors) {
      const g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.BoxGeometry(d.w, wallH, 0.5), doorMat);
      m.position.y = wallH / 2; g.add(m);
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(d.w * 0.7, 0.18), new THREE.MeshBasicMaterial({ color: 0xff3050 }));
      strip.position.set(0, wallH - 0.4, 0.26); g.add(strip);
      g.position.set(d.x, 0, d.z);
      this.group.add(g);
      // a steel frame with hazard paint and rams round the opening (it stays up while the door sinks)
      const fr = has('KLD_frame') ? buildPart('KLD_frame', { ink: 0.03 }) : null;
      if (fr) { fr.scale.set(d.w / 2, wallH / 3.2, 1); fr.position.set(d.x, 0, d.z); grimeProps(fr, swatch(z, 9, false), 'grime'); this.group.add(fr); }
      this.doors.push({ obj: g, light: strip });
    }
    // ---- lamp pools (painted light on the floor) and fixtures
    const pool = (x: number, zz: number, col: THREE.Color, size: number, op: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: glow(), color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, zz); this.group.add(m);
      return m;
    };
    const lamps = [...lv.rooms.flatMap(r => r.lamps), ...lv.corridorLamps];
    for (const l of lamps) {
      const col = new THREE.Color(...lv.zone.lamps[l.col]);
      pool(l.x, l.z, col, 7.5, 0.08);
      // 0.8.0 (VFX idea 2): the light shaft under it (thicker in the rain and steam of the docks and transit)
      if (!l.flicker || Math.random() < 0.7) {
        const top = lv.zone.wallH + 1.2, geo = new THREE.CylinderGeometry(0.3, 1.7, top, 20, 1, true);
        geo.translate(0, top / 2, 0);
        const mat = new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
          uniforms: { uCol: { value: col.clone().multiplyScalar(1.1) }, uK: { value: 1 }, uT: { value: 0 }, uMotes: { value: lv.zone.key === 'servers' ? 1 : 0.6 } } });
        this.mats.push(mat);
        const m = new THREE.Mesh(geo, mat); m.position.set(l.x, 0, l.z); m.renderOrder = 6; this.group.add(m);
        this.shafts.push({ m, mat, lamp: l, base: col.clone().multiplyScalar(1.1) });
      }

    }
    // ---- lift pad
    if (!lv.boss) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.85, 48), new THREE.MeshBasicMaterial({ color: 0x40ffd0, transparent: true, opacity: 0.3, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(lv.lift.x, 0.05, lv.lift.z); this.group.add(ring); this.liftRing = ring;
      const pad = has('KLX_liftPad') ? buildPart('KLX_liftPad', { ink: 0.03 }) : null;
      if (pad) { pad.position.set(lv.lift.x, 0, lv.lift.z); grimeProps(pad, swatch(z, 9, false), 'grime'); this.group.add(pad); }
      else {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.12, 32), this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 9) })));
        plate.position.set(lv.lift.x, 0.06, lv.lift.z); this.group.add(plate);
      }
      this.liftGlow = pool(lv.lift.x, lv.lift.z, new THREE.Color(0.25, 1, 0.8), 5, 0.0);
      this.liftGlow.position.y = 0.14;
    }
    this.decor = zoneDecor(this.group, lv, tallFaces, this.glowParts, m => this.m(m));
    // ---- 0.5.2 (idea 7): cables and lamp housings hanging close to the camera, soft and out of focus, sliding past
    // with the parallax as he moves (their shadows on him and the floor come from the gobo in the courier's light)
    {
      const cableMat = this.m(new THREE.MeshBasicMaterial({ map: softLine(), color: 0x05080a, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
      for (const r of lv.rooms) {
        if (r.kind === 'start') continue;
        const x0 = r.x0 * CELL, x1 = (r.x0 + r.w) * CELL, z0 = r.z0 * CELL, z1 = (r.z0 + r.h) * CELL;
        for (let k = 0; k < 2; k++) {
          const y = 8.6 + R() * 1.6, zz = z0 + (0.25 + 0.5 * R()) * (z1 - z0);
          const len = x1 - x0 + 4, slope = (R() - 0.5) * 0.5;
          const c = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.34 + R() * 0.2), cableMat);
          c.rotation.set(-Math.PI / 2, 0, slope); c.position.set((x0 + x1) / 2, y, zz); c.renderOrder = 50; this.group.add(c);
        }
      }
    }
  }

  private m<T extends THREE.Material>(m: T): T { this.mats.push(m); return m; }

  private propMesh(p: Prop): THREE.Object3D {
    const z = this.lv.zone.key;
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    // 0.5.1 contact shadow: a soft dark footprint a little wider than the prop
    {
      const round = p.kind === 'drum';
      const ao = new THREE.Mesh(new THREE.PlaneGeometry(p.w + 0.8, p.d + 0.8), this.m(new THREE.MeshBasicMaterial({ map: round ? blobTex() : aoRect(), color: 0x000000, transparent: true, opacity: round ? 0.9 : 0.72, depthWrite: false })));
      ao.rotation.x = -Math.PI / 2; ao.position.y = 0.024;
      if (p.kind !== 'long' && !round) ao.rotation.z = p.rot;
      g.add(ao);
    }
    // the Blender props (0.2.0), picked to suit the zone
    const R = this.lv.rand;
    const pick = (): string => {
      if (p.kind === 'drum') { const red = R() < 0.7; (p as any).explosive = red; return red ? 'KLX_drumRed' : 'KLX_drumBlue'; }
      if (p.kind === 'console') return R() < 0.55 && has('KLX_consoleB') ? 'KLX_consoleB' : 'KLX_console';
      if (p.kind === 'long') return z === 'docks' ? (R() < 0.5 ? 'KLX_containerA' : 'KLX_containerB') : z === 'transit' ? 'KLX_benchRow' : 'KLX_rackRow';
      if (p.kind === 'box') { const r = R(); return r < 0.3 && has('KLX_condenser') ? 'KLX_condenser' : z === 'docks' && r < 0.65 ? 'KLX_cage' : 'KLX_box'; }
      if (z === 'servers') return 'KLX_rack';
      if (z === 'transit' && p.h > 1.4) return 'KLX_kiosk';
      return p.h > 1.4 ? 'KLX_crateTall' : 'KLX_crate';
    };
    const name = pick();
    const part = has(name) ? buildPart(name, { ink: 0.045 }) : null;
    if (part) part.traverse(o => { if (o.userData.ink) (o as THREE.Mesh).material = fadeInk(); });
    if (part) {
      // 0.5.0 (Philip: "the assets seem cartoony ... more realistic and authentic"): the painted zone textures go
      // onto the Blender props: crates and containers get their painted faces box-mapped, the rest a grime layer.
      const faces: Record<string, number> = { KLX_crate: 7, KLX_crateTall: 7, KLX_box: 7, KLX_containerA: 6, KLX_containerB: 6 };
      grimeProps(part, swatch(z, faces[name] ?? 9, false), faces[name] ? 'box' : 'grime');
      if (p.kind === 'long' && p.d > p.w) part.rotation.y = Math.PI / 2;
      else if (p.kind !== 'long' && p.kind !== 'drum') part.rotation.y = p.rot;
      part.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.ink) { m.castShadow = true; this.glowParts.push(m); } });
      g.add(part);
      return g;
    }
    if (p.kind === 'long') {
      const sideMat = this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 6, false) }));
      const endMat = this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 6, false), color: 0x9a9a9a }));
      const topMat = this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 6, false), color: 0xbbbbbb }));
      const w = p.w - 0.2, d = p.d - 0.2;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, p.h, d), w > d ? [endMat, endMat, topMat, topMat, sideMat, sideMat] : [sideMat, sideMat, topMat, topMat, endMat, endMat]);
      box.position.y = p.h / 2; g.add(box);
    } else if (p.kind === 'drum') {
      const red = this.lv.rand() < 0.7;
      const m = this.m(new THREE.MeshLambertMaterial({ color: red ? 0xa8302a : 0x3a5a8a }));
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, p.h, 14), m); cyl.position.y = p.h / 2; g.add(cyl);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 4, 14), this.m(new THREE.MeshLambertMaterial({ color: 0x2a2a2a })));
      rim.rotation.x = Math.PI / 2; rim.position.y = p.h; g.add(rim);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.57, 0.57, 0.16, 14, 1, true), this.m(new THREE.MeshLambertMaterial({ color: 0xd8b030 })));
      band.position.y = p.h * 0.55; g.add(band);
      (p as any).explosive = red;
    } else if (p.kind === 'console') {
      const top = this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 7, false) }));
      const side = this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 5, false), color: 0x888888 }));
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.7, p.h, 1.3), [side, side, top, side, side, side]); b.position.y = p.h / 2; g.add(b);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.35), new THREE.MeshBasicMaterial({ color: new THREE.Color(...this.lv.zone.lamps[2]).multiplyScalar(0.9) }));
      scr.position.set(0, p.h * 0.62, 0.66); g.add(scr);
    } else {
      const top = this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 7, false) }));
      const side = this.m(new THREE.MeshLambertMaterial({ map: swatch(z, 7, false), color: 0x9a9a9a }));
      const s = p.kind === 'box' ? 1.1 : 1.7;
      const b = new THREE.Mesh(new THREE.BoxGeometry(s, p.h, s), [side, side, top, side, side, side]);
      b.position.y = p.h / 2; b.rotation.y = p.rot; g.add(b);
    }
    return g;
  }

  update(dt: number, t: number, alarm = 0) {
    this.decor.update(dt, t, alarm);
    // the shafts follow their lamp's sputter; in a lockdown they stutter and blush red
    const wet = this.lv.zone.key === 'docks' ? 1.1 : this.lv.zone.key === 'transit' ? 1 : 0.85;
    for (const s of this.shafts) {
      const st = alarm > 0.3 && Math.sin(t * 31 + s.m.position.x) > 0.75 ? 0.35 : 1;
      s.mat.uniforms.uK.value = (s.lamp.f ?? 1) * st * wet; s.mat.uniforms.uT.value = t;
      (s.mat.uniforms.uCol.value as THREE.Color).copy(s.base).lerp(_red, alarm * 0.3);
    }
    this.lv.doors.forEach((d, i) => {
      d.t += ((d.open ? 1 : 0) - d.t) * Math.min(1, dt * 7);
      const v = this.doors[i];
      v.obj.position.y = -this.lv.zone.wallH * d.t * 0.98;
      (v.light.material as THREE.MeshBasicMaterial).color.setHex(d.open ? 0x40ff90 : 0xff3050);
    });
    if (this.liftRing) {
      const on = this.lv.lift.active;
      (this.liftRing.material as THREE.MeshBasicMaterial).opacity = on ? 0.55 + Math.sin(t * 5) * 0.3 : 0.18;
      this.liftRing.scale.setScalar(on ? 1 + (t * 0.6 % 1) * 0.15 : 1);
      (this.liftGlow.material as THREE.MeshBasicMaterial).opacity = on ? 0.5 + Math.sin(t * 5) * 0.2 : 0;
    }
  }

  removeProp(p: Prop) {
    const i = this.props.findIndex(v => v.prop === p);
    if (i >= 0) { this.group.remove(this.props[i].obj); this.props.splice(i, 1); }
  }

  dispose() {
    // the Blender parts' geometry is shared between levels: only free what this level made itself
    this.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g && !g.userData.shared) g.dispose(); });
    for (const m of this.mats) m.dispose();
  }
}

/** Painted texture on a Blender prop (0.5.0). 'box': each face shows the whole painted swatch, stretched to the prop's
 *  size (crates, containers). 'grime': the swatch's dirt and wear multiplied over the flat colours, every 1.2 m. */
const grimeCache = new Map<string, THREE.Material>();
function grimeProps(part: THREE.Object3D, tex: THREE.Texture, mode: 'box' | 'grime') {
  const bb = new THREE.Box3();
  part.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.ink) { m.geometry.computeBoundingBox(); bb.union(m.geometry.boundingBox!); } });
  const size = bb.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.01, 0.01, 0.01));
  part.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.ink || m.userData.eye) return;
    const base = m.material as THREE.MeshToonMaterial;
    const key = `${base.uuid}|${tex.uuid}|${mode}|${bb.min.toArray().map(v => v.toFixed(2))}|${size.toArray().map(v => v.toFixed(2))}`;
    let mat = grimeCache.get(key) as THREE.MeshToonMaterial | undefined;
    if (!mat) {
      mat = base.clone();
      // muted, like the reference: pull the flat colour towards grey and a touch darker
      const c = mat.color, l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.lerp(new THREE.Color(l, l, l), 0.45).multiplyScalar(0.88);
      const bmin = bb.min.clone(), bsz = size.clone();
      mat.onBeforeCompile = sh => {
        sh.uniforms.uTex = { value: tex }; sh.uniforms.uMin = { value: bmin }; sh.uniforms.uSize = { value: bsz };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTex; uniform vec3 uMin, uSize; varying vec3 vOP; varying vec3 vON;')
          .replace('#include <map_fragment>', `#include <map_fragment>
          {
            vec3 q = ${mode === 'box' ? '(vOP - uMin) / uSize' : 'vOP / 1.2'};
            vec3 an = abs(normalize(vON)); an = pow(an, vec3(4.0)); an /= (an.x + an.y + an.z);
            vec3 tx = texture2D(uTex, vec2(q.z, 1.0 - q.y)).rgb, ty = texture2D(uTex, q.xz).rgb, tz = texture2D(uTex, vec2(q.x, 1.0 - q.y)).rgb;
            vec3 t = tx * an.x + ty * an.y + tz * an.z;
            ${mode === 'box'
              ? 'diffuseColor.rgb = mix(diffuseColor.rgb, t * 1.25 * (0.6 + 0.4 * diffuseColor.rgb / max(0.001, dot(diffuseColor.rgb, vec3(0.333)))), 0.82);'
              : 'float g = dot(t, vec3(0.333)); diffuseColor.rgb *= 0.5 + 1.05 * g;'}
          }`);
      };
      mat.customProgramCacheKey = () => 'grime-' + mode;
      fadeable(mat);
      grimeCache.set(key, mat);
    }
    m.material = mat;
  });
}

let softLineTex: THREE.Texture | null = null;
/** A soft dark line across the texture's height (an out-of-focus cable). */
function softLine(): THREE.Texture {
  if (softLineTex) return softLineTex;
  const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
  softLineTex = new THREE.CanvasTexture(c);
  return softLineTex;
}
