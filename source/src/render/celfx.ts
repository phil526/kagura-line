// Cel explosions (0.3.2): Philip asked for explosions like the reference video. There, a blast is drawn like an anime
// cel, not a glow: clumps of flat two-tone flame with a black ink line, white and dark metal shards that tumble out and
// stay on the floor, and an orange star of cracks burnt into the deck that cools to a dark scorch. All of it is solid
// shapes with ink, nothing additive, so it reads like the hand-drawn cast.
// 0.4.0: matched frame by frame to the video: many small popcorn clumps of yellow flame (not big balloons), no smoke
// cloud, big white inked plates that stay on the floor, red blots, and thin orange star cracks with a dark scorch.
import * as THREE from 'three';

const INK = 0x0a0a0e;

/** Two flat tones by facing (core towards the camera, rim at the edge); the colour comes from the instance. */
function toonMat(core: number, rim = 0x000000, rimMix = 0) {
  return new THREE.ShaderMaterial({
    uniforms: { uCore: { value: new THREE.Color(core) }, uRim: { value: new THREE.Color(rim) }, uRimMix: { value: rimMix } },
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
      uniform vec3 uCore, uRim; uniform float uRimMix; varying vec3 vN; varying vec3 vC; varying vec3 vV;
      void main() {
        float f = dot(normalize(vN), normalize(vV));
        vec3 body = mix(vC, uRim * (0.5 + 0.5 * vC.g), uRimMix);
        vec3 c = f > 0.62 ? min(vC * 1.12 + uCore * 0.05, vec3(1.0)) : body; // two flat tones: lit face, shaded body
        if (f < 0.22) c *= 0.6;                                               // a thin dark band before the ink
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

/** A shard: a thin metal plate folded along one edge, like the reference's white paper-like scraps. */
function shardGeo() {
  const g = new THREE.BufferGeometry();
  const t = 0.035;
  // a skewed four-sided plate, its far corner bent up
  const v = [[-0.55, 0, -0.12], [0.1, 0, -0.34], [0.62, 0.2, 0.06], [-0.05, 0, 0.3]];
  const P: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => P.push(...a, ...b, ...c);
  const top = v.map(p => [p[0], p[1] + t, p[2]]), bot = v.map(p => [p[0], p[1] - t, p[2]]);
  tri(top[0], top[3], top[2]); tri(top[0], top[2], top[1]); tri(bot[0], bot[1], bot[2]); tri(bot[0], bot[2], bot[3]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tri(top[i], top[j], bot[j]); tri(top[i], bot[j], bot[i]); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

/** A star crack burnt into the deck (the reference's orange X-shaped cracks): a dark scorch blot, then 3-6 thin
 * jagged arms with an ink edge, an orange body and a yellow-hot line down the middle. */
function crackTex() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d')!;
  const sc = x.createRadialGradient(128, 128, 0, 128, 128, 60);
  sc.addColorStop(0, 'rgba(14,10,8,0.85)'); sc.addColorStop(0.55, 'rgba(18,12,10,0.5)'); sc.addColorStop(1, 'rgba(18,12,10,0)');
  x.fillStyle = sc; x.beginPath(); x.arc(128, 128, 60, 0, 7); x.fill();
  const arms: [number, number][][] = [];
  const n = 3 + Math.floor(Math.random() * 4);
  const a0 = Math.random() * 6.28;
  for (let i = 0; i < n; i++) {
    let a = a0 + (i / n) * 6.28 + (Math.random() - 0.5) * 0.9;
    const len = 48 + Math.random() * 40;
    const pts: [number, number][] = [[128, 128]];
    let px = 128, py = 128;
    const seg = 2 + Math.floor(Math.random() * 2);
    for (let k = 0; k < seg; k++) { a += (Math.random() - 0.5) * 0.8; px += Math.cos(a) * len / seg; py += Math.sin(a) * len / seg; pts.push([px, py]); }
    arms.push(pts);
    if (Math.random() < 0.3) { // a short branch
      const b = pts[1 + Math.floor(Math.random() * (pts.length - 2))]; const ba = a + (Math.random() < 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.6);
      arms.push([b, [b[0] + Math.cos(ba) * 22, b[1] + Math.sin(ba) * 22], [b[0] + Math.cos(ba + 0.3) * 34, b[1] + Math.sin(ba + 0.3) * 34]]);
    }
  }
  x.lineCap = 'round'; x.lineJoin = 'round';
  const draw = (w: number, col: string) => {
    x.strokeStyle = col;
    for (const pts of arms) for (let k = 1; k < pts.length; k++) {
      const taper = 1 - (k - 1) / pts.length;
      x.lineWidth = Math.max(1, w * taper); x.beginPath(); x.moveTo(pts[k - 1][0], pts[k - 1][1]); x.lineTo(pts[k][0], pts[k][1]); x.stroke();
    }
  };
  draw(30, '#140c0a'); draw(20, '#ff7410'); draw(8, '#ffd23c');
  // a hot knot in the middle
  x.fillStyle = '#ff7a12'; x.beginPath(); x.arc(128, 128, 9, 0, 7); x.fill(); x.fillStyle = '#ffe070'; x.beginPath(); x.arc(128, 128, 4, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; t: number; life: number; heat: number; rot: number; kind?: 'fire' | 'red' | 'fleck' }
interface Shard { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number; s: number; t: number; life: number; dark: boolean; landed: boolean }
interface Crack { m: THREE.Mesh; t: number; life: number; r: number }

const FLAME = [new THREE.Color(0xffc81e), new THREE.Color(0xffc81e), new THREE.Color(0xff8a12), new THREE.Color(0xe0400e)];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class CelFx {
  private puffMesh: THREE.InstancedMesh; private puffInk: THREE.InstancedMesh;
  private shardMesh: THREE.InstancedMesh; private shardInk: THREE.InstancedMesh;
  private puffs: Puff[] = []; private shards: Shard[] = []; private cracks: Crack[] = [];
  private crackTexs: THREE.Texture[] = [];
  private static MAXP = 600; private static MAXS = 320;

  constructor(private scene: THREE.Scene) {
    const pg = new THREE.IcosahedronGeometry(0.5, 1);
    this.puffMesh = new THREE.InstancedMesh(pg, toonMat(0xfff4b0, 0xff6a08, 0.55), CelFx.MAXP);
    this.puffInk = new THREE.InstancedMesh(pg, inkMat(0.06), CelFx.MAXP);
    const sg = shardGeo();
    this.shardMesh = new THREE.InstancedMesh(sg, toonMat(0xffffff), CelFx.MAXS);
    this.shardInk = new THREE.InstancedMesh(sg, inkMat(0.11), CelFx.MAXS);
    for (const m of [this.puffMesh, this.puffInk, this.shardMesh, this.shardInk]) {
      m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
    }
    this.puffMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CelFx.MAXP * 3), 3);
    this.shardMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CelFx.MAXS * 3), 3);
    this.puffMesh.renderOrder = 2; this.shardMesh.renderOrder = 2;
    for (let i = 0; i < 8; i++) this.crackTexs.push(crackTex());
  }

  /** A blast: flame clumps, shards and cracks on the floor. size 0.5 small drone .. 2.5 boss. */
  boom(x: number, z: number, size = 1) {
    // popcorn flame: a few clusters of small round clumps, low over the deck, scattered round the blast
    const clusters = Math.round(3 + 3 * size);
    for (let c = 0; c < clusters; c++) {
      const ca = Math.random() * Math.PI * 2, cr = (c === 0 ? 0 : 0.35 + Math.random() * 1.0) * size;
      const cx = x + Math.cos(ca) * cr, cz = z + Math.sin(ca) * cr, delay = c === 0 ? 0 : Math.random() * 0.16;
      const balls = 6 + Math.floor(Math.random() * 6);
      for (let i = 0; i < balls && this.puffs.length < CelFx.MAXP; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.38 * Math.sqrt(size), sp = 0.4 + Math.random() * 1.2;
        this.puffs.push({ x: cx + Math.cos(a) * r, y: 0.25 + Math.random() * 0.7 * Math.sqrt(size), z: cz + Math.sin(a) * r, vx: Math.cos(a) * sp + Math.cos(ca) * 0.8, vy: 0.3 + Math.random() * 0.8, vz: Math.sin(a) * sp + Math.sin(ca) * 0.8,
          s: (0.22 + Math.random() * 0.3) * Math.sqrt(size), t: -delay - Math.random() * 0.06, life: 0.7 + Math.random() * 0.6 + size * 0.1, heat: Math.random() < 0.35 ? 0.34 : Math.random() * 0.1, rot: Math.random() * 6 });
      }
      // a dark fleck or two in the clump
      for (let i = 0; i < 2 && this.puffs.length < CelFx.MAXP; i++) this.puffs.push({ x: cx + (Math.random() - 0.5) * 0.6, y: 0.5 + Math.random() * 0.5, z: cz + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 3, vy: 1, vz: (Math.random() - 0.5) * 3, s: 0.07 + Math.random() * 0.05, t: -delay, life: 0.6, heat: 0, rot: 0, kind: 'fleck' });
    }
    // red blots flung out low, and a few small fires left burning on the deck
    for (let i = 0; i < Math.round(3 + 4 * size) && this.puffs.length < CelFx.MAXP; i++) {
      const a = Math.random() * Math.PI * 2, sp = (1.5 + Math.random() * 3) * size;
      this.puffs.push({ x, y: 0.4 + Math.random() * 0.5, z, vx: Math.cos(a) * sp, vy: 0.5, vz: Math.sin(a) * sp, s: (0.22 + Math.random() * 0.3) * Math.sqrt(size), t: -0.03, life: 1.4 + Math.random() * 1.2, heat: 0, rot: Math.random() * 6, kind: 'red' });
    }
    for (let i = 0; i < Math.round(1 + 2 * size) && this.puffs.length < CelFx.MAXP; i++) {
      const a = Math.random() * Math.PI * 2, r = (0.4 + Math.random() * 1.2) * size;
      this.puffs.push({ x: x + Math.cos(a) * r, y: 0.12, z: z + Math.sin(a) * r, vx: 0, vy: 0, vz: 0, s: 0.14 + Math.random() * 0.12, t: -0.3 - Math.random() * 0.3, life: 1.5 + Math.random() * 2, heat: 0, rot: Math.random() * 6, kind: 'fire' });
    }
    this.shardsAt(x, 0.9, z, Math.round(5 + 6 * size), size * 0.7, 0.2);
    // star cracks round the blast
    const nc = 1 + Math.round(size * 1.4);
    for (let i = 0; i < nc; i++) {
      const a = Math.random() * 6.28, r = i === 0 ? 0 : (0.6 + Math.random() * 0.9) * size;
      this.crack(x + Math.cos(a) * r, z + Math.sin(a) * r, (0.9 + Math.random() * 0.5) * Math.min(1.6, 0.75 + size * 0.4));
    }
  }
  /** Shards on their own (a crate or a part breaking). */
  shardsAt(x: number, y: number, z: number, n: number, size = 1, dark = 0.4) {
    for (let i = 0; i < n && this.shards.length < CelFx.MAXS; i++) {
      const a = Math.random() * Math.PI * 2, sp = (3 + Math.random() * 6) * Math.min(1.6, 0.6 + size * 0.5);
      this.shards.push({ x, y, z, vx: Math.cos(a) * sp, vy: 3 + Math.random() * 6, vz: Math.sin(a) * sp, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        sx: (Math.random() - 0.5) * 18, sy: (Math.random() - 0.5) * 18, sz: (Math.random() - 0.5) * 18, s: (0.4 + Math.random() * 0.45) * Math.min(1.4, 0.8 + size * 0.25), t: 0, life: 14 + Math.random() * 6, dark: Math.random() < dark, landed: false });
    }
  }
  private crack(x: number, z: number, r: number) {
    let c: Crack;
    if (this.cracks.length >= 28) { c = this.cracks.shift()!; }
    else {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 1; this.scene.add(m); c = { m, t: 0, life: 0, r: 1 };
    }
    const mat = c.m.material as THREE.MeshBasicMaterial;
    mat.map = this.crackTexs[Math.floor(Math.random() * this.crackTexs.length)]; mat.needsUpdate = true;
    c.r = r; c.m.position.set(x, 0.035, z); c.m.scale.set(r * 2, r * 2, 1); c.m.rotation.z = Math.random() * 6.28;
    c.t = 0; c.life = 16; this.cracks.push(c);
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
        p.vx *= Math.pow(0.05, dt); p.vz *= Math.pow(0.05, dt); p.x += p.vx * dt; p.z += p.vz * dt; p.y = Math.max(0.1, p.y - dt * 1.2);
        const sz = p.s * (k < 0.06 ? k / 0.06 : k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1);
        _c.setHex(0xc4101c);
        _e.set(0, p.rot, 0); _q.setFromEuler(_e); _p.set(p.x, p.y, p.z); _s.set(sz * 1.3, sz * 0.45, sz);
        _m.compose(_p, _q, _s); this.puffMesh.setMatrixAt(n, _m); this.puffInk.setMatrixAt(n, _m); this.puffMesh.setColorAt(n, _c); n++;
        continue;
      }
      if (p.kind === 'fleck') {
        p.vy -= 9 * dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt;
        _c.setHex(0x2a1c16); const fs = p.s * (k > 0.8 ? (1 - k) / 0.2 : 1);
        _e.set(p.t * 9, p.t * 7, 0); _q.setFromEuler(_e); _p.set(p.x, p.y, p.z); _s.setScalar(fs);
        _m.compose(_p, _q, _s); this.puffMesh.setMatrixAt(n, _m); this.puffInk.setMatrixAt(n, _m); this.puffMesh.setColorAt(n, _c); n++;
        continue;
      }
      p.vx *= Math.pow(0.05, dt); p.vz *= Math.pow(0.05, dt); p.vy *= Math.pow(0.2, dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      // pop in fast, hold, then pinch out (no smoke stage: the reference's clumps just burn out)
      const grow = k < 0.1 ? 0.4 + 0.6 * (k / 0.1) : 1 + (k - 0.1) * 0.25;
      const shrink = k > 0.62 ? 1 - (k - 0.62) / 0.38 : 1;
      const s = p.s * grow * Math.max(0, shrink);
      const h = Math.min(2.999, (k * 0.75 + p.heat) * 3.2);
      _c.copy(FLAME[Math.floor(h)]); // stepped, like cels: yellow, orange, then red as it dies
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
    // cracks: glow hot for a moment, cool to a scorch, fade
    for (let i = this.cracks.length - 1; i >= 0; i--) {
      const c = this.cracks[i]; c.t += dt;
      const mat = c.m.material as THREE.MeshBasicMaterial;
      if (c.t >= c.life) { c.m.visible = false; continue; }
      c.m.visible = true;
      const cool = Math.min(1, Math.max(0, (c.t - 4) / 8));
      mat.color.setRGB(1 - 0.45 * cool, 1 - 0.6 * cool, 1 - 0.6 * cool);
      const s0 = Math.min(1, c.t / 0.12); c.m.scale.set(c.r * 2 * (0.6 + 0.4 * s0), c.r * 2 * (0.6 + 0.4 * s0), 1);
      mat.opacity = c.t > c.life - 2 ? (c.life - c.t) / 2 : 1;
    }
  }
  clear() {
    this.puffs.length = 0; this.shards.length = 0;
    for (const c of this.cracks) { c.t = c.life; c.m.visible = false; }
    this.puffMesh.count = this.puffInk.count = this.shardMesh.count = this.shardInk.count = 0;
  }
}
