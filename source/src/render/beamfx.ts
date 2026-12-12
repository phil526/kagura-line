// 0.13.0 (Philip: "when the character goes on the lift surface ... there should be some sort of animation. It could be
// sort of a transporter ... they sort of disappear and reappear somewhere else"): the light show round the courier while
// the lift takes him apart and puts him back together on the next deck. Our own design: a teal column of running
// streaks on the pad, small four-point sparkles (teal, a few amber) that spiral up through him as he goes and down as he
// comes back, and a thin bright line that the column closes to at the end. His own body breaks up in the hero shader
// (render/toon.ts: beamify); this file is everything round him.
import * as THREE from 'three';
import { glow } from './textures';

const COL_VS = `varying vec2 vUv; varying float vF;
void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(modelMatrix) * normal); vec3 v = normalize(cameraPosition - wp.xyz); vF = abs(dot(n, v)); gl_Position = projectionMatrix * viewMatrix * wp; }`;
// running streaks: thin vertical lines of different lengths and speeds, brighter at the column's edge, soft at both ends
const COL_FS = `uniform vec3 uCol; uniform float uT, uK, uDir; varying vec2 vUv; varying float vF;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
void main(){
  float cx = floor(vUv.x * 56.0), id = h1(cx);
  float run = fract(vUv.y * (1.2 + id * 1.6) - uDir * uT * (0.7 + id * 1.3) + id * 7.0);
  float streak = smoothstep(0.0, 0.5, run) * smoothstep(1.0, 0.86, run) * step(0.35, id);
  float thin = 1.0 - abs(fract(vUv.x * 56.0) - 0.5) * 2.0;
  float ends = smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
  float edge = 0.35 + 0.65 * pow(1.0 - vF, 1.5);
  float shimmer = 0.75 + 0.25 * sin(uT * 23.0 + id * 40.0);
  float a = (0.07 + streak * thin * 0.9 * shimmer) * ends * edge * uK;
  gl_FragColor = vec4(mix(uCol, vec3(1.0), streak * thin * 0.45) * a, 1.0);
}`;
const MOTE_VS = `attribute vec4 aSeed; uniform float uT, uK, uGather, uDir; varying vec2 vUv; varying float vA, vWarm;
void main(){
  vUv = uv;
  float ang = aSeed.x * 6.2832 + uT * (0.8 + aSeed.y * 1.6) * (aSeed.z > 0.5 ? 1.0 : -1.0);
  float rad = (0.1 + 0.44 * sqrt(aSeed.z)) * (1.0 - 0.9 * uGather);
  float y = fract(aSeed.w + uDir * uT * (0.2 + 0.32 * aSeed.y)) * 2.35 + 0.05;
  vec3 c = (modelMatrix * vec4(cos(ang) * rad, y, sin(ang) * rad, 1.0)).xyz;
  float tw = 0.5 + 0.5 * sin(uT * (7.0 + aSeed.x * 15.0) + aSeed.w * 40.0);
  float ends = smoothstep(0.0, 0.25, y) * smoothstep(2.4, 1.9, y);
  vA = uK * ends * (0.2 + 0.8 * tw * tw);
  vWarm = step(0.86, aSeed.y);
  float s = (0.05 + 0.08 * aSeed.x) * (0.55 + 0.75 * tw);
  vec4 mv = viewMatrix * vec4(c, 1.0);
  mv.xy += position.xy * s * 2.0;
  gl_Position = projectionMatrix * mv;
}`;
const MOTE_FS = `varying vec2 vUv; varying float vA, vWarm;
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float core = smoothstep(0.34, 0.0, length(p));
  float star = max(0.0, 1.0 - abs(p.x) * 10.0) * max(0.0, 1.0 - abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 10.0) * max(0.0, 1.0 - abs(p.x));
  vec3 col = mix(vec3(0.3, 1.0, 0.88), vec3(1.0, 0.76, 0.28), vWarm);
  gl_FragColor = vec4((col * (core + star * 0.85) + vec3(core * core * 0.8)) * vA, 1.0);
}`;

const TEAL = new THREE.Color(0x3cffd2);

export class BeamFx {
  group = new THREE.Group();
  private col: THREE.Mesh; private colMat: THREE.ShaderMaterial;
  private motes: THREE.Mesh; private moteMat: THREE.ShaderMaterial;
  private line: THREE.Mesh; private lineMat: THREE.MeshBasicMaterial;
  private pad: THREE.Mesh; private padMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, low: boolean) {
    const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } as const;
    this.colMat = new THREE.ShaderMaterial({ vertexShader: COL_VS, fragmentShader: COL_FS, uniforms: { uCol: { value: TEAL.clone() }, uT: { value: 0 }, uK: { value: 0 }, uDir: { value: 1 } }, side: THREE.DoubleSide, ...add });
    const cg = new THREE.CylinderGeometry(0.68, 0.68, 3.6, 32, 1, true); cg.translate(0, 1.8, 0);
    this.col = new THREE.Mesh(cg, this.colMat); this.col.renderOrder = 6;
    // sparkles: small camera-facing quads, placed by the shader
    const n = low ? 70 : 150;
    const q = new THREE.PlaneGeometry(1, 1), ig = new THREE.InstancedBufferGeometry();
    ig.index = q.index; ig.setAttribute('position', q.getAttribute('position')); ig.setAttribute('uv', q.getAttribute('uv'));
    const seed = new Float32Array(n * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    ig.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); ig.instanceCount = n;
    this.moteMat = new THREE.ShaderMaterial({ vertexShader: MOTE_VS, fragmentShader: MOTE_FS, uniforms: { uT: { value: 0 }, uK: { value: 0 }, uGather: { value: 0 }, uDir: { value: 1 } }, ...add });
    this.motes = new THREE.Mesh(ig, this.moteMat); this.motes.frustumCulled = false; this.motes.renderOrder = 7;
    // the bright line the column closes to (it faces down the deck, toward the camera), and the glow on the pad
    this.lineMat = new THREE.MeshBasicMaterial({ map: glow(), color: 0xc8fff4, opacity: 0, ...add });
    const lg = new THREE.PlaneGeometry(1, 1); lg.translate(0, 0.5, 0);
    this.line = new THREE.Mesh(lg, this.lineMat); this.line.renderOrder = 7;
    this.padMat = new THREE.MeshBasicMaterial({ map: glow(), color: TEAL, opacity: 0, ...add });
    this.pad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.padMat); this.pad.rotation.x = -Math.PI / 2; this.pad.position.y = 0.07; this.pad.renderOrder = 5;
    this.group.add(this.col, this.motes, this.line, this.pad); this.group.visible = false;
    scene.add(this.group);
  }

  /**
   * One frame of the show. `k` is how strong it is (0 hides it), `gather` closes the column and the sparkles to the
   * centre line (0 wide .. 1 a thin line), `dir` is +1 while he goes up and -1 while he comes down.
   */
  draw(x: number, z: number, t: number, k: number, gather: number, dir: number) {
    this.group.visible = k > 0.002;
    if (!this.group.visible) return;
    this.group.position.set(x, 0, z);
    const w = 1 - 0.9 * gather;
    this.col.scale.set(w, 1, w);
    for (const m of [this.colMat, this.moteMat]) { m.uniforms.uT.value = t; m.uniforms.uDir.value = dir; }
    this.colMat.uniforms.uK.value = k * (1 - gather * 0.5);
    this.moteMat.uniforms.uK.value = k * 1.6; this.moteMat.uniforms.uGather.value = gather;
    // the line: nothing while the column is wide, a hard bright bar as it closes
    const lk = k * gather * gather;
    this.lineMat.opacity = Math.min(1, lk * 1.4); this.line.visible = lk > 0.01;
    this.line.scale.set(0.5 - 0.3 * gather, 3.2, 1);
    this.padMat.opacity = Math.min(1, k * (0.55 + 0.2 * Math.sin(t * 17)));
    this.pad.scale.setScalar(3.4 - 1.6 * gather);
  }
  hide() { this.group.visible = false; }
}
