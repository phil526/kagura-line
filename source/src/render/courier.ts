// The courier as a real 3D model (0.5.0, Philip: "more realistic and authentic ... including the main character").
// A skinned mesh made from a painted four-view turnaround (art/sheets/18-courier-turnaround.png, tools/rider3d/README.md).
// The model has an ordinary humanoid skeleton and no animation clips: poseBiped still poses the old jointed stand-in
// (its meshes hidden, its gun kept) and CourierModel.sync copies that pose onto the skeleton every frame:
//   - the pelvis sits between the stand-in's hip joints and turns as its hips turn; the spine shares the torso turn;
//   - the head turns as the stand-in's head turns;
//   - legs and arms reach the stand-in's ankles and hands by two-bone IK, knees and elbows bending the same way,
//     so both hands stay on the stand-in's carbine and every run, roll, recoil and death carries over.
// All the maths is in "rig space" (the Rig's root group, facing +Z, metres). The skeleton is walked by hand.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Rig } from './toon';
import { glow } from './textures';

const WANTED: Record<string, RegExp> = {
  hips: /^(hips|pelvis)$/i,
  spine: /^spine$/i, spine1: /^spine0?1$/i, spine2: /^spine0?2$/i,
  neck: /^neck$/i, head: /^head$/i,
  lThigh: /^left(upleg|thigh)$/i, lShin: /^left(leg|shin|calf)$/i, lFoot: /^leftfoot$/i,
  rThigh: /^right(upleg|thigh)$/i, rShin: /^right(leg|shin|calf)$/i, rFoot: /^rightfoot$/i,
  lUpper: /^left(arm|upperarm)$/i, lFore: /^leftfore?arm$/i, lHand: /^lefthand$/i,
  rUpper: /^right(arm|upperarm)$/i, rFore: /^rightfore?arm$/i, rHand: /^righthand$/i,
};

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
const m1 = new THREE.Matrix4(), mA = new THREE.Matrix4();
const _s = new THREE.Vector3();

/** Stand-in measurements (toon.ts makeHero): hip joints 0.86 up, knees 0.42 below them, hands 0.3 down the forearm. */
const HIP_Y = 0.86, THIGH = 0.42, FORE_HAND = 0.3;
const HEAD_K = 1.14;                                  // 0.8.3: head + hair scale
const PACK_AT = new THREE.Vector3(0.07, 0.12, -0.2);  // 0.8.3: antenna base from the upper spine, torso space

/** A thin whip antenna leaning back with a cyan tip, and a small cyan courier lamp beside it. */
function makeExtras(): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshToonMaterial({ color: 0x24272d });
  const cyan = new THREE.MeshBasicMaterial({ color: 0x8ff4ff });
  const pivot = new THREE.Group(); pivot.rotation.x = -0.32; pivot.rotation.z = -0.1; g.add(pivot);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.013, 0.55, 6), dark); mast.position.y = 0.275; pivot.add(mast);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.05, 8), dark); pivot.add(base);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), cyan); tip.position.y = 0.56; pivot.add(tip);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: 0x60e8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.setScalar(0.16); tip.add(halo);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.06), dark); lamp.position.set(-0.12, -0.02, 0.0); g.add(lamp);
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.032), cyan); lens.position.set(0, 0, -0.031); lens.rotation.y = Math.PI; lamp.add(lens);
  const lg = new THREE.Sprite(halo.material); lg.scale.setScalar(0.2); lg.position.z = -0.05; lamp.add(lg);
  g.traverse(o => { o.frustumCulled = false; });
  return g;
}

/** Where the key light travels (down and away), for the flat shadow. */
export const flatFx = { light: { value: new THREE.Vector3(0.35, -1, -0.45).normalize() } };

/** The loaded model, shared by every copy (hero, afterimages, reprint ghost). */
export let courierSource: { scene: THREE.Object3D; texture: THREE.Texture | null; glow?: THREE.Texture | null } | null = null;
export function setCourierSource(s: typeof courierSource) { courierSource = s; }

function inkHull(mat: THREE.MeshBasicMaterial, width: number): THREE.MeshBasicMaterial {
  mat.onBeforeCompile = sh => {
    sh.uniforms.inkW = { value: width };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float inkW;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n#ifdef USE_SKINNING\ntransformed += normalize(objectNormal) * inkW;\n#endif');
  };
  mat.customProgramCacheKey = () => 'courierInk' + width;
  return mat;
}

export class CourierModel {
  readonly group = new THREE.Group();
  readonly ok: boolean;
  readonly meshes: THREE.SkinnedMesh[] = [];
  ankleH = 0.08;
  debug: Record<string, number> = {};
  /** The carbine (moved onto the model's right hand) and where the stand-in would hold it. */
  gun: THREE.Object3D | null = null; gunRef: THREE.Object3D | null = null;
  /** 0.8.3: courier antenna + pack lamp, placed on his back each frame (not on see-through copies) */
  extras: THREE.Group | null = null; private packKey = 'spine2'; private restSide = 1;

  private bones: THREE.Bone[] = [];
  private parent: number[] = [];
  private restP: THREE.Vector3[] = []; private restQ: THREE.Quaternion[] = [];
  private mat: THREE.Matrix4[] = []; private rot: THREE.Quaternion[] = [];
  private prefix = new THREE.Matrix4(); private prefixQ = new THREE.Quaternion();
  private idx: Record<string, number> = {};
  private restRot: Record<string, THREE.Quaternion> = {};

  /** `material(old)` makes the look; `ink` adds the inverted-hull outline. `facingYaw` turns the model to face +Z. */
  constructor(src: THREE.Object3D, material: (map: THREE.Texture | null) => THREE.Material, texture: THREE.Texture | null, ink: number, facingYaw: number) {
    const scene = SkeletonUtils.clone(src);
    let skinned: THREE.SkinnedMesh | null = null;
    const look = material(texture);
    scene.traverse(o => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      if (m.isSkinnedMesh && !skinned) skinned = m;
      m.frustumCulled = false;
      m.castShadow = true;
      m.material = look;
      if (m.isSkinnedMesh) this.meshes.push(m);
    });
    const sk = skinned as THREE.SkinnedMesh | null;
    if (!sk) { this.ok = false; return; }
    if (ink > 0) for (const m of [...this.meshes]) {
      const hull = new THREE.SkinnedMesh(m.geometry, inkHull(new THREE.MeshBasicMaterial({ color: 0x07070c, side: THREE.BackSide }), ink));
      hull.bind(m.skeleton, m.bindMatrix);
      hull.frustumCulled = false; hull.userData.ink = true;
      hull.position.copy(m.position); hull.quaternion.copy(m.quaternion); hull.scale.copy(m.scale);
      m.parent!.add(hull);
    }
    this.group.add(scene);
    scene.rotation.y = facingYaw;

    const order: THREE.Bone[] = [];
    const rootBones = sk.skeleton.bones.filter(b => !(b.parent as THREE.Bone)?.isBone);
    const walk = (b: THREE.Object3D) => { if ((b as THREE.Bone).isBone) order.push(b as THREE.Bone); for (const c of b.children) walk(c); };
    rootBones.forEach(walk);
    this.bones = order;
    for (const b of order) {
      this.parent.push(order.indexOf(b.parent as THREE.Bone));
      this.restP.push(b.position.clone()); this.restQ.push(b.quaternion.clone());
      this.mat.push(new THREE.Matrix4()); this.rot.push(new THREE.Quaternion());
    }
    for (const key of Object.keys(WANTED)) {
      const i = order.findIndex(b => WANTED[key].test(b.name.replace(/[^a-z0-9]/gi, '').replace(/^mixamorig/i, '')));
      if (i >= 0) this.idx[key] = i;
    }
    const need = ['hips', 'head', 'lThigh', 'lShin', 'lFoot', 'rThigh', 'rShin', 'rFoot', 'lUpper', 'lFore', 'lHand', 'rUpper', 'rFore', 'rHand'];
    this.ok = need.every(k => this.idx[k] !== undefined);
    if (!this.ok) return;

    // scale so the hip joints stand where the stand-in's do, feet on the floor
    this.setPrefix(order[0]); this.fk();
    const P = (k: string, out = new THREE.Vector3()) => out.setFromMatrixPosition(this.mat[this.idx[k]]);
    // the floor: the lowest vertex in the bind pose (rest pose = bind pose for these files), in group space
    scene.updateMatrixWorld(true);
    let floor = Infinity;
    const inv = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    for (const m of this.meshes) {
      // skinned vertices (the packer folds the position scale into the bind matrices), then into group space
      m.skeleton.update();
      const n = m.geometry.getAttribute('position').count, to = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      for (let i = 0; i < n; i += 5) floor = Math.min(floor, m.getVertexPosition(i, v1).applyMatrix4(to).y);
    }
    const hipRaw = (P('lThigh').y + P('rThigh').y) / 2 - floor;
    this.debug = { floor, hipRaw };
    scene.scale.multiplyScalar(HIP_Y / hipRaw);
    scene.position.y -= floor * HIP_Y / hipRaw;
    this.setPrefix(order[0]); this.fk();
    this.ankleH = (P('lFoot').y + P('rFoot').y) / 2;
    this.restSide = P('lThigh').x;
    for (const k of Object.keys(this.idx)) this.restRot[k] = this.rot[this.idx[k]].clone();
    // 0.8.3 (Philip picked idea 4): a slightly bigger head and hair, and an antenna + lamp on his pack, so his
    // shape reads from the steep top-down camera
    if (this.idx.head !== undefined) { this.bones[this.idx.head].scale.setScalar(HEAD_K); this.fk(); }
    this.packKey = ['spine2', 'spine1', 'spine'].find(k => this.idx[k] !== undefined) ?? 'hips';
    if (ink > 0) { this.extras = makeExtras(); this.group.add(this.extras); }
  }

  private setPrefix(rootBone: THREE.Bone): void {
    this.prefix.identity();
    const chain: THREE.Object3D[] = [];
    for (let o = rootBone.parent; o && o !== this.group; o = o.parent) chain.unshift(o);
    for (const o of chain) { o.updateMatrix(); this.prefix.multiply(o.matrix); }
    this.prefix.decompose(v1, this.prefixQ, v2);
  }

  private fk(from = 0): void {
    for (let i = from; i < this.bones.length; i++) {
      const b = this.bones[i], p = this.parent[i];
      m1.compose(b.position, b.quaternion, b.scale);
      if (p < 0) { this.mat[i].multiplyMatrices(this.prefix, m1); this.rot[i].multiplyQuaternions(this.prefixQ, b.quaternion); }
      else { this.mat[i].multiplyMatrices(this.mat[p], m1); this.rot[i].multiplyQuaternions(this.rot[p], b.quaternion); }
    }
  }
  private pos(key: string, out: THREE.Vector3): THREE.Vector3 { return out.setFromMatrixPosition(this.mat[this.idx[key]]); }
  private setRot(key: string, q: THREE.Quaternion): void {
    const i = this.idx[key], p = this.parent[i];
    q2.copy(p < 0 ? this.prefixQ : this.rot[p]).invert();
    this.bones[i].quaternion.multiplyQuaternions(q2, q);
    this.fk(i);
  }
  private turn(key: string, by: THREE.Quaternion): void { q3.multiplyQuaternions(by, this.rot[this.idx[key]]); this.setRot(key, q3.clone()); }
  private point(key: string, child: string, dir: THREE.Vector3): void {
    this.pos(key, v1); this.pos(child, v2);
    v2.sub(v1).normalize();
    v3.copy(dir).normalize();
    if (v3.lengthSq() < 1e-6) return;
    q1.setFromUnitVectors(v2, v3);
    this.turn(key, q1);
  }
  private reach(a: string, b: string, c: string, target: THREE.Vector3, pole: THREE.Vector3): void {
    const root = this.pos(a, new THREE.Vector3());
    const l1 = root.distanceTo(this.pos(b, v1)), l2 = v1.distanceTo(this.pos(c, v2));
    const d = v4.subVectors(target, root);
    const dist = Math.min(Math.max(d.length(), 0.001), l1 + l2 - 0.002);
    d.normalize();
    const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const side = new THREE.Vector3().copy(pole).addScaledVector(d, -pole.dot(d));
    if (side.lengthSq() < 1e-8) side.set(0, 0, 1).addScaledVector(d, -d.z);
    side.normalize();
    const mid = new THREE.Vector3().copy(root).addScaledVector(d, along).addScaledVector(side, h);
    const end = new THREE.Vector3().copy(root).addScaledVector(d, dist);
    this.point(a, b, mid.sub(root));
    this.pos(b, v1);
    this.point(b, c, end.sub(v1));
  }

  // ---- reading the stand-in
  private toRoot(o: THREE.Object3D, root: THREE.Object3D, out: THREE.Matrix4): THREE.Matrix4 {
    out.identity();
    for (let x: THREE.Object3D | null = o; x && x !== root; x = x.parent) { x.updateMatrix(); out.premultiply(x.matrix); }
    return out;
  }
  private at(o: THREE.Object3D, root: THREE.Object3D, x: number, y: number, z: number, out: THREE.Vector3) { return out.set(x, y, z).applyMatrix4(this.toRoot(o, root, mA)); }
  private quat(o: THREE.Object3D, root: THREE.Object3D, out: THREE.Quaternion) { this.toRoot(o, root, mA).decompose(_s, out, _s); return out; }

  private tHip = new THREE.Vector3(); private tA = new THREE.Vector3(); private tB = new THREE.Vector3(); private tC = new THREE.Vector3();
  private qBody = new THREE.Quaternion(); private qTorso = new THREE.Quaternion(); private qHead = new THREE.Quaternion();
  private pole = new THREE.Vector3(); private fwd = new THREE.Vector3();

  /** Copy the stand-in's current pose (poseBiped has just run) onto the skeleton. */
  sync(r: Rig): void {
    if (!this.ok) return;
    const R = r.root;
    for (let i = 0; i < this.bones.length; i++) { this.bones[i].position.copy(this.restP[i]); this.bones[i].quaternion.copy(this.restQ[i]); }
    this.fk();
    this.quat(r.body, R, this.qBody); this.quat(r.torso, R, this.qTorso); this.quat(r.head, R, this.qHead);
    // hips, then the spine shares the rest of the torso turn
    this.turn('hips', this.qBody.clone());
    const spines = ['spine', 'spine1', 'spine2'].filter(k => this.idx[k] !== undefined).sort((a, b) => this.idx[a] - this.idx[b]);
    for (const k of spines) {
      const share = (spines.indexOf(k) + 1) / spines.length;
      q1.slerpQuaternions(this.qBody, this.qTorso, share);
      this.setRot(k, q3.multiplyQuaternions(q1, this.restRot[k]).clone());
    }
    // pelvis onto the stand-in's hip joints
    this.at(r.legL, R, 0, 0, 0, this.tHip).add(this.at(r.legR, R, 0, 0, 0, v1)).multiplyScalar(0.5);
    const hi = this.idx.hips;
    this.pos('lThigh', v1).add(this.pos('rThigh', v2)).multiplyScalar(0.5);
    v3.subVectors(this.tHip, v1);
    v1.setFromMatrixPosition(this.mat[hi]).add(v3);
    const p = this.parent[hi];
    m1.copy(p < 0 ? this.prefix : this.mat[p]).invert();
    this.bones[hi].position.copy(v1.applyMatrix4(m1));
    this.fk();
    // neck halfway, head as the stand-in's head
    if (this.idx.neck !== undefined) this.setRot('neck', q2.slerpQuaternions(this.qTorso, this.qHead, 0.5).multiply(this.restRot.neck).clone());
    this.setRot('head', q1.multiplyQuaternions(this.qHead, this.restRot.head).clone());
    // legs: ankles where the stand-in's are, knees bending its way
    this.fwd.set(0, 0, 1).applyQuaternion(this.qBody);
    const shinLen = HIP_Y - THIGH - this.ankleH;
    // 0.8.4 (Philip: "the legs of the model have come out twisted"): pair each model leg with the stand-in leg on the
    // SAME side. The stand-in's legL sits on the model's right, so the feet used to swap over and the legs crossed.
    const swap = Math.sign(this.at(r.legL, R, 0, 0, 0, v1).x) !== Math.sign(this.restSide);
    const legs = [[r.legL, r.shinL, 'lThigh', 'lShin', 'lFoot'], [r.legR, r.shinR, 'rThigh', 'rShin', 'rFoot']] as const;
    for (const [i, [, , a, b, c]] of legs.entries()) {
      const [leg, shin] = legs[swap ? 1 - i : i];
      this.at(leg, R, 0, 0, 0, this.tA); this.at(shin, R, 0, 0, 0, this.tB); this.at(shin, R, 0, -shinLen, 0, this.tC);
      this.pole.copy(this.tB).sub(v1.copy(this.tA).add(this.tC).multiplyScalar(0.5)).addScaledVector(this.fwd, 0.04);
      this.reach(a, b, c, this.tC, this.pole);
    }
    // arms: the right hand where the stand-in's is (pulled in a little so the elbow bends), the carbine in that hand
    // turned as the stand-in holds it, then the left hand onto the carbine's fore-grip
    const arm = (sa: THREE.Object3D, sf: THREE.Object3D, a: string, b: string, c: string, side: number, target: THREE.Vector3 | null) => {
      this.at(sa, R, 0, 0, 0, this.tA); this.at(sf, R, 0, 0, 0, this.tB);
      if (!target) {
        this.at(sf, R, 0, -FORE_HAND, 0, this.tC);
        this.pos(a, v1);
        this.tC.sub(this.tA).multiplyScalar(0.88).add(v1);       // same reach from the model's own shoulder
        target = this.tC;
      }
      this.pole.copy(this.tB).sub(v1.copy(this.tA).add(target).multiplyScalar(0.5));
      this.pole.y -= 0.08; this.pole.addScaledVector(v2.set(side, 0, 0).applyQuaternion(this.qTorso), 0.1);
      this.reach(a, b, c, target, this.pole);
    };
    arm(r.armR, r.foreR, 'rUpper', 'rFore', 'rHand', 1, null);
    if (this.gun && this.gunRef) {
      this.quat(this.gunRef, R, this.gun.quaternion);
      // square the barrel to the aim heading, so on screen the shots always leave along it (the pose's lean and
      // twist used to tip it several degrees off)
      if (r.aim !== undefined) {
        v4.set(0, 0, 1).applyQuaternion(this.gun.quaternion);
        const want = r.aim - r.root.rotation.y;   // level too: the rounds fly level at muzzle height
        this.gun.quaternion.premultiply(q3.setFromUnitVectors(v4, v2.set(Math.sin(want), 0, Math.cos(want))));
      }
      // 0.10.0: a quick flip of the weapon on a swap
      if (r.gunSpin) this.gun.quaternion.multiply(q3.setFromAxisAngle(v2.set(1, 0, 0), r.gunSpin));
      this.pos('rHand', v3).sub(this.pos('rFore', v1)).normalize();
      this.pos('rHand', this.gun.position).addScaledVector(v3, 0.07);
      // 0.14.0: each shot drives the weapon straight back along its barrel (it stays squared to the aim)
      if (r.kick) this.gun.position.addScaledVector(v4.set(0, 0, 1).applyQuaternion(this.gun.quaternion), -r.kick);
      this.tC.set(0, -0.02, r.foreGrip ?? 0.3).applyQuaternion(this.gun.quaternion).add(this.gun.position);
      arm(r.armL, r.foreL, 'lUpper', 'lFore', 'lHand', -1, this.tC.clone());
    } else arm(r.armL, r.foreL, 'lUpper', 'lFore', 'lHand', -1, null);
    if (this.extras) {
      this.pos(this.packKey, this.extras.position).add(v1.copy(PACK_AT).applyQuaternion(this.qTorso));
      this.extras.quaternion.copy(this.qTorso);
    }
  }

  /**
   * 0.5.2 flat copies drawn on the floor, sharing the skeleton:
   *  'shadow' (idea 2): his silhouette squashed along the key light onto the floor, for Low quality where the real
   *   shadow map is off (one extra draw; a stencil keeps overlapping parts from going darker);
   *  'reflect' (idea 5): a dim mirror image laid on the wet floor along the view ray, fading with height.
   */
  flat(mode: 'shadow' | 'reflect', map: THREE.Texture | null): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const m of this.meshes) {
      const mat = mode === 'shadow'
        ? new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false,
            stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp })
        : new THREE.MeshBasicMaterial({ map, color: 0x9ab4c4, transparent: true, opacity: 0.3, depthWrite: false });
      mat.onBeforeCompile = sh => {
        sh.uniforms.uL = flatFx.light;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uL; varying float vRefH;')
          .replace('#include <project_vertex>', mode === 'shadow'
            ? `vec4 wp = modelMatrix * vec4(transformed, 1.0); vRefH = wp.y;
               wp.xyz -= uL * ((wp.y - 0.03) / uL.y);
               vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`
            : `vec4 wp = modelMatrix * vec4(transformed, 1.0); vRefH = wp.y;
               vec3 mir = vec3(wp.x, -wp.y, wp.z) - cameraPosition;
               wp.xyz = cameraPosition + mir * ((0.026 - cameraPosition.y) / mir.y);
               vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRefH;')
          .replace('#include <opaque_fragment>', (mode === 'shadow' ? 'diffuseColor.a *= 1.0 - smoothstep(1.4, 2.4, vRefH) * 0.5;' : 'diffuseColor.a *= 1.0 - smoothstep(0.1, 1.9, vRefH);') + '\n#include <opaque_fragment>');
      };
      mat.customProgramCacheKey = () => 'courier-flat-' + mode;
      const c = new THREE.SkinnedMesh(m.geometry, mat);
      c.bind(m.skeleton, m.bindMatrix);
      c.frustumCulled = false; c.userData.ink = true; c.userData.flat = true; c.renderOrder = mode === 'shadow' ? 1 : 0;
      c.position.copy(m.position); c.quaternion.copy(m.quaternion); c.scale.copy(m.scale);
      m.parent!.add(c); out.push(c);
    }
    return out;
  }

  joint(key: string, out = new THREE.Vector3()): THREE.Vector3 { return this.idx[key] === undefined ? out.set(0, 0, 0) : this.pos(key, out); }
}
