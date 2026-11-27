// World — the Nusantara archipelago: seeded heightmap, painted map canvas,
// runway, mountains and clouds, plus the projection helpers the renderer uses.
import { MAP, TAU } from './config.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Height field, metres above sea level. Same seed -> same islands, every run.
const H = new Float32Array(MAP.PX * MAP.PX);
const ISLANDS = [
  { x: 512, y: 560, r: 300, h: 135 }, // Pulau Besar, home of runway 07
  { x: 210, y: 300, r: 130, h: 95 },
  { x: 830, y: 250, r: 150, h: 135 }, // Gunung Api island
  { x: 830, y: 820, r: 120, h: 70 },
  { x: 180, y: 830, r: 90, h: 55 },
  { x: 620, y: 130, r: 80, h: 110 },
];

function buildHeights() {
  const rng = mulberry32(20261126);
  for (let py = 0; py < MAP.PX; py++) {
    for (let px = 0; px < MAP.PX; px++) {
      let h = -6; // sea floor
      for (const isl of ISLANDS) {
        const dx = (px - isl.x) / isl.r;
        const dy = (py - isl.y) / isl.r;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          const fall = Math.cos(d2 * Math.PI * 0.5);
          h = Math.max(h, fall * fall * isl.h);
        }
      }
      // gentle noise so the coast is not a perfect circle
      const n = Math.sin(px * 0.11 + py * 0.07) * 2.2 + Math.sin(px * 0.031 - py * 0.043) * 3.5;
      h += n * Math.max(0, Math.min(1, h / 40));
      H[py * MAP.PX + px] = h;
    }
  }
  void rng;
}

export function heightAt(x, y) {
  // x, y in world metres. Bilinear sample of the height field.
  const px = clampPx(x / MAP.MPP);
  const py = clampPx(y / MAP.MPP);
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = Math.min(MAP.PX - 1, x0 + 1);
  const y1 = Math.min(MAP.PX - 1, y0 + 1);
  const fx = px - x0;
  const fy = py - y0;
  const h00 = H[y0 * MAP.PX + x0];
  const h10 = H[y0 * MAP.PX + x1];
  const h01 = H[y1 * MAP.PX + x0];
  const h11 = H[y1 * MAP.PX + x1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
}
function clampPx(v) {
  return v < 0 ? 0 : v > MAP.PX - 1.001 ? MAP.PX - 1.001 : v;
}

// Runway 07 on Pulau Besar: centre (2048, 2240) m, heading 70 deg, 400 x 26 m.
export const RUNWAY = { x: 2048, y: 2240, heading: (70 * Math.PI) / 180, len: 400, w: 26 };
export const MOUNTAINS = [
  { x: 3320, y: 1000, h: 260, r: 240 },
  { x: 2700, y: 2900, h: 140, r: 170 },
  { x: 840, y: 1200, h: 150, r: 170 },
];
export const CLOUDS = (() => {
  const rng = mulberry32(77);
  const arr = [];
  for (let i = 0; i < 14; i++) {
    arr.push({ x: rng() * 4096, y: rng() * 4096, alt: 280 + rng() * 120, s: 50 + rng() * 90 });
  }
  return arr;
})();

// Lighthouse on the south island (map px 828, 818) and the town's 3D blocks.
export const LIGHTHOUSE = { x: 3312, y: 3272, h: 42 };
export const TOWN_BUILDINGS = (() => {
  const rng = mulberry32(4242);
  const arr = [];
  for (let i = 0; i < 14; i++) {
    arr.push({
      x: (560 + rng() * 70) * MAP.MPP,
      y: (610 + rng() * 50) * MAP.MPP,
      w: 8 + rng() * 10,
      h: 10 + rng() * 22,
    });
  }
  return arr;
})();

export const WORLD = { map: null, rot: null };

// Flatten the airfield: a 12 m plateau around the runway so landings are possible.
function flattenRunway() {
  for (let py = 0; py < MAP.PX; py++) {
    for (let px = 0; px < MAP.PX; px++) {
      const dx = px - 512;
      const dy = py - 560;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 100) {
        const t = Math.min(1, Math.max(0, (d - 45) / 55));
        const i = py * MAP.PX + px;
        H[i] = 12 + (H[i] - 12) * t * t * (3 - 2 * t);
      }
    }
  }
}

function paintMap() {
  const map = document.createElement('canvas');
  map.width = MAP.PX;
  map.height = MAP.PX;
  const mctx = map.getContext('2d');
  const img = mctx.createImageData(MAP.PX, MAP.PX);
  const d = img.data;
  for (let i = 0; i < MAP.PX * MAP.PX; i++) {
    const h = H[i];
    const n = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const px = i % MAP.PX;
    const py = (i / MAP.PX) | 0;
    // mottled patches so the grass reads as fields, not a flat blur
    const m = Math.sin(px * 0.45 + py * 0.31) * 0.6 + Math.sin(px * 1.3 - py * 0.9) * 0.4;
    let r, g, b;
    if (h < -3) { r = 11; g = 63; b = 110; }
    else if (h < 0) { const t = (h + 3) / 3; r = 11 + 35 * t; g = 63 + 80 * t; b = 110 + 74 * t; }
    else if (h < 2) { r = 230; g = 207; b = 154; }
    else if (h < 40) { const t = h / 40; r = 85 - 18 * t + m * 9; g = 160 - 55 * t + m * 13; b = 78 - 20 * t + m * 5; }
    else if (h < 90) { const t = (h - 40) / 50; r = 47 - 8 * t + m * 7; g = 122 - 30 * t + m * 10; b = 53 - 8 * t + m * 4; }
    else if (h < 145) { const t = (h - 90) / 55; r = 138 - 20 * t; g = 127 - 15 * t; b = 114 - 10 * t; }
    else { r = 242; g = 242; b = 242; }
    const v = 1 + n * 0.05;
    d[i * 4] = Math.max(0, Math.min(255, r * v));
    d[i * 4 + 1] = Math.max(0, Math.min(255, g * v));
    d[i * 4 + 2] = Math.max(0, Math.min(255, b * v));
    d[i * 4 + 3] = 255;
  }
  mctx.putImageData(img, 0, 0);
  // The runway itself is drawn as a crisp vector object in render.js
  // (drawRunway), not painted here — the map's 4 m/px strip was a blur.
  // town dots near the airfield, and a small lake
  mctx.fillStyle = '#6b6258';
  const trng = mulberry32(9);
  for (let i = 0; i < 90; i++) {
    const tx = 560 + trng() * 70;
    const ty = 610 + trng() * 50;
    mctx.fillRect(tx, ty, 2 + trng() * 2, 2 + trng() * 2);
  }
  mctx.fillStyle = '#2f8fb8';
  mctx.beginPath();
  mctx.ellipse(470, 500, 26, 15, 0.4, 0, TAU);
  mctx.fill();
  // lighthouse on the south island
  mctx.fillStyle = '#f5f5f5';
  mctx.fillRect(828, 818, 4, 6);
  mctx.fillStyle = '#d23c2e';
  mctx.fillRect(828, 818, 4, 2);
  return map;
}

export function buildWorld() {
  buildHeights();
  flattenRunway();
  WORLD.map = paintMap();
  WORLD.rot = document.createElement('canvas');
  WORLD.rot.width = MAP.PX;
  WORLD.rot.height = MAP.PX;
}

// Project a world point to the screen. Returns null when behind the camera.
export function project(cam, x, y, alt, horizonY, focal) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const sh = Math.sin(cam.heading);
  const ch = Math.cos(cam.heading);
  const fwd = dx * sh - dy * ch;
  if (fwd < 2) return null;
  const right = dx * ch + dy * sh;
  const sx = 640 + (right / fwd) * focal;
  const sy = horizonY - ((alt - cam.alt) / fwd) * focal;
  return { x: sx, y: sy, s: focal / fwd, fwd };
}
