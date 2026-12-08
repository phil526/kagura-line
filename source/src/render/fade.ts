// 0.5.2 (idea 8): walls, pillars and tall props that stand between the camera and the courier dissolve in a fine
// dither round the line of sight, so he is never hidden and the walls can stay tall. One shared uniform: no
// per-prop materials. The floor (below 0.45 m) never fades.
import * as THREE from 'three';

export const fadeFx = { hero: { value: new THREE.Vector3(0, -100, 0) } };

export function fadeShader(sh: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) {
  sh.uniforms.uFadeHero = fadeFx.hero;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFW;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvFW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uFadeHero; varying vec3 vFW;')
    .replace('void main() {', `void main() {
  {
    vec3 hc = cameraPosition - uFadeHero;
    float t = dot(vFW - uFadeHero, hc) / dot(hc, hc);
    if (t > 0.0 && t < 1.0 && vFW.y > 0.45) {
      float f = 1.0 - smoothstep(1.0, 1.75, length(vFW - (uFadeHero + hc * t)));
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (n < f * 0.8) discard;
    }
  }`);
}

/** Wrap a material's onBeforeCompile with the fade (keeps what it already did). */
export function fadeable<T extends THREE.Material>(m: T): T {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); fadeShader(sh); };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => key() + '|fade';
  return m;
}

let inkFade: THREE.MeshBasicMaterial | null = null;
/** The props' ink outline, fading with them. */
export function fadeInk(): THREE.MeshBasicMaterial {
  if (!inkFade) inkFade = fadeable(new THREE.MeshBasicMaterial({ color: 0x0a0a10, side: THREE.BackSide }));
  return inkFade;
}
