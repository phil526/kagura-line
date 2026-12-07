// The painted texture sets (ChatGPT sheets cut into nine swatches each, see tools/cut_grid.py).
import * as THREE from 'three';
import type { ZoneKey } from '../zones';

const files = import.meta.glob('../../art/tex/*/*.jpg', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
const prefix: Record<ZoneKey, string> = { docks: 'docks/d', transit: 'transit/t', servers: 'servers/s' };

const cache = new Map<string, THREE.Texture>();
let maxAniso = 4;
export function setAniso(n: number) { maxAniso = n; }

/** Swatch 1..9 of a zone (falls back to the docks set while a sheet is missing). */
export function swatch(zone: ZoneKey, n: number, repeat = true): THREE.Texture {
  const key = `${zone}/${n}/${repeat}`;
  let t = cache.get(key);
  if (t) return t;
  const name = (z: ZoneKey) => Object.keys(files).find(f => f.endsWith(`${prefix[z]}${String(n).padStart(2, '0')}.jpg`));
  const f = name(zone) ?? name('docks')!;
  t = new THREE.TextureLoader().load(files[f]);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = maxAniso;
  cache.set(key, t);
  return t;
}

/** A soft round glow, used for lamp pools, bullets and flashes. */
let glowTex: THREE.Texture | null = null;
export function glow(): THREE.Texture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/** A bright core with a soft rim: an enemy round. */
let orbTex: THREE.Texture | null = null;
export function orb(): THREE.Texture {
  if (orbTex) return orbTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.32, 'rgba(255,255,255,1)'); gr.addColorStop(0.42, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  orbTex = new THREE.CanvasTexture(c);
  return orbTex;
}

/** Soft dark blob for shadows under characters. */
let blobTex: THREE.Texture | null = null;
export function blob(): THREE.Texture {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  blobTex = new THREE.CanvasTexture(c);
  return blobTex;
}

/** Two flat tones and a thin highlight: the cel-shading ramp for characters. */
let rampTex: THREE.Texture | null = null;
export function ramp(): THREE.Texture {
  if (rampTex) return rampTex;
  const d = new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 235, 235, 235, 255, 255, 255, 255, 255]);
  rampTex = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter; rampTex.needsUpdate = true;
  return rampTex;
}
