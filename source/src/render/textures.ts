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

/** 0.5.1 contact shadows: a soft dark rectangle (under props) and a 1D falloff (floor along wall bases). */
let aoRectTex: THREE.Texture | null = null, aoEdgeTex: THREE.Texture | null = null;
export function aoRect(): THREE.Texture {
  if (aoRectTex) return aoRectTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const im = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const e = (v: number) => Math.min(1, Math.min(v, 63 - v) / 14);
    const a = e(x) * e(y); const k = a * a * (3 - 2 * a);
    const i = (y * 64 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 0; im.data[i + 3] = Math.round(k * 255);
  }
  g.putImageData(im, 0, 0);
  aoRectTex = new THREE.CanvasTexture(c);
  return aoRectTex;
}
export function aoEdge(): THREE.Texture {
  if (aoEdgeTex) return aoEdgeTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 4; const g = c.getContext('2d')!;
  const im = g.createImageData(64, 4);
  for (let x = 0; x < 64; x++) { const t = 1 - x / 63; const k = t * t * t; for (let y = 0; y < 4; y++) { const i = (y * 64 + x) * 4; im.data[i + 3] = Math.round(k * 255); } }
  g.putImageData(im, 0, 0);
  aoEdgeTex = new THREE.CanvasTexture(c); aoEdgeTex.wrapS = aoEdgeTex.wrapT = THREE.ClampToEdgeWrapping;
  return aoEdgeTex;
}

/** 0.5.2 gobo: soft shadows of hanging cables and lamp housings, tiled across the deck (white = lit). */
let goboTex: THREE.Texture | null = null;
export function gobo(): THREE.Texture {
  if (goboTex) return goboTex;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  g.filter = 'blur(7px)'; g.strokeStyle = '#000'; g.lineCap = 'round';
  // sagging cables (drawn three times across the seam so the tile repeats cleanly)
  const cable = (y0: number, y1: number, sag: number, w: number) => {
    for (const oy of [-256, 0, 256]) { g.lineWidth = w; g.beginPath(); g.moveTo(-20, y0 + oy); g.quadraticCurveTo(128, (y0 + y1) / 2 + sag + oy, 276, y1 + oy); g.stroke(); }
  };
  cable(40, 70, 30, 9); cable(150, 120, 26, 6); cable(205, 230, 18, 12);
  g.fillStyle = '#000';
  for (const [x, y, r] of [[70, 110, 22], [190, 40, 16], [200, 180, 20]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  goboTex = new THREE.CanvasTexture(c); goboTex.wrapS = goboTex.wrapT = THREE.RepeatWrapping;
  return goboTex;
}
