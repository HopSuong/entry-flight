// Langit Nusantara — shared constants: view, world scale, physics, palette.
export const VIEW = { W: 1280, H: 920 };
export const MAP = { PX: 1024, METERS: 4096, MPP: 4 }; // 4 metres per map pixel
export const FOCAL = 620; // projection focal length, in pixels
export const TAU = Math.PI * 2;

export const PHYS = {
  maxThrust: 26, // m/s^2 at full throttle
  drag: 0.0016, // quadratic drag
  stallClean: 30, // m/s, gear up, flaps up
  stallFlaps: 22, // m/s, flaps down
  maxSpeed: 95,
  rollRate: 1.9, // rad/s at full input
  pitchRate: 0.85,
  turnGain: 0.62, // heading rate per radian of bank
  fuelBurn: 0.011, // fraction per second at full throttle
  gearDrag: 0.5,
  flapDrag: 0.6,
  maxClimbDeg: 24,
  maxDiveDeg: 20,
};

export const COL = {
  skyDayTop: '#4ea3ec', skyDayMid: '#a5d6f7', skyDayBot: '#eaf6ff',
  skyDuskTop: '#3a3f7d', skyDuskMid: '#e0784f', skyDuskBot: '#ffd9a0',
  seaDeep: '#0b3f6e', sea: '#14608f', seaShallow: '#2f8fb8',
  sand: '#e6cf9a', grass: '#55a04e', forest: '#2f7a35',
  rock: '#8a7f72', snow: '#f2f2f2', town: '#6b6258',
  runway: '#3c3f45', runwayLine: '#f5f5f5',
  hudCyan: '#7fe7ff', hudAmber: '#ffc857', hudGreen: '#7dff9a', hudRed: '#ff5d5d',
};

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const deg = (r) => (r * 180) / Math.PI;
export const rad = (d) => (d * Math.PI) / 180;
export function angDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export function fmtTime(s) {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${String(ss).padStart(2, '0')}`;
}

// The three sorties. Ring and waypoint positions are world metres:
// map pixel * 4, x east, y south, origin at the map's north-west corner.
export const MISSIONS = [
  {
    id: 'rings',
    name: 'Cincin Langit',
    desc: 'Terbang melewati 8 cincin di atas kepulauan. Jaga kecepatan di atas stall.',
    timeOfDay: 'day',
    fuel: 1.0,
    rings: [
      { x: 2200, y: 1900, alt: 90 },
      { x: 2600, y: 1600, alt: 120 },
      { x: 2900, y: 2100, alt: 100 },
      { x: 2500, y: 2600, alt: 140 },
      { x: 1900, y: 2700, alt: 110 },
      { x: 1500, y: 2200, alt: 90 },
      { x: 1700, y: 1700, alt: 130 },
      { x: 2100, y: 2100, alt: 80 },
    ],
    waypoints: [],
  },
  {
    id: 'landing',
    name: 'Pendaratan 07',
    desc: 'Mendarat di runway 07 Pulau Besar. Gear down, flaps, sentuh pelan di bawah 58 m/s.',
    timeOfDay: 'day',
    fuel: 0.8,
    rings: [],
    waypoints: [],
  },
  {
    id: 'tour',
    name: 'Jelajah Senja',
    desc: 'Kunjungi 3 titik sebelum bahan bakar habis: mercusuar, Gunung Api, kota.',
    timeOfDay: 'dusk',
    fuel: 0.6,
    rings: [],
    waypoints: [
      { x: 3320, y: 3280, alt: 150, label: 'Mercusuar' },
      { x: 3320, y: 1000, alt: 180, label: 'Gunung Api' },
      { x: 2300, y: 2400, alt: 120, label: 'Kota' },
    ],
  },
];
