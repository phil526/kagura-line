// The film look: a colour grade per zone, a soft vignette, a little chromatic fringe and moving film grain.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene, tBloom;
uniform float uBloom;
uniform float uTime, uGrain, uHurt, uSat;
uniform vec3 uLift, uGain;
uniform vec2 uRes, uFocus;
uniform vec4 uWave[4]; uniform vec4 uShim[4];
uniform float uSplit; uniform vec3 uSmear;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 uv = vUv;
  // 0.7.0 (VFX idea 4): blast shockwaves bend the picture in a travelling ring; heat shimmers over the spot after
  vec2 asp = vec2(uRes.x / uRes.y, 1.0);
  for (int i = 0; i < 4; i++) {
    vec4 w = uWave[i];
    if (w.w > 0.0) { vec2 dv = (uv - w.xy) * asp; float dl = length(dv) + 1e-5; float ring = exp(-pow((dl - w.z) / 0.03, 2.0)); uv -= (dv / dl) / asp * ring * w.w * 0.025; }
    vec4 h = uShim[i];
    if (h.w > 0.0) { vec2 dv = (uv - h.xy) * asp; float f = 1.0 - smoothstep(0.0, h.z, length(dv)); uv += vec2(sin(uv.y * 160.0 + uTime * 28.0), cos(uv.x * 140.0 + uTime * 23.0)) * 0.0022 * f * h.w; }
  }
  vec2 d = uv - 0.5;
  float r2 = dot(d, d);
  // a slight lens fringe at the edges
  vec2 off = d * r2 * 0.012;
  // 0.8.0 (VFX idea 9): a hit splits the colour for a moment
  off += d * uSplit * 0.018 + vec2(uSplit * 0.004, 0.0);
  vec3 c;
  c.r = texture2D(tScene, uv + off).r;
  c.g = texture2D(tScene, uv).g;
  c.b = texture2D(tScene, uv - off).b;
  // ... and a roll smears the frame along the way he dives (strongest away from the middle)
  if (uSmear.z > 0.01) {
    vec2 sd = uSmear.xy * uSmear.z * 0.012 * (0.35 + smoothstep(0.0, 0.25, r2) * 1.4);
    vec3 acc = c;
    for (int i = 1; i <= 5; i++) acc += texture2D(tScene, uv - sd * float(i)).rgb;
    c = acc / 6.0;
  }
  // 0.5.2 (idea 9): depth of field: sharp round the courier, softening towards the edges of the frame
  {
    float dd = length((uv - uFocus) * vec2(uRes.x / uRes.y, 1.0));
    float br = smoothstep(0.3, 0.9, dd) * 2.6;
    if (br > 0.05) {
      vec2 px = br / uRes;
      vec3 acc = c;
      acc += texture2D(tScene, uv + vec2(px.x, 0.0)).rgb + texture2D(tScene, uv - vec2(px.x, 0.0)).rgb;
      acc += texture2D(tScene, uv + vec2(0.0, px.y)).rgb + texture2D(tScene, uv - vec2(0.0, px.y)).rgb;
      acc += texture2D(tScene, uv + px * 0.7).rgb + texture2D(tScene, uv - px * 0.7).rgb;
      acc += texture2D(tScene, uv + vec2(px.x, -px.y) * 0.7).rgb + texture2D(tScene, uv + vec2(-px.x, px.y) * 0.7).rgb;
      c = acc / 9.0;
    }
  }
  c = clamp(c, 0.0, 32.0);
  c += clamp(texture2D(tBloom, uv).rgb, 0.0, 16.0) * uBloom;
  c = c * (1.0 + c / 4.0) / (1.0 + c); // soft shoulder
  c = pow(c, vec3(1.0 / 2.2)); // linear -> screen
  // grade (in screen space)
  c = uLift + c * uGain;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // the grade dulls the world but not the drawn effects: strongly coloured pixels (flame, cracks, blood) keep their colour
  float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, mix(uSat, 1.0, smoothstep(0.22, 0.5, chroma)));
  // vignette
  c *= 1.0 - smoothstep(0.18, 0.75, r2 * 1.6) * 0.3;   // lighter since 0.5.1: the follow spotlight (stage.ts) darkens round the hero
  // red edges when hurt
  c = mix(c, vec3(0.7, 0.0, 0.05), uHurt * smoothstep(0.1, 0.5, r2) * 0.8);
  // film grain
  float g = hash(uv * uRes + fract(uTime * 7.13) * 431.0) - 0.5;
  c += g * uGrain;
  gl_FragColor = vec4(c, 1.0);
}`;

const BRIGHT = `
precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform float uThr;
void main(){ vec3 c = clamp(texture2D(tSrc, vUv).rgb, 0.0, 16.0); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uThr, uThr + 0.6, l), 1.0); }`;
const BLUR = `
precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270;
  c += texture2D(tSrc, vUv + uDir * 1.3846154).rgb * 0.3162162; c += texture2D(tSrc, vUv - uDir * 1.3846154).rgb * 0.3162162;
  c += texture2D(tSrc, vUv + uDir * 3.2307692).rgb * 0.0702703; c += texture2D(tSrc, vUv - uDir * 3.2307692).rgb * 0.0702703;
  gl_FragColor = vec4(clamp(c, 0.0, 16.0), 1.0);
}`;

export class Post {
  target: THREE.WebGLRenderTarget;
  private mat: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private sc = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  enabled = true;
  hurt = 0;
  /** bloom on (high quality); strength 0..1 */
  bloom = true;
  bloomStrength = 0.3;
  private bA: THREE.WebGLRenderTarget;
  private bB: THREE.WebGLRenderTarget;
  private bright: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);

  constructor(private renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.target.texture }, uTime: { value: 0 }, uGrain: { value: 0.045 }, uHurt: { value: 0 }, uSat: { value: 1 }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uRes: { value: new THREE.Vector2(1, 1) }, uFocus: { value: new THREE.Vector2(0.5, 0.5) }, uWave: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uSplit: { value: 0 }, uSmear: { value: new THREE.Vector3() }, uShim: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) } },
    });
    const opt = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    this.bA = new THREE.WebGLRenderTarget(4, 4, opt);
    this.bB = new THREE.WebGLRenderTarget(4, 4, opt);
    this.black.needsUpdate = true;
    this.mat.uniforms.tBloom = { value: this.black };
    this.mat.uniforms.uBloom = { value: 0 };
    this.bright = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: BRIGHT, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: this.target.texture }, uThr: { value: 1.0 } } });
    this.blur = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: BLUR, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.sc.add(this.quad);
  }
  setSize(w: number, h: number) {
    this.target.setSize(w, h); this.mat.uniforms.uRes.value.set(w, h);
    const bw = Math.max(4, Math.floor(w / 4)), bh = Math.max(4, Math.floor(h / 4));
    this.bA.setSize(bw, bh); this.bB.setSize(bw, bh);
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) {
    this.quad.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.sc, this.cam);
  }
  /** 0.7.0: up to four shockwaves and four shimmers, each (u, v, radius in screen heights, strength). */
  distort(waves: number[][], shims: number[][]) {
    const W = this.mat.uniforms.uWave.value as THREE.Vector4[], S = this.mat.uniforms.uShim.value as THREE.Vector4[];
    for (let i = 0; i < 4; i++) { const w = waves[i], h = shims[i]; if (w) W[i].set(w[0], w[1], w[2], w[3]); else W[i].set(0, 0, 0, 0); if (h) S[i].set(h[0], h[1], h[2], h[3]); else S[i].set(0, 0, 0, 0); }
  }
  /** 0.8.0 (VFX idea 9): colour split 0..1 and a smear (screen direction, strength 0..1). */
  feedback(split: number, sx: number, sy: number, smear: number) { this.mat.uniforms.uSplit.value = split; this.mat.uniforms.uSmear.value.set(sx, sy, smear); }
  focus(u: number, v: number) { this.mat.uniforms.uFocus.value.set(u, v); }
  grade(lift: number[], gain: number[], sat: number) { this.mat.uniforms.uLift.value.set(lift[0], lift[1], lift[2]); this.mat.uniforms.uGain.value.set(gain[0], gain[1], gain[2]); this.mat.uniforms.uSat.value = sat; }
  render(scene: THREE.Scene, camera: THREE.Camera, t: number) {
    if (!this.enabled) { this.renderer.setRenderTarget(null); this.renderer.render(scene, camera); return; }
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    if (this.bloom && this.bloomStrength > 0) {
      const w = this.bA.width, h = this.bA.height;
      this.pass(this.bright, this.bA);
      for (let i = 0; i < 2; i++) {
        const s = 1 + i * 1.5;
        this.blur.uniforms.tSrc.value = this.bA.texture; this.blur.uniforms.uDir.value.set(s / w, 0); this.pass(this.blur, this.bB);
        this.blur.uniforms.tSrc.value = this.bB.texture; this.blur.uniforms.uDir.value.set(0, s / h); this.pass(this.blur, this.bA);
      }
      this.mat.uniforms.tBloom.value = this.bA.texture;
      this.mat.uniforms.uBloom.value = this.bloomStrength;
    } else { this.mat.uniforms.tBloom.value = this.black; this.mat.uniforms.uBloom.value = 0; }
    this.quad.material = this.mat;
    this.renderer.setRenderTarget(null);
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uHurt.value = this.hurt;
    this.renderer.render(this.sc, this.cam);
  }
}
