// A floor of the tower: a grid of 2 m cells carved into a chain of rooms that always leads north (up the
// screen), never back. Rooms lock while a fight is on; the last one holds the lift to the next floor.
import { type Zone } from './zones';

export const CELL = 2;
export const enum C { VOID = 0, FLOOR = 1, WALL = 2, BLOCK = 3, PROP = 4, DOOR = 5, PILLAR = 6 }

export interface Lamp { x: number; z: number; col: number; y: number; flicker?: number; f?: number }
export interface Prop { kind: 'crate' | 'box' | 'drum' | 'long' | 'console'; x: number; z: number; w: number; d: number; h: number; cells: number[]; hp: number; dead: boolean; rot: number; id: number }
export interface Door { cells: number[]; open: boolean; t: number; x: number; z: number; w: number }
export interface Room {
  i: number; x0: number; z0: number; w: number; h: number;
  kind: 'start' | 'fight' | 'lift' | 'boss';
  entered: boolean; cleared: boolean;
  doorIn: number; doorOut: number; // door indices (-1 = none)
  lamps: Lamp[];
  style: 'scatter' | 'pillars' | 'containers' | 'open';
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Level {
  W = 0; H = 0;
  cell!: Uint8Array;
  floorTex!: Uint8Array; // 1, 2 or 3 (painted floor swatch)
  propAt!: Int16Array;
  rooms: Room[] = [];
  doors: Door[] = [];
  props: Prop[] = [];
  corridorLamps: Lamp[] = [];
  lift = { x: 0, z: 0, active: false };
  /** 0.11.0: the lift station's solid parts (gantry, kiosk, power cabinet), as boxes on the floor plan. */
  blockers: { x0: number; z0: number; x1: number; z1: number }[] = [];
  start = { x: 0, z: 0 };
  rand: () => number;

  constructor(public zone: Zone, public seed: number, public boss: boolean, public floorNo: number) {
    this.rand = rng(seed);
    this.generate();
  }

  idx(cx: number, cz: number) { return cz * this.W + cx; }
  at(cx: number, cz: number): number { return cx < 0 || cz < 0 || cx >= this.W || cz >= this.H ? C.VOID : this.cell[cz * this.W + cx]; }
  /** Blocks walking (walls, cover, props, closed doors). */
  solidCell(cx: number, cz: number): boolean { const c = this.at(cx, cz); return c !== C.FLOOR && c !== C.DOOR ? true : c === C.DOOR ? !this.doorOpenAt(cx, cz) : false; }
  solid(x: number, z: number): boolean { return this.solidCell(Math.floor(x / CELL), Math.floor(z / CELL)); }
  doorOpenAt(cx: number, cz: number): boolean { const i = this.idx(cx, cz); for (const d of this.doors) if (d.cells.includes(i)) return d.open; return true; }
  /** Stops bullets: everything solid; low cover stops them too. */
  blocksShot(x: number, z: number): boolean { return this.solid(x, z); }
  roomAt(x: number, z: number, margin = 0): Room | null {
    const cx = x / CELL, cz = z / CELL;
    for (const r of this.rooms) if (cx >= r.x0 + margin && cx < r.x0 + r.w - margin && cz >= r.z0 + margin && cz < r.z0 + r.h - margin) return r;
    return null;
  }

  private generate() {
    const R = this.rand;
    const ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
    interface Box { x0: number; z0: number; w: number; h: number; kind: Room['kind'] }
    const boxes: Box[] = [];
    const cors: { x0: number; z0: number; w: number; h: number }[] = [];
    const n = this.boss ? 2 : 4 + Math.min(2, Math.floor(this.floorNo / 2));
    let cx = 0, bottom = 0;
    for (let i = 0; i < n; i++) {
      const kind: Room['kind'] = i === 0 ? 'start' : this.boss ? 'boss' : i === n - 1 ? 'lift' : 'fight';
      const w = kind === 'start' ? 7 : kind === 'boss' ? 17 : ri(9, 14);
      const h = kind === 'start' ? 6 : kind === 'boss' ? 15 : ri(7, 11);
      const x0 = cx - Math.floor(w / 2), z0 = bottom - h;
      boxes.push({ x0, z0, w, h, kind });
      if (i < n - 1) {
        const L = ri(2, 4);
        const nw = i + 1 === n - 1 && this.boss ? 17 : 12;
        // the corridor (3 wide) must sit inside this room and the next one
        const shift = ri(-3, 3);
        let kx = cx + shift - 1;
        kx = Math.max(x0 + 1, Math.min(x0 + w - 4, kx));
        cors.push({ x0: kx, z0: z0 - L, w: 3, h: L });
        cx = kx + 1 + ri(-2, 2);
        // keep the next room over the corridor
        const half = Math.floor(nw / 2);
        cx = Math.max(kx + 2 - half + 1, Math.min(kx + half - 1, cx));
        bottom = z0 - L;
      }
    }
    // bounds
    let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
    for (const b of [...boxes, ...cors]) { minX = Math.min(minX, b.x0); minZ = Math.min(minZ, b.z0); maxX = Math.max(maxX, b.x0 + b.w); maxZ = Math.max(maxZ, b.z0 + b.h); }
    const pad = 3;
    const ox = -minX + pad, oz = -minZ + pad;
    this.W = maxX - minX + pad * 2; this.H = maxZ - minZ + pad * 2;
    this.cell = new Uint8Array(this.W * this.H);
    this.floorTex = new Uint8Array(this.W * this.H).fill(1);
    this.propAt = new Int16Array(this.W * this.H).fill(-1);
    const carve = (b: { x0: number; z0: number; w: number; h: number }, tex: number) => {
      for (let z = b.z0; z < b.z0 + b.h; z++) for (let x = b.x0; x < b.x0 + b.w; x++) { const i = this.idx(x, z); this.cell[i] = C.FLOOR; this.floorTex[i] = tex; }
    };
    boxes.forEach((b, i) => {
      const style: Room['style'] = b.kind === 'start' ? 'open' : b.kind === 'boss' ? 'pillars' : (['scatter', 'pillars', 'containers', 'scatter'] as const)[ri(0, 3)];
      const room: Room = { i, x0: b.x0 + ox, z0: b.z0 + oz, w: b.w, h: b.h, kind: b.kind, entered: b.kind === 'start', cleared: b.kind === 'start', doorIn: i > 0 ? i - 1 : -1, doorOut: i < boxes.length - 1 ? i : -1, lamps: [], style };
      this.rooms.push(room);
      carve({ x0: room.x0, z0: room.z0, w: room.w, h: room.h }, R() < 0.35 ? 2 : 1);
    });
    cors.forEach((c, i) => {
      const b = { x0: c.x0 + ox, z0: c.z0 + oz, w: c.w, h: c.h };
      carve(b, 2);
      // the door is the corridor's top row, against the next room
      const cells: number[] = [];
      for (let x = b.x0; x < b.x0 + b.w; x++) { const k = this.idx(x, b.z0); this.cell[k] = C.DOOR; cells.push(k); }
      this.doors.push({ cells, open: i === 0, t: i === 0 ? 1 : 0, x: (b.x0 + b.w / 2) * CELL, z: (b.z0 + 0.5) * CELL, w: b.w * CELL });
      this.corridorLamps.push({ x: (b.x0 + b.w / 2) * CELL, z: (b.z0 + b.h / 2) * CELL, col: 0, y: 2.6 });
    });
    // patches of the zone's special floor
    for (const r of this.rooms) {
      if (r.kind === 'start') continue;
      const k = ri(0, 2);
      for (let p = 0; p < k; p++) {
        const pw = ri(2, 4), ph = ri(2, 3);
        const px = ri(r.x0 + 1, r.x0 + r.w - pw - 1), pz = ri(r.z0 + 1, r.z0 + r.h - ph - 1);
        for (let z = pz; z < pz + ph; z++) for (let x = px; x < px + pw; x++) this.floorTex[this.idx(x, z)] = 3;
      }
    }
    // walls round everything carved
    for (let z = 0; z < this.H; z++) for (let x = 0; x < this.W; x++) {
      if (this.cell[this.idx(x, z)] !== C.VOID) continue;
      let near = false;
      for (let dz = -1; dz <= 1 && !near; dz++) for (let dx = -1; dx <= 1; dx++) { const c = this.at(x + dx, z + dz); if (c === C.FLOOR || c === C.DOOR) { near = true; break; } }
      if (near) this.cell[this.idx(x, z)] = C.WALL;
    }
    // cover, props and lamps
    for (const r of this.rooms) { this.furnish(r); this.light(r); }
    const s = this.rooms[0];
    this.start = { x: (s.x0 + s.w / 2) * CELL, z: (s.z0 + s.h - 2) * CELL };
    const last = this.rooms[this.rooms.length - 1];
    this.lift = { x: (last.x0 + last.w / 2) * CELL, z: (last.z0 + 1.5) * CELL, active: false };
    // the lift pad and its station must stay clear: 4 m either side, from the wall to 3 m in front
    if (!this.boss) {
      const L = this.lift;
      for (let z = last.z0; z < last.z0 + 3; z++) for (let x = Math.floor((L.x - 4) / CELL); x <= Math.floor((L.x + 3.99) / CELL); x++) this.clear(x, z);
      // and the lit approach in front of the pad
      for (let z = last.z0 + 3; z < Math.min(last.z0 + 5, last.z0 + last.h - 1); z++) for (let x = Math.floor((L.x - 1.2) / CELL); x <= Math.floor((L.x + 1.19) / CELL); x++) this.clear(x, z);
      const B = (x0: number, z0: number, x1: number, z1: number) => this.blockers.push({ x0: L.x + x0, z0: L.z + z0, x1: L.x + x1, z1: L.z + z1 });
      B(-2.8, -3.1, 2.8, -2.25); B(-0.85, -2.3, -0.4, -1.5); B(0.4, -2.3, 0.85, -1.5); B(2.45, -1.0, 3.05, -0.4); B(-3.4, -1.5, -2.4, -0.7);
    }
  }

  /** Is a circle touching one of the lift station's solid parts? */
  blocked(x: number, z: number, r: number): boolean {
    for (const b of this.blockers) if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return true;
    return false;
  }

  private clear(x: number, z: number) {
    const i = this.idx(x, z), c = this.cell[i];
    if (c === C.BLOCK || c === C.PILLAR) this.cell[i] = C.FLOOR;
    if (c === C.PROP) { const p = this.props[this.propAt[i]]; if (p) { p.dead = true; for (const k of p.cells) { this.cell[k] = C.FLOOR; this.propAt[k] = -1; } } }
  }

  private place(r: Room, x: number, z: number, w: number, d: number, what: C, prop?: Omit<Prop, 'cells' | 'x' | 'z' | 'w' | 'd' | 'dead' | 'id'>): boolean {
    // keep a lane along the doors and a ring next to the walls free
    if (x < r.x0 + 1 || z < r.z0 + 1 || x + w > r.x0 + r.w - 1 || z + d > r.z0 + r.h - 1) return false;
    for (let zz = z - 1; zz <= z + d; zz++) for (let xx = x - 1; xx <= x + w; xx++) { const c = this.at(xx, zz); if (c !== C.FLOOR && !(c === C.WALL)) return false; }
    const doorCols = (dIdx: number) => dIdx >= 0 ? this.doors[dIdx].cells.map(k => k % this.W) : [];
    const lane = [...doorCols(r.doorIn), ...doorCols(r.doorOut)];
    if (lane.some(cx => cx >= x - 1 && cx < x + w + 1) && (z <= r.z0 + 2 || z + d >= r.z0 + r.h - 2)) return false;
    const cells: number[] = [];
    for (let zz = z; zz < z + d; zz++) for (let xx = x; xx < x + w; xx++) { const k = this.idx(xx, zz); cells.push(k); }
    for (const k of cells) this.cell[k] = what;
    if (!this.connected(r)) { for (const k of cells) this.cell[k] = C.FLOOR; return false; }
    if (prop) {
      const id = this.props.length;
      this.props.push({ ...prop, x: (x + w / 2) * CELL, z: (z + d / 2) * CELL, w: w * CELL, d: d * CELL, cells, dead: false, id });
      for (const k of cells) this.propAt[k] = id;
    }
    return true;
  }

  /** Can the room still be crossed from its way in to its way out? */
  private connected(r: Room): boolean {
    const startCells = r.doorIn >= 0 ? this.doors[r.doorIn].cells : [this.idx(Math.floor(r.x0 + r.w / 2), r.z0 + r.h - 1)];
    const goal = r.doorOut >= 0;
    const seen = new Uint8Array(this.W * this.H), q: number[] = [...startCells];
    for (const s of q) seen[s] = 1;
    let reached = 0, floorCount = 0;
    for (let z = r.z0; z < r.z0 + r.h; z++) for (let x = r.x0; x < r.x0 + r.w; x++) if (this.cell[this.idx(x, z)] === C.FLOOR) floorCount++;
    while (q.length) {
      const k = q.pop()!; const x = k % this.W, z = (k / this.W) | 0;
      if (z === r.z0 - 1) reached = 1;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz, nk = this.idx(nx, nz);
        if (seen[nk]) continue;
        const c = this.at(nx, nz);
        if (c === C.FLOOR || c === C.DOOR) { const inRoom = nx >= r.x0 && nx < r.x0 + r.w && nz >= r.z0 - 1 && nz < r.z0 + r.h + 1; if (inRoom || c === C.DOOR) { seen[nk] = 1; q.push(nk); } }
      }
    }
    let got = 0;
    for (let z = r.z0; z < r.z0 + r.h; z++) for (let x = r.x0; x < r.x0 + r.w; x++) if (this.cell[this.idx(x, z)] === C.FLOOR && seen[this.idx(x, z)]) got++;
    return (goal ? reached === 1 : true) && got >= floorCount;
  }

  private furnish(r: Room) {
    const R = this.rand, ri = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
    if (r.kind === 'start') { this.place(r, r.x0 + 1, r.z0 + 1, 1, 1, C.PROP, { kind: 'crate', h: 1.0, hp: 30, rot: 0 }); this.place(r, r.x0 + r.w - 2, r.z0 + 2, 1, 1, C.PROP, { kind: 'drum', h: 1.1, hp: 12, rot: 0 }); return; }
    const tries = r.w * r.h / 6;
    if (r.style === 'pillars' || r.kind === 'boss') {
      for (let z = r.z0 + 3; z < r.z0 + r.h - 3; z += 4) for (let x = r.x0 + 3; x < r.x0 + r.w - 3; x += 5) this.place(r, x, z, 1, 1, C.PILLAR);
    }
    if (r.style === 'containers') {
      for (let k = 0; k < 3; k++) { const along = R() < 0.6; this.place(r, ri(r.x0 + 2, r.x0 + r.w - 5), ri(r.z0 + 2, r.z0 + r.h - 4), along ? 3 : 1, along ? 1 : 3, C.PROP, { kind: 'long', h: 2.5, hp: 9999, rot: along ? 0 : 1 }); }
    }
    for (let k = 0; k < tries; k++) {
      const roll = R();
      const x = ri(r.x0 + 2, r.x0 + r.w - 3), z = ri(r.z0 + 2, r.z0 + r.h - 3);
      if (roll < 0.35) { const along = R() < 0.5; this.place(r, x, z, along ? 2 : 1, along ? 1 : 2, C.BLOCK); }
      else if (roll < 0.62) this.place(r, x, z, 1, 1, C.PROP, { kind: 'crate', h: R() < 0.5 ? 1.0 : 1.8, hp: 40, rot: R() * 0.3 });
      else if (roll < 0.78) this.place(r, x, z, 1, 1, C.PROP, { kind: 'drum', h: 1.1, hp: 14, rot: 0 });
      else if (roll < 0.9) this.place(r, x, z, 1, 1, C.PROP, { kind: 'console', h: 1.2, hp: 60, rot: 0 });
      else this.place(r, x, z, 1, 1, C.PROP, { kind: 'box', h: 0.8, hp: 20, rot: R() });
    }
  }

  private light(r: Room) {
    const R = this.rand;
    const zl = this.zone.lamps.length;
    const pick = () => (R() < 0.55 ? 0 : 1 + Math.floor(R() * (zl - 1)));
    const lx = r.x0 * CELL, rx = (r.x0 + r.w) * CELL, tz = r.z0 * CELL, bz = (r.z0 + r.h) * CELL;
    const n = r.w * r.h > 100 ? 4 : r.w * r.h > 60 ? 3 : 2;
    const pts: [number, number][] = n === 2 ? [[0.3, 0.35], [0.7, 0.65]] : n === 3 ? [[0.25, 0.3], [0.75, 0.3], [0.5, 0.72]] : [[0.25, 0.28], [0.75, 0.28], [0.25, 0.72], [0.75, 0.72]];
    for (const [u, v] of pts) r.lamps.push({ x: lx + (rx - lx) * u, z: tz + (bz - tz) * v, col: pick(), y: 3.2 });
  }

  /** Floor cells of a room far enough from a point, for spawning. */
  spawnCells(r: Room, awayX: number, awayZ: number, minD: number): [number, number][] {
    const out: [number, number][] = [];
    for (let z = r.z0 + 1; z < r.z0 + r.h - 1; z++) for (let x = r.x0 + 1; x < r.x0 + r.w - 1; x++) {
      if (this.at(x, z) !== C.FLOOR) continue;
      const wx = (x + 0.5) * CELL, wz = (z + 0.5) * CELL;
      if (Math.hypot(wx - awayX, wz - awayZ) >= minD && !this.blocked(wx, wz, 1.0)) out.push([wx, wz]);
    }
    return out;
  }

  /** Grid line of sight. */
  sees(ax: number, az: number, bx: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.5);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.blocksShot(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
    return true;
  }

  /** Breadth-first distance field to a point, for foes finding their way round cover. */
  flow(tx: number, tz: number): Int16Array {
    const f = new Int16Array(this.W * this.H).fill(-1);
    const sx = Math.floor(tx / CELL), sz = Math.floor(tz / CELL);
    if (sx < 0 || sz < 0 || sx >= this.W || sz >= this.H) return f;
    const q = new Int32Array(this.W * this.H); let h = 0, t = 0;
    const s = this.idx(sx, sz); f[s] = 0; q[t++] = s;
    while (h < t) {
      const k = q[h++], x = k % this.W, z = (k / this.W) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = x + dx, nz = z + dz;
        if (this.solidCell(nx, nz)) continue;
        if (dx && dz && (this.solidCell(x + dx, z) || this.solidCell(x, z + dz))) continue;
        const nk = this.idx(nx, nz);
        if (f[nk] >= 0) continue;
        f[nk] = f[k] + 1; q[t++] = nk;
      }
    }
    return f;
  }
}
