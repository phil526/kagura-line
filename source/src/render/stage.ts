// 0.5.1 staging (Philip picked idea 6: "a follow spotlight"): a soft pool of light travels with the courier and the
// room falls darker towards the edges of the screen, centred on him rather than on the screen, so the eye always
// lands on him first, as in the reference. Works with the film pass on or off (it is drawn in the scene, last).
import * as THREE from 'three';
import { glow } from './textures';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `
varying vec2 vUv;
uniform vec2 uC; uniform float uAsp, uK, uIn, uOut; uniform vec3 uTint;
void main(){
  vec2 d = (vUv - uC) * vec2(uAsp, 1.0);
  float r = length(d);
  float k = smoothstep(uIn, uOut, r);
  gl_FragColor = vec4(uTint, k * k * (1.6 - 0.6 * k) * uK);
}`;

export class Stage {
  readonly shade: THREE.Mesh;
  readonly pool: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private v = new THREE.Vector3();
  /** How dark the edges go (0..1). */
  strength = 0.62;

  constructor(scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uC: { value: new THREE.Vector2(0.5, 0.5) }, uAsp: { value: 16 / 9 }, uK: { value: this.strength }, uIn: { value: 0.2 }, uOut: { value: 0.95 }, uTint: { value: new THREE.Color(0.0, 0.012, 0.022) } },
    });
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.shade.frustumCulled = false; this.shade.renderOrder = 1e6;
    scene.add(this.shade);
    // the pool of light on the floor round him
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: glow(), color: 0xffe8cc, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.pool.rotation.x = -Math.PI / 2; this.pool.renderOrder = 2;
    scene.add(this.pool);
  }

  update(camera: THREE.PerspectiveCamera, x: number, z: number, alarm: number, visible: boolean) {
    this.v.set(x, 1.0, z).project(camera);
    this.mat.uniforms.uC.value.set(this.v.x * 0.5 + 0.5, this.v.y * 0.5 + 0.5);
    this.mat.uniforms.uAsp.value = camera.aspect;
    // the dark closes in a little during a lockdown, as if the room lights dropped
    this.mat.uniforms.uK.value = this.strength + alarm * 0.12;
    this.mat.uniforms.uIn.value = 0.2 - alarm * 0.04;
    this.shade.visible = visible;
    this.pool.position.set(x, 0.032, z);
    this.pool.visible = visible;
  }
}
