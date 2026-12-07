// The film look: a colour grade per zone, a soft vignette, a little chromatic fringe and moving film grain.
import * as THREE from 'three';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform float uTime, uGrain, uHurt, uSat;
uniform vec3 uLift, uGain;
uniform vec2 uRes;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 uv = vUv;
  vec2 d = uv - 0.5;
  float r2 = dot(d, d);
  // a slight lens fringe at the edges
  vec2 off = d * r2 * 0.012;
  vec3 c;
  c.r = texture2D(tScene, uv + off).r;
  c.g = texture2D(tScene, uv).g;
  c.b = texture2D(tScene, uv - off).b;
  c = max(c, 0.0);
  c = c * (1.0 + c / 4.0) / (1.0 + c); // soft shoulder
  c = pow(c, vec3(1.0 / 2.2)); // linear -> screen
  // grade (in screen space)
  c = uLift + c * uGain;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uSat);
  // vignette
  c *= 1.0 - smoothstep(0.18, 0.75, r2 * 1.6) * 0.55;
  // red edges when hurt
  c = mix(c, vec3(0.7, 0.0, 0.05), uHurt * smoothstep(0.1, 0.5, r2) * 0.8);
  // film grain
  float g = hash(uv * uRes + fract(uTime * 7.13) * 431.0) - 0.5;
  c += g * uGrain;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  target: THREE.WebGLRenderTarget;
  private mat: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private sc = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  enabled = true;
  hurt = 0;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.target.texture }, uTime: { value: 0 }, uGrain: { value: 0.045 }, uHurt: { value: 0 }, uSat: { value: 1 }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uRes: { value: new THREE.Vector2(1, 1) } },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.sc.add(this.quad);
  }
  setSize(w: number, h: number) { this.target.setSize(w, h); this.mat.uniforms.uRes.value.set(w, h); }
  grade(lift: number[], gain: number[], sat: number) { this.mat.uniforms.uLift.value.set(lift[0], lift[1], lift[2]); this.mat.uniforms.uGain.value.set(gain[0], gain[1], gain[2]); this.mat.uniforms.uSat.value = sat; }
  render(scene: THREE.Scene, camera: THREE.Camera, t: number) {
    if (!this.enabled) { this.renderer.setRenderTarget(null); this.renderer.render(scene, camera); return; }
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uHurt.value = this.hurt;
    this.renderer.render(this.sc, this.cam);
  }
}
