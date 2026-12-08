// The title screen and the opening cinematic (0.2.0), drawn by one full-screen shader over the ChatGPT paintings:
// moving rain, a flickering lamp, sweeping searchlights, tether lights pulsing upward, a blowing scarf, parallax,
// lightning with painted-looking bolts, a red lockdown, a drone eye, radio static and a VHS / film look.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tArt, tBolt;
uniform vec2 uRes, uSpan, uParXY;
uniform vec4 uView, uBolt;
uniform vec3 uEye;
uniform float uTime, uRain, uSlant, uLamp, uSearch, uTether, uScarf, uFlash, uDarkY, uRed, uStatic, uVhs, uFade, uPar, uSky;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float depth(vec2 a){
  float d = smoothstep(0.6, 0.95, a.y) * 0.9;
  d = max(d, (1.0 - smoothstep(0.12, 0.2, a.x)) * 0.8);
  vec2 h = (a - vec2(0.245, 0.64)) / vec2(0.1, 0.24);
  d = max(d, (1.0 - smoothstep(0.6, 1.0, length(h))) * 0.85);
  d = max(d, smoothstep(0.82, 0.9, a.x) * smoothstep(0.72, 0.8, a.y) * 0.8);
  return d;
}
float rainLayer(vec2 p, float fi){
  float sc = 70.0 + fi * 50.0;
  vec2 q = p * vec2(uRes.x / uRes.y, 1.0);
  q.x += q.y * uSlant;
  q *= vec2(sc, sc * 0.09);
  q.y += uTime * (4.0 + fi * 2.2);
  vec2 c = floor(q), f = fract(q);
  float on = step(0.82, hash(c + fi * 17.0));
  float x = abs(f.x - 0.5 - (hash(c + 3.1) - 0.5) * 0.7);
  return on * smoothstep(0.08, 0.0, x) * smoothstep(0.0, 0.35, f.y) * smoothstep(1.0, 0.55, f.y);
}
float beam(vec2 a, vec2 o, float ang){
  vec2 v = (a - o) * vec2(1.5, 1.0);
  float d = atan(v.y, v.x) - ang; d = abs(mod(d + 3.14159, 6.28318) - 3.14159);
  float len = length(v);
  return smoothstep(0.07, 0.0, d) * smoothstep(0.0, 0.04, len) * exp(-len * 2.0) * step(v.y, 0.0);
}
void main(){
  vec2 p = vUv;
  // VHS tracking: a band that rolls down and shears the lines in it, plus a slow wobble
  float bandY = 1.0 - fract(uTime * 0.09);
  float inBand = exp(-pow((p.y - bandY) * 30.0, 2.0));
  p.x += ((hash(vec2(floor(p.y * 220.0), floor(uTime * 24.0))) - 0.5) * 0.012 * inBand + sin(p.y * 24.0 + uTime * 1.7) * 0.0006) * uVhs;
  vec2 s = vec2(p.x, 1.0 - p.y);
  vec2 a = uView.xy + (s - 0.5) * uSpan;
  a -= uParXY * depth(a) * uPar;
  // the scarf ripples (title art only)
  if (uScarf > 0.0) {
    float k = clamp((0.235 - a.x) / 0.15, 0.0, 1.0) * smoothstep(0.47, 0.52, a.y) * smoothstep(0.68, 0.6, a.y) * smoothstep(0.06, 0.1, a.x);
    a += vec2(sin(a.y * 70.0 + uTime * 9.0) * 0.0025, sin(a.x * 55.0 - uTime * 11.0) * 0.006) * k * uScarf;
  }
  vec2 off = ((s - 0.5) * 0.004 + vec2(0.0012, 0.0)) * uVhs;
  vec3 col = vec3(texture2D(tArt, a + off).r, texture2D(tArt, a).g, texture2D(tArt, a - off).b);
  // outside the painting (a framed shot): a dark screen with faint static
  if (a.x < 0.0 || a.x > 1.0 || a.y < 0.0 || a.y > 1.0) col = vec3(0.02, 0.05, 0.05) + hash(floor(p * uRes / 3.0) + floor(uTime * 30.0)) * 0.06;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float warm = col.r - col.b;
  // the lamp on the left flickers
  if (uLamp >= 0.0) {
    vec2 dl = (a - vec2(0.124, 0.34)) * vec2(1.5, 1.0);
    float r2 = dot(dl, dl);
    col *= mix(1.0, uLamp, exp(-r2 * 50.0) * 0.75 * smoothstep(0.05, 0.4, warm + lum * 0.5));
    col += vec3(1.0, 0.62, 0.28) * exp(-r2 * 260.0) * 0.3 * uLamp;
  }
  // tether lights pulse upward
  if (uTether > 0.0) {
    float k = clamp(a.y / 0.62, 0.0, 1.0);
    float xc = mix(0.838, 0.80, k), w = mix(0.014, 0.065, k);
    float m = (1.0 - smoothstep(w * 0.6, w, abs(a.x - xc))) * step(a.y, 0.66);
    float pulse = pow(0.5 + 0.5 * sin(a.y * 38.0 + uTime * 5.0), 6.0);
    col += col * m * smoothstep(0.3, 0.65, lum) * pulse * 1.1 * uTether;
  }
  // the power fails floor by floor (opening shot)
  if (uDarkY < 1.0) col = mix(col, col * vec3(0.3, 0.34, 0.5), smoothstep(0.08, 0.35, warm) * smoothstep(uDarkY - 0.02, uDarkY + 0.02, a.y));
  // searchlights sweep
  if (uSearch > 0.0) {
    col += vec3(0.55, 0.95, 1.0) * (beam(a, vec2(0.66, 0.69), -2.25 + sin(uTime * 0.4) * 0.35) + beam(a, vec2(0.89, 0.69), -0.85 + sin(uTime * 0.33 + 1.0) * 0.3)) * 0.33 * uSearch;
  }
  // a drone eye opens
  if (uEye.z > 0.0) { vec2 de = (a - uEye.xy) * vec2(1.5, 1.0); float e2 = dot(de, de); col += vec3(1.0, 0.18, 0.65) * (exp(-e2 * 9000.0) * 1.6 + exp(-e2 * 400.0) * 0.35) * uEye.z; }
  // red lockdown
  col = mix(col, col * vec3(1.35, 0.32, 0.38) + vec3(0.12, 0.0, 0.02), uRed);
  // lightning
  float sky = mix(1.0, 1.0 - smoothstep(0.5, 0.8, a.y), uSky);
  col += col * uFlash * 1.7 * sky + vec3(0.5, 0.5, 0.7) * uFlash * 0.12;
  vec2 bp = (p - uBolt.xy) / uBolt.zw;
  if (uFlash > 0.0 && bp.x > 0.0 && bp.x < 1.0 && bp.y > 0.0 && bp.y < 1.0) col += texture2D(tBolt, bp).rgb * uFlash * 1.6;
  // rain over everything
  if (uRain > 0.0) col += vec3(0.72, 0.82, 0.95) * (rainLayer(p, 0.0) * 0.28 + rainLayer(p, 1.0) * 0.18 + rainLayer(p, 2.0) * 0.1) * uRain;
  // radio static
  if (uStatic > 0.0) {
    float n = hash(floor(p * uRes / 2.0) + floor(uTime * 40.0) * 7.0);
    float roll = smoothstep(0.0, 0.05, abs(fract(p.y * 2.0 + uTime * 1.3) - 0.5));
    col = mix(col, vec3(n) * (0.7 + 0.3 * roll), uStatic);
  }
  // film: scanlines, grain, vignette, fade
  col *= 1.0 - uVhs * 0.07 * (0.5 + 0.5 * sin(p.y * uRes.y * 1.6));
  col += (hash(p * uRes + fract(uTime * 7.1) * 311.0) - 0.5) * 0.07 * uVhs;
  vec2 d = p - 0.5;
  col *= 1.0 - smoothstep(0.2, 0.8, dot(d, d) * 1.8) * 0.55;
  col *= 1.0 - uFade;
  gl_FragColor = vec4(col, 1.0);
}`;

/** A forked lightning bolt drawn into a canvas, redrawn for every strike. */
function drawBolt(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!; const W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  const seg = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    let px = x, py = y;
    const n = Math.floor(len / 14);
    for (let i = 0; i < n; i++) {
      const nx = px + Math.sin(ang + (Math.random() - 0.5) * 1.1) * 14, ny = py + Math.cos(ang) * 14 + Math.random() * 4;
      for (const [lw, col] of [[w * 6, 'rgba(170,150,255,0.18)'], [w * 2.4, 'rgba(220,210,255,0.55)'], [w, '#ffffff']] as const) {
        g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
      }
      px = nx; py = ny;
      if (depth < 2 && Math.random() < 0.07) seg(px, py, ang + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5), len * 0.35, w * 0.55, depth + 1);
      if (py > H) break;
    }
  };
  seg(W * (0.35 + Math.random() * 0.3), 0, (Math.random() - 0.5) * 0.4, H * 1.1, 2.6, 0);
}

export interface Shot { art: string; dur: number }
type Look = Partial<Record<'rain' | 'slant' | 'lamp' | 'search' | 'tether' | 'scarf' | 'darkY' | 'red' | 'static' | 'vhs' | 'fade' | 'par' | 'sky', number>>;

export class TitleFx {
  scene = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  mat: THREE.ShaderMaterial;
  private tex: Record<string, THREE.Texture> = {};
  private size: Record<string, [number, number]> = {};
  private art = '';
  private boltCanvas = document.createElement('canvas');
  private boltTex: THREE.CanvasTexture;
  flash = 0; private flashQ: number[] = [];
  /** look of the frame: view centre (art uv), zoom */
  cx = 0.42; cy = 0.55; zoom = 1.06;
  parX = 0; parY = 0;
  lampV = 1; private lampT = 0;
  nextStrike = 4;
  onThunder?: (delay: number) => void;

  constructor(private renderer: THREE.WebGLRenderer, arts: Record<string, string>) {
    this.boltCanvas.width = 256; this.boltCanvas.height = 512;
    this.boltTex = new THREE.CanvasTexture(this.boltCanvas);
    const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: {
        tArt: { value: black }, tBolt: { value: this.boltTex }, uRes: { value: new THREE.Vector2(1, 1) }, uSpan: { value: new THREE.Vector2(1, 1) }, uParXY: { value: new THREE.Vector2() },
        uView: { value: new THREE.Vector4(0.5, 0.5, 1, 0) }, uBolt: { value: new THREE.Vector4(0.4, 0.5, 0.2, 0.5) }, uEye: { value: new THREE.Vector3() },
        uTime: { value: 0 }, uRain: { value: 1 }, uSlant: { value: -0.12 }, uLamp: { value: -1 }, uSearch: { value: 0 }, uTether: { value: 0 }, uScarf: { value: 0 }, uFlash: { value: 0 }, uDarkY: { value: 1 },
        uRed: { value: 0 }, uStatic: { value: 0 }, uVhs: { value: 1 }, uFade: { value: 0 }, uPar: { value: 0 }, uSky: { value: 1 },
      },
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q);
    const loader = new THREE.TextureLoader();
    for (const [k, url] of Object.entries(arts)) {
      const t = loader.load(url, tx => { this.size[k] = [tx.image.width, tx.image.height]; });
      t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      this.tex[k] = t;
    }
  }
  has(k: string) { return !!this.tex[k]; }
  setArt(k: string) { if (this.art === k || !this.tex[k]) return; this.art = k; this.mat.uniforms.tArt.value = this.tex[k]; }
  look(l: Look) {
    const u = this.mat.uniforms;
    const map: Record<string, string> = { rain: 'uRain', slant: 'uSlant', lamp: 'uLamp', search: 'uSearch', tether: 'uTether', scarf: 'uScarf', darkY: 'uDarkY', red: 'uRed', static: 'uStatic', vhs: 'uVhs', fade: 'uFade', par: 'uPar', sky: 'uSky' };
    for (const [k, v] of Object.entries(l)) if (v !== undefined) u[map[k]].value = v;
  }
  eye(x: number, y: number, k: number) { this.mat.uniforms.uEye.value.set(x, y, k); }
  /** A lightning strike now (the bolt lands somewhere in the top of the frame). */
  strike(bolt = true) {
    if (bolt) { drawBolt(this.boltCanvas); this.boltTex.needsUpdate = true; const w = 0.14 + Math.random() * 0.1; this.mat.uniforms.uBolt.value.set(0.3 + Math.random() * 0.45, 0.42 + Math.random() * 0.12, w, w * 2.6 * (innerWidth / innerHeight) * 0.5); }
    else this.mat.uniforms.uBolt.value.set(-2, -2, 0.1, 0.1);
    this.flashQ = [0, 0.09, 0.2];
    this.onThunder?.(0.35 + Math.random() * 0.9);
  }
  /** Lamp flicker: steady with sputters and dropouts. */
  private lamp(dt: number) {
    this.lampT -= dt;
    if (this.lampT <= 0) { const r = Math.random(); this.lampV = r < 0.12 ? 0.15 : r < 0.3 ? 0.6 + Math.random() * 0.3 : 1; this.lampT = r < 0.3 ? 0.04 + Math.random() * 0.1 : 0.3 + Math.random() * 2.2; }
    return this.lampV;
  }
  render(t: number, dt: number, ambientStrikes: boolean) {
    const u = this.mat.uniforms;
    const W = this.renderer.domElement.width, H = this.renderer.domElement.height;
    u.uRes.value.set(W, H); u.uTime.value = t;
    // cover fit
    const sz = this.size[this.art] || [1368, 912];
    const A = W / H, a = sz[0] / sz[1];
    const sx = A > a ? 1 : A / a, sy = A > a ? a / A : 1;
    const span = u.uSpan.value.set(sx / this.zoom, sy / this.zoom);
    const fit = (c: number, sp: number) => (sp >= 1 ? c : Math.min(1 - sp / 2, Math.max(sp / 2, c)));
    const cx = fit(this.cx, span.x), cy = fit(this.cy, span.y);
    u.uView.value.set(cx, cy, this.zoom, 0);
    u.uParXY.value.set(this.parX, this.parY);
    if (u.uLamp.value >= 0) u.uLamp.value = this.lamp(dt);
    // lightning
    if (ambientStrikes) { this.nextStrike -= dt; if (this.nextStrike <= 0) { this.strike(); this.nextStrike = 6 + Math.random() * 9; } }
    this.flashQ = this.flashQ.map(x => x - dt);
    let f = 0; for (const q of this.flashQ) if (q <= 0 && q > -0.16) f = Math.max(f, 1 + q / 0.16);
    this.flashQ = this.flashQ.filter(q => q > -0.2);
    this.flash = f; u.uFlash.value = f;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.cam);
  }
}
