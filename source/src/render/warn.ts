// 0.6.0 (combat idea 6): clear warnings painted on the floor before a big attack lands:
// lanes for charges and beams, rings for bursts and live cables, all in hot orange (never pink).
import * as THREE from 'three';
import { QuadPool } from './fx';

export interface Warn { kind: 'lane' | 'ring' | 'disc'; x: number; z: number; yaw?: number; len?: number; w?: number; r?: number; k: number; col?: number }

let laneTex: THREE.Texture | null = null, ringTex: THREE.Texture | null = null;
function lane(): THREE.Texture {
  if (laneTex) return laneTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  // soft-edged strip with chevrons pointing along +z (drawn pointing down the canvas, which lands as +z on the floor)
  const edge = g.createLinearGradient(0, 0, 64, 0);
  edge.addColorStop(0, 'rgba(255,255,255,0)'); edge.addColorStop(0.12, 'rgba(255,255,255,0.9)'); edge.addColorStop(0.2, 'rgba(255,255,255,0.25)');
  edge.addColorStop(0.8, 'rgba(255,255,255,0.25)'); edge.addColorStop(0.88, 'rgba(255,255,255,0.9)'); edge.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = edge; g.fillRect(0, 0, 64, 256);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  for (let y = 8; y < 256; y += 40) { g.beginPath(); g.moveTo(14, y); g.lineTo(32, y + 22); g.lineTo(50, y); g.lineTo(50, y + 10); g.lineTo(32, y + 32); g.lineTo(14, y + 10); g.closePath(); g.fill(); }
  laneTex = new THREE.CanvasTexture(c); laneTex.wrapT = THREE.RepeatWrapping;
  return laneTex;
}
function ring(): THREE.Texture {
  if (ringTex) return ringTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(0.78, 'rgba(255,255,255,0.18)'); gr.addColorStop(0.88, 'rgba(255,255,255,1)'); gr.addColorStop(0.95, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  ringTex = new THREE.CanvasTexture(c);
  return ringTex;
}

export class Warnings {
  private lanes: QuadPool; private rings: QuadPool;
  constructor(scene: THREE.Scene) {
    this.lanes = new QuadPool(scene, lane(), 48, true);
    this.rings = new QuadPool(scene, ring(), 64, true);
    this.lanes.mesh.renderOrder = 4; this.rings.mesh.renderOrder = 4;
  }
  draw(list: Warn[], t: number) {
    this.lanes.begin(); this.rings.begin();
    const blink = 0.75 + Math.sin(t * 22) * 0.25;
    for (const w of list) {
      const col = w.col ?? 0xff6a1c, k = Math.min(1, w.k) * blink;
      if (w.kind === 'lane') {
        const L = w.len ?? 8, yaw = w.yaw ?? 0;
        this.lanes.add(w.x + Math.sin(yaw) * L / 2, 0.07, w.z + Math.cos(yaw) * L / 2, w.w ?? 1.6, L, yaw, col, k * 0.75);
      } else {
        const r = w.r ?? 2;
        this.rings.add(w.x, 0.075, w.z, r * 2, r * 2, 0, col, k * (w.kind === 'disc' ? 1 : 0.85));
      }
    }
    this.lanes.end(); this.rings.end();
  }
}
