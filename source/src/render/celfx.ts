// Cel explosions (0.3.2): Philip asked for explosions like the reference video. There, a blast is drawn like an anime
// cel, not a glow: clumps of flat two-tone flame with a black ink line, white and dark metal shards that tumble out and
// stay on the floor, and an orange star of cracks burnt into the deck that cools to a dark scorch. All of it is solid
// shapes with ink, nothing additive, so it reads like the hand-drawn cast.
import * as THREE from 'three';

const INK = 0x0a0a0e;

/** Two flat tones by facing (core towards the camera, rim at the edge); the colour comes from the instance. */
function toonMat(core: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uCore: { value: new THREE.Color(core) } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vC; varying vec3 vV;
      void main() {
        vC = instanceColor;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCore; varying vec3 vN; varying vec3 vC; varying vec3 vV;
      void main() {
        float f = dot(normalize(vN), normalize(vV));
        vec3 c = f > 0.6 ? min(vC * 1.5 + uCore * 0.06, vec3(1.0)) : vC;   // the two tones: a hot core, the body
        if (f < 0.2) c *= 0.62;                                              // a thin dark band before the ink
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
/** The ink line: the same shape pushed out a little, back faces only, flat black. */
function inkMat(push: number) {
  const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${push.toFixed(3)};`); };
  return m;
}

/** A shard: a flat, bent triangle with a little thickness. */
function shardGeo() {
  const g = new THREE.BufferGeometry();
  const t = 0.05;
  const v = [[-0.5, 0, -0.3], [0.55, 0, -0.1], [0.05, 0, 0.6]];
  const P: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => P.push(...a, ...b, ...c);
  const top = v.map(p => [p[0], t, p[2]]), bot = v.map(p => [p[0], -t, p[2] * 0.9]);
  tri(top[0], top[2], top[1]); tri(bot[0], bot[1], bot[2]);
  for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; tri(top[i], top[j], bot[j]); tri(top[i], bot[j], bot[i]); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

/** A burnt patch of lava cracks: a cell network (like a broken tile) glowing orange with an ink edge, drawn once. */
function crackTex() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d')!;
  const img = x.createImageData(N, N), d = img.data;
  const seeds: [number, number][] = [];
  for (let i = 0; i < 22; i++) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 118; seeds.push([128 + Math.cos(a) * r, 128 + Math.sin(a) * r]); }
  for (let y = 0; y < N; y++) for (let X = 0; X < N; X++) {
    let d1 = 1e9, d2 = 1e9;
    for (const [sx, sy] of seeds) { const q = (X - sx) ** 2 + (y - sy) ** 2; if (q < d1) { d2 = d1; d1 = q; } else if (q < d2) d2 = q; }
    const edge = Math.sqrt(d2) - Math.sqrt(d1);
    const rr = Math.hypot(X - 128, y - 128) / 128, fade = Math.max(0, 1 - rr * rr * 1.15);
    const wob = 0.8 + 0.4 * Math.sin(X * 0.21 + y * 0.13) * Math.sin(y * 0.17 - X * 0.07);
    const i = (y * N + X) * 4;
    let R = 0, G = 0, B = 0, A = 0;
    if (fade > 0) {
      if (edge < 1.6 * wob) { R = 255; G = 214; B = 90; A = 255 * Math.min(1, fade * 1.6); }        // white-hot core
      else if (edge < 3.6 * wob) { R = 255; G = 92; B = 8; A = 255 * Math.min(1, fade * 1.6); }    // orange
      else if (edge < 6.2 * wob) { R = 12; G = 8; B = 8; A = 255 * Math.min(1, fade * 1.6); }      // ink
      else { R = 22; G = 14; B = 10; A = 150 * fade * fade; }                                        // scorch
    }
    d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = A;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; t: number; life: number; heat: number; rot: number; kind?: 'fire' | 'red' }
interface Shard { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; s: number; t: number; life: number; dark: boolean; landed: boolean }
interface Crack { m: THREE.Mesh; t: number; life: number }
interface Dust { m: THREE.Mesh; t: number; life: number; r: number }

const FLAME = [new THREE.Color(0xffc21a), new THREE.Color(0xff7a0a), new THREE.Color(0xd8300c), new THREE.Color(0x4a2420), new THREE.Color(0x221f22)];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class CelFx {
  private puffMesh: THREE.InstancedMesh; private puffInk: THREE.InstancedMesh;
  private shardMesh: THREE.InstancedMesh; private shardInk: THREE.InstancedMesh;
  private puffs: Puff[] = []; private shards: Shard[] = []; private cracks: Crack[] = []; private dusts: Dust[] = [];
  private crackTexs: THREE.Texture[] = [];
  private static MAXP = 360; private static MAXS = 260;

  constructor(private scene: THREE.Scene) {
    const pg = new THREE.IcosahedronGeometry(0.5, 1);
    this.puffMesh = new THREE.InstancedMesh(pg, toonMat(0xfff4b0), CelFx.MAXP);
    this.puffInk = new THREE.InstancedMesh(pg, inkMat(0.07), CelFx.MAXP);
    const sg = shardGeo();
    this.shardMesh = new THREE.InstancedMesh(sg, toonMat(0xffffff), CelFx.MAXS);
    this.shardInk = new THREE.InstancedMesh(sg, inkMat(0.045), CelFx.MAXS);
    for (const m of [this.puffMesh, this.puffInk, this.shardMesh, this.shardInk]) {
      m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
    }
    this.puffMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CelFx.MAXP * 3), 3);
    this.shardMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CelFx.MAXS * 3), 3);
    this.puffMesh.renderOrder = 2; this.shardMesh.renderOrder = 2;
    for (let i = 0; i < 3; i++) this.crackTexs.push(crackTex());
  }

  /** A blast: flame clumps, shards and a crack on the floor. size 0.5 small drone .. 2.5 boss. */
  boom(x: number, z: number, size = 1) {
    const n = Math.round(9 + 9 * size);
    for (let i = 0; i < n && this.puffs.length < CelFx.MAXP; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.9 * size;
      const sp = (1.2 + Math.random() * 2.6) * size;
      this.puffs.push({ x: x + Math.cos(a) * r, y: 0.5 + Math.random() * 0.9 * size, z: z + Math.sin(a) * r, vx: Math.cos(a) * sp, vy: 0.6 + Math.random() * 1.6, vz: Math.sin(a) * sp,
        s: (0.55 + Math.random() * 0.75) * Math.sqrt(size) * 1.25, t: -Math.random() * 0.08, life: 0.6 + Math.random() * 0.5 + size * 0.12, heat: Math.random() * 0.12, rot: Math.random() * 6 });
    }
    // red cels flung out low (the reference's red blots), and small fires left burning on the deck
    for (let i = 0; i < Math.round(2 + 3 * size) && this.puffs.length < CelFx.MAXP; i++) {
      const a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 3) * size;
      this.puffs.push({ x, y: 0.4 + Math.random() * 0.4, z, vx: Math.cos(a) * sp, vy: 0.5, vz: Math.sin(a) * sp, s: (0.5 + Math.random() * 0.5) * Math.sqrt(size), t: -0.05, life: 0.9 + Math.random() * 0.5, heat: 0, rot: Math.random() * 6, kind: 'red' });
    }
    for (let i = 0; i < Math.round(3 + 5 * size) && this.puffs.length < CelFx.MAXP; i++) {
      const a = Math.random() * Math.PI * 2, r = (0.3 + Math.random() * 1.6) * size;
      this.puffs.push({ x: x + Math.cos(a) * r, y: 0.12, z: z + Math.sin(a) * r, vx: 0, vy: 0, vz: 0, s: 0.18 + Math.random() * 0.2, t: -0.15 - Math.random() * 0.3, life: 2 + Math.random() * 2.5, heat: 0, rot: Math.random() * 6, kind: 'fire' });
    }
    this.shardsAt(x, 0.9, z, Math.round(6 + 7 * size), size);
    this.crack(x, z, 1.1 + size * 1.0);
    this.dust(x, z, 2.2 + size * 1.8);
  }
  /** A flat cloud of brown dust that rolls out across the floor and thins away. */
  private dust(x: number, z: number, r: number) {
    let d: Dust;
    const free = this.dusts.find(o => o.t >= o.life);
    if (free) d = free;
    else {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0x5a3a22, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 0; this.scene.add(m); d = { m, t: 0, life: 0, r: 1 }; this.dusts.push(d);
    }
    d.m.position.set(x, 0.03, z); d.t = 0; d.life = 3.2; d.r = r; d.m.visible = true;
  }
  /** Shards on their own (a crate or a part breaking). */
  shardsAt(x: number, y: number, z: number, n: number, size = 1, dark = 0.4) {
    for (let i = 0; i < n && this.shards.length < CelFx.MAXS; i++) {
      const a = Math.random() * Math.PI * 2, sp = (3 + Math.random() * 6) * Math.min(1.6, 0.6 + size * 0.5);
      this.shards.push({ x, y, z, vx: Math.cos(a) * sp, vy: 3 + Math.random() * 6, vz: Math.sin(a) * sp, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        sx: (Math.random() - 0.5) * 18, sy: (Math.random() - 0.5) * 18, sz: (Math.random() - 0.5) * 18, s: 0.34 + Math.random() * 0.4, t: 0, life: 7 + Math.random() * 4, dark: Math.random() < dark, landed: false });
    }
  }
  private crack(x: number, z: number, r: number) {
    let c: Crack;
    if (this.cracks.length >= 14) { c = this.cracks.shift()!; }
    else {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 1; this.scene.add(m); c = { m, t: 0, life: 0 };
    }
    const mat = c.m.material as THREE.MeshBasicMaterial;
    mat.map = this.crackTexs[Math.floor(Math.random() * this.crackTexs.length)]; mat.needsUpdate = true;
    c.m.position.set(x, 0.035, z); c.m.scale.set(r * 2, r * 2, 1); c.m.rotation.z = Math.random() * 6.28;
    c.t = 0; c.life = 9; this.cracks.push(c);
  }

  update(dt: number) {
    // flame clumps: pop in, swell, cool through orange and red to dark smoke, shrink away
    let n = 0;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]; p.t += dt;
      if (p.t >= p.life) { this.puffs.splice(i, 1); continue; }
      if (p.t < 0) continue;
      const k = p.t / p.life;
      if (p.kind === 'fire') {
        // a small flame licking up off the floor: yellow and orange, flickering, dying down
        const fl = 0.75 + 0.25 * Math.sin(p.t * 26 + p.rot * 5) * Math.sin(p.t * 11 + p.rot);
        const sz = p.s * fl * (k > 0.75 ? (1 - k) / 0.25 : Math.min(1, p.t * 6));
        _c.copy(FLAME[Math.sin(p.t * 18 + p.rot) > 0.2 ? 0 : 1]);
        _e.set(0, p.rot, 0); _q.setFromEuler(_e); _p.set(p.x, 0.05 + sz * 0.8, p.z); _s.set(sz, sz * 2.1, sz);
        _m.compose(_p, _q, _s); this.puffMesh.setMatrixAt(n, _m); this.puffInk.setMatrixAt(n, _m); this.puffMesh.setColorAt(n, _c); n++;
        continue;
      }
      if (p.kind === 'red') {
        p.vx *= Math.pow(0.1, dt); p.vz *= Math.pow(0.1, dt); p.x += p.vx * dt; p.z += p.vz * dt; p.y = Math.max(0.15, p.y - dt * 0.4);
        const sz = p.s * (k < 0.1 ? k / 0.1 : k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
        _c.setHex(0xc8121a);
        _e.set(0, p.rot, 0); _q.setFromEuler(_e); _p.set(p.x, p.y, p.z); _s.set(sz * 1.3, sz * 0.45, sz);
        _m.compose(_p, _q, _s); this.puffMesh.setMatrixAt(n, _m); this.puffInk.setMatrixAt(n, _m); this.puffMesh.setColorAt(n, _c); n++;
        continue;
      }
      p.vx *= Math.pow(0.04, dt); p.vz *= Math.pow(0.04, dt); p.vy += (k > 0.45 ? 1.8 : 0.2) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const grow = k < 0.12 ? k / 0.12 : 1 + (k - 0.12) * 0.5;
      const shrink = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      const s = p.s * grow * Math.max(0, shrink) * (0.92 + 0.08 * Math.sin(p.t * 40 + p.rot));
      const h = Math.min(FLAME.length - 1.001, (Math.pow(k, 1.5) + p.heat) * (FLAME.length - 1) * 1.1);
      _c.copy(FLAME[Math.floor(h)]).lerp(FLAME[Math.floor(h) + 1], h - Math.floor(h) > 0.5 ? 1 : 0); // stepped, like cels
      _e.set(p.rot, p.rot * 0.7, 0); _q.setFromEuler(_e); _p.set(p.x, p.y, p.z); _s.set(s, s * 0.9, s);
      _m.compose(_p, _q, _s);
      this.puffMesh.setMatrixAt(n, _m); this.puffInk.setMatrixAt(n, _m); this.puffMesh.setColorAt(n, _c); n++;
    }
    this.puffMesh.count = this.puffInk.count = n;
    // shards: tumble, bounce, then lie on the deck a while and sink away
    n = 0;
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const d = this.shards[i]; d.t += dt;
      if (d.t >= d.life) { this.shards.splice(i, 1); continue; }
      if (!d.landed) {
        d.vy -= 20 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        d.rx += d.sx * dt; d.ry += d.sy * dt; d.rz += d.sz * dt;
        if (d.y < 0.06) { d.y = 0.06; d.vy *= -0.3; d.vx *= 0.5; d.vz *= 0.5; d.sx *= 0.4; d.sy *= 0.4; d.sz *= 0.4; if (Math.abs(d.vy) < 1.2) { d.landed = true; d.rx = (Math.random() - 0.5) * 0.4; d.rz = (Math.random() - 0.5) * 0.4; } }
      }
      const sink = d.t > d.life - 1 ? d.life - d.t : 1;
      _e.set(d.rx, d.ry, d.rz); _q.setFromEuler(_e); _p.set(d.x, d.landed ? 0.06 - (1 - sink) * 0.1 : d.y, d.z); _s.setScalar(d.s * Math.max(0.01, sink));
      _m.compose(_p, _q, _s);
      _c.setHex(d.dark ? 0x3a3d48 : 0xe8ecf2);
      this.shardMesh.setMatrixAt(n, _m); this.shardInk.setMatrixAt(n, _m); this.shardMesh.setColorAt(n, _c); n++;
    }
    this.shardMesh.count = this.shardInk.count = n;
    for (const m of [this.puffMesh, this.puffInk, this.shardMesh, this.shardInk]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    // dust: rolls out fast, then thins away
    for (const d of this.dusts) {
      if (d.t >= d.life) { d.m.visible = false; continue; }
      d.t += dt; const k = d.t / d.life;
      const r = d.r * (1 - Math.pow(1 - Math.min(1, d.t / 0.7), 3));
      d.m.scale.set(r, r, 1);
      (d.m.material as THREE.MeshBasicMaterial).opacity = 0.42 * (k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5);
    }
    // cracks: glow hot for a moment, cool to a scorch, fade
    for (let i = this.cracks.length - 1; i >= 0; i--) {
      const c = this.cracks[i]; c.t += dt;
      const mat = c.m.material as THREE.MeshBasicMaterial;
      if (c.t >= c.life) { c.m.visible = false; continue; }
      c.m.visible = true;
      const hot = Math.max(0, 1 - c.t / 2.2);
      mat.color.setRGB(0.35 + 0.65 * hot, 0.3 + 0.7 * hot, 0.3 + 0.7 * hot);
      mat.opacity = c.t > c.life - 2 ? (c.life - c.t) / 2 : 1;
    }
  }
  clear() {
    this.puffs.length = 0; this.shards.length = 0;
    for (const c of this.cracks) { c.t = c.life; c.m.visible = false; }
    for (const d of this.dusts) { d.t = d.life; d.m.visible = false; }
    this.puffMesh.count = this.puffInk.count = this.shardMesh.count = this.shardInk.count = 0;
  }
}
