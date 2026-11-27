// Render — one job: paint everything the pilot sees. Sky, sun, Mode-7 ground,
// mountains, clouds, rings, the aircraft, and the full HUD, all on the canvas.
import { VIEW, FOCAL, MAP, COL, clamp, lerp, deg, rad, TAU } from './config.js';
import { WORLD, MOUNTAINS, CLOUDS, RUNWAY, LIGHTHOUSE, TOWN_BUILDINGS, project, heightAt } from './world.js';

// Deterministic 2D hash for the grass speckle pass (world-stable texture).
function hash2(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function drawSky(ctx, g, horizonY) {
  const dusk = g.mission.timeOfDay === 'dusk';
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizonY));
  if (dusk) {
    grad.addColorStop(0, COL.skyDuskTop);
    grad.addColorStop(0.55, COL.skyDuskMid);
    grad.addColorStop(1, COL.skyDuskBot);
  } else {
    grad.addColorStop(0, COL.skyDayTop);
    grad.addColorStop(0.6, COL.skyDayMid);
    grad.addColorStop(1, COL.skyDayBot);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.W, Math.max(1, horizonY) + 1);
  ctx.fillStyle = dusk ? COL.skyDuskBot : COL.skyDayBot;
  ctx.fillRect(0, horizonY, VIEW.W, VIEW.H - horizonY);
  // far island ridges sliding with heading (parallax depth at the horizon)
  const layers = [
    { seed: 3, amp: 24, col: 'rgba(96,134,172,0.5)', yOff: 0 },
    { seed: 7, amp: 15, col: 'rgba(126,158,188,0.45)', yOff: 12 },
  ];
  for (const L of layers) {
    ctx.fillStyle = L.col;
    ctx.beginPath();
    ctx.moveTo(-20, horizonY + 2);
    for (let x = -20; x <= VIEW.W + 20; x += 20) {
      const wx = x + g.plane.heading * 900 + L.seed * 137;
      const y = horizonY - L.yOff - (Math.sin(wx * 0.006 + L.seed) * 0.5 + Math.sin(wx * 0.013 + L.seed * 2) * 0.3 + 0.2) * L.amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(VIEW.W + 20, horizonY + 2);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSun(ctx, g, horizonY) {
  const dusk = g.mission.timeOfDay === 'dusk';
  const sx = dusk ? VIEW.W * 0.72 : VIEW.W * 0.78;
  const sy = dusk ? horizonY - 60 : 90;
  const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 130);
  glow.addColorStop(0, dusk ? 'rgba(255,190,90,0.95)' : 'rgba(255,250,220,0.95)');
  glow.addColorStop(0.25, dusk ? 'rgba(255,140,60,0.45)' : 'rgba(255,240,180,0.4)');
  glow.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 140, sy - 140, 280, 280);
  ctx.fillStyle = dusk ? '#ffdf8a' : '#fffbe8';
  ctx.beginPath();
  ctx.arc(sx, sy, dusk ? 34 : 26, 0, TAU);
  ctx.fill();
}

function drawGround(ctx, g, horizonY) {
  const rot = WORLD.rot;
  const rctx = rot.getContext('2d');
  const cam = g.plane;
  const cx = cam.x / MAP.MPP;
  const cy = cam.y / MAP.MPP;
  rctx.setTransform(1, 0, 0, 1, 0, 0);
  rctx.clearRect(0, 0, MAP.PX, MAP.PX);
  rctx.save();
  rctx.translate(MAP.PX / 2, MAP.PX / 2);
  rctx.rotate(-cam.heading);
  rctx.drawImage(WORLD.map, -cx, -cy);
  rctx.restore();
  ctx.fillStyle = '#14608f';
  ctx.fillRect(0, horizonY, VIEW.W, VIEW.H - horizonY);
  const alt = Math.max(1.5, cam.alt);
  for (let y = Math.max(0, Math.ceil(horizonY)) + 1; y < VIEW.H; y += 2) {
    const p = y - horizonY;
    const d = (alt * FOCAL) / p;
    if (d > 2600) continue;
    const halfW = (d * (VIEW.W / 2)) / FOCAL / MAP.MPP;
    const sy = MAP.PX / 2 - d / MAP.MPP;
    if (sy < -2 || sy > MAP.PX) continue;
    ctx.drawImage(rot, MAP.PX / 2 - halfW, sy, halfW * 2, 1, 0, y, VIEW.W, 2);
    // relief shading: a slope rising away from the pilot catches the sun
    const sh = Math.sin(cam.heading);
    const ch = Math.cos(cam.heading);
    const hNear = heightAt(cam.x + sh * d, cam.y - ch * d);
    const d2 = (alt * FOCAL) / Math.max(2, p + 2);
    const hFar = heightAt(cam.x + sh * d2, cam.y - ch * d2);
    const slope = (hFar - hNear) / Math.max(1, d2 - d);
    const k = Math.max(-0.14, Math.min(0.14, slope * 1.2));
    if (k > 0.01) {
      ctx.fillStyle = `rgba(255,255,235,${k.toFixed(3)})`;
      ctx.fillRect(0, y, VIEW.W, 2);
    } else if (k < -0.01) {
      ctx.fillStyle = `rgba(0,20,40,${(-k).toFixed(3)})`;
      ctx.fillRect(0, y, VIEW.W, 2);
    }
  }
  const hz = ctx.createLinearGradient(0, horizonY, 0, VIEW.H);
  hz.addColorStop(0, 'rgba(210,230,245,0.55)');
  hz.addColorStop(0.25, 'rgba(210,230,245,0.12)');
  hz.addColorStop(1, 'rgba(210,230,245,0)');
  ctx.fillStyle = hz;
  ctx.fillRect(0, horizonY, VIEW.W, VIEW.H - horizonY);
  // grass detail: world-stable speckles on near land so the grass is not a flat blur
  const sh2 = Math.sin(cam.heading);
  const ch2 = Math.cos(cam.heading);
  for (let y = Math.max(0, Math.ceil(horizonY)) + 1; y < VIEW.H; y += 2) {
    const p = y - horizonY;
    const d = (alt * FOCAL) / p;
    if (d > 500 || d < 4) continue;
    const cxw = cam.x + sh2 * d;
    const cyw = cam.y - ch2 * d;
    if (heightAt(cxw, cyw) <= 0) continue;
    const spanM = (d * (VIEW.W / 2)) / FOCAL;
    const nSpk = d < 150 ? 40 : d < 350 ? 26 : 14;
    const rowIdx = Math.floor(d);
    for (let k = 0; k < nSpk; k++) {
      const offM = (hash2(rowIdx, k) - 0.5) * 2 * spanM;
      const sx = 640 + (offM / d) * FOCAL;
      if (sx < 0 || sx > VIEW.W) continue;
      const wx = cxw + offM * ch2;
      const wy = cyw + offM * sh2;
      const cell = hash2(Math.floor(wx / 3), Math.floor(wy / 3));
      if (cell > 0.6) continue;
      ctx.fillStyle = cell < 0.3 ? 'rgba(28,88,40,0.28)' : 'rgba(178,218,128,0.24)';
      ctx.fillRect(sx, y, 2, 2);
    }
  }
}

function drawMountains(ctx, g, horizonY) {
  for (const m of MOUNTAINS) {
    const baseAlt = heightAt(m.x, m.y);
    const base = project(g.plane, m.x, m.y, baseAlt, horizonY, FOCAL);
    const peak = project(g.plane, m.x, m.y, baseAlt + m.h, horizonY, FOCAL);
    if (!base || !peak || base.fwd < 30) continue;
    const halfW = m.r * base.s;
    if (halfW < 4) continue;
    // Ground the foot: a far peak whose base sits above eye level must rise
    // from the horizon, never float in the sky.
    const by = Math.max(base.y, horizonY + 2);
    // soft shadow on the ground at the foot
    ctx.fillStyle = 'rgba(10,30,50,0.16)';
    ctx.beginPath();
    ctx.ellipse(base.x, by, halfW * 0.55, Math.max(2, halfW * 0.09), 0, 0, TAU);
    ctx.fill();
    // sunlit face (left) and shaded face (right) — a cone, not a triangle
    ctx.fillStyle = '#7d9bb5';
    ctx.beginPath();
    ctx.moveTo(base.x - halfW, by);
    ctx.lineTo(peak.x, peak.y);
    ctx.lineTo(base.x, by);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#465e70';
    ctx.beginPath();
    ctx.moveTo(base.x + halfW, by);
    ctx.lineTo(peak.x, peak.y);
    ctx.lineTo(base.x, by);
    ctx.closePath();
    ctx.fill();
    // snow cap, two faces
    const capY = peak.y + (by - peak.y) * 0.3;
    const capW = halfW * 0.3;
    ctx.fillStyle = '#eef4f8';
    ctx.beginPath();
    ctx.moveTo(peak.x - capW, capY);
    ctx.lineTo(peak.x, peak.y);
    ctx.lineTo(peak.x, capY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c3d2dd';
    ctx.beginPath();
    ctx.moveTo(peak.x + capW, capY);
    ctx.lineTo(peak.x, peak.y);
    ctx.lineTo(peak.x, capY);
    ctx.closePath();
    ctx.fill();
  }
}

function drawClouds(ctx, g, horizonY) {
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  for (const c of CLOUDS) {
    const p = project(g.plane, c.x, c.y, c.alt, horizonY, FOCAL);
    if (!p || p.fwd < 60 || p.fwd > 4200) continue;
    const s = c.s * p.s;
    if (s < 3) continue;
    ctx.beginPath();
    ctx.ellipse(p.x - s * 0.5, p.y, s * 0.55, s * 0.28, 0, 0, TAU);
    ctx.ellipse(p.x + s * 0.4, p.y + s * 0.05, s * 0.6, s * 0.3, 0, 0, TAU);
    ctx.ellipse(p.x, p.y - s * 0.18, s * 0.5, s * 0.3, 0, 0, TAU);
    ctx.fill();
  }
}

function drawSunGlint(ctx, g, horizonY) {
  const sx = g.mission.timeOfDay === 'dusk' ? VIEW.W * 0.72 : VIEW.W * 0.78;
  const sh = Math.sin(g.plane.heading);
  const ch = Math.cos(g.plane.heading);
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    const y = horizonY + 8 + t * t * (VIEW.H - horizonY - 8);
    if (y <= horizonY + 4) continue;
    const w = 30 + t * 260;
    const wob = Math.sin(g.time * 1.3 + i * 2.7) * 14;
    // glint only on water: check the ground under the streak's centre
    const dd = Math.max(1.5, g.plane.alt) * FOCAL / (y - horizonY);
    const rr = (sx + wob - 640) / FOCAL * dd;
    const wx = g.plane.x + sh * dd + ch * rr;
    const wy = g.plane.y - ch * dd + sh * rr;
    if (heightAt(wx, wy) >= 0) continue;
    const a = 0.16 * (1 - t) * (g.mission.timeOfDay === 'dusk' ? 1.5 : 1);
    ctx.fillStyle = `rgba(255,220,150,${a.toFixed(3)})`;
    ctx.fillRect(sx - w / 2 + wob, y, w, 2.5);
  }
}

function drawCloudShadows(ctx, g, horizonY) {
  for (const c of CLOUDS) {
    const pt = project(g.plane, c.x, c.y, heightAt(c.x, c.y), horizonY, FOCAL);
    // keep shadows on the ground, well below the horizon — never floating blobs in the sky
    if (!pt || pt.fwd < 60 || pt.y < horizonY + 10) continue;
    const s = Math.max(3, c.s * pt.s * 1.4);
    ctx.fillStyle = 'rgba(10,30,50,0.08)';
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, s, s * 0.3, 0, 0, TAU);
    ctx.fill();
  }
}

function drawLighthouse(ctx, g, horizonY) {
  const L = LIGHTHOUSE;
  const base = project(g.plane, L.x, L.y, heightAt(L.x, L.y), horizonY, FOCAL);
  const top = project(g.plane, L.x, L.y, L.h, horizonY, FOCAL);
  if (!base || !top || base.fwd < 30) return;
  const w = Math.max(2, 6 * base.s);
  const tx = top.x;
  const ty = top.y;
  // tower: pale face + red face, tapering to the lamp
  ctx.fillStyle = '#f2ede0';
  ctx.beginPath();
  ctx.moveTo(base.x - w / 2, base.y);
  ctx.lineTo(tx - w * 0.28, ty);
  ctx.lineTo(base.x, base.y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.moveTo(base.x + w / 2, base.y);
  ctx.lineTo(tx + w * 0.28, ty);
  ctx.lineTo(base.x, base.y);
  ctx.closePath();
  ctx.fill();
  // lamp
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(tx, ty - 2, Math.max(2, w * 0.35), 0, TAU);
  ctx.fill();
  // sweeping light beam at dusk
  if (g.mission.timeOfDay === 'dusk') {
    const ba = g.time * 0.5;
    const ep = project(g.plane, L.x + Math.cos(ba) * 500, L.y + Math.sin(ba) * 500, L.h, horizonY, FOCAL);
    if (ep) {
      const beam = ctx.createLinearGradient(tx, ty, ep.x, ep.y);
      beam.addColorStop(0, 'rgba(255,233,168,0.45)');
      beam.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(tx, ty - 4);
      ctx.lineTo(ep.x, ep.y - 14);
      ctx.lineTo(ep.x, ep.y + 14);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawTown(ctx, g, horizonY) {
  for (const b of TOWN_BUILDINGS) {
    const base = project(g.plane, b.x, b.y, heightAt(b.x, b.y), horizonY, FOCAL);
    const top = project(g.plane, b.x, b.y, b.h, horizonY, FOCAL);
    if (!base || !top || base.fwd < 30) continue;
    const w = Math.max(1.5, b.w * base.s);
    const hgt = base.y - top.y;
    if (hgt < 2) continue;
    // front face
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(base.x - w / 2, top.y, w, hgt);
    // shaded side face
    ctx.fillStyle = '#b3a184';
    ctx.beginPath();
    ctx.moveTo(base.x + w / 2, top.y);
    ctx.lineTo(base.x + w / 2 + w * 0.3, top.y - w * 0.28);
    ctx.lineTo(base.x + w / 2 + w * 0.3, base.y - w * 0.28);
    ctx.lineTo(base.x + w / 2, base.y);
    ctx.closePath();
    ctx.fill();
    // terracotta roof
    ctx.fillStyle = '#a8542f';
    ctx.beginPath();
    ctx.moveTo(base.x - w / 2, top.y);
    ctx.lineTo(base.x - w / 2 + w * 0.3, top.y - w * 0.28);
    ctx.lineTo(base.x + w / 2 + w * 0.3, top.y - w * 0.28);
    ctx.lineTo(base.x + w / 2, top.y);
    ctx.closePath();
    ctx.fill();
  }
}

// Project a convex world polygon to the screen, clipping it against the
// near plane (fwd >= 2) so a runway the camera is already over still draws.
function projectClipped(cam, pts, horizonY, focal) {
  const sh = Math.sin(cam.heading);
  const ch = Math.cos(cam.heading);
  let poly = pts.map(([x, y, alt]) => {
    const dx = x - cam.x;
    const dy = y - cam.y;
    return { f: dx * sh - dy * ch, r: dx * ch + dy * sh, u: alt - cam.alt };
  });
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const aIn = a.f >= 2;
    const bIn = b.f >= 2;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (2 - a.f) / (b.f - a.f);
      out.push({ f: 2, r: a.r + (b.r - a.r) * t, u: a.u + (b.u - a.u) * t });
    }
  }
  poly = out;
  if (poly.length < 3) return null;
  return poly.map((p) => ({ x: 640 + (p.r / p.f) * focal, y: horizonY - (p.u / p.f) * focal, s: focal / p.f }));
}

// Runway 07 as a vector object: asphalt quad, centreline dashes, threshold
// bars and the 07 number — crisp at any distance, unlike the painted strip.
function drawRunway(ctx, g, horizonY) {
  const R = RUNWAY;
  const sh = Math.sin(R.heading);
  const ch = Math.cos(R.heading);
  const A = 12; // plateau altitude
  const quad = projectClipped(g.plane, [
    [R.x - sh * 200 - ch * 13, R.y + ch * 200 - sh * 13, A],
    [R.x + sh * 200 - ch * 13, R.y - ch * 200 - sh * 13, A],
    [R.x + sh * 200 + ch * 13, R.y - ch * 200 + sh * 13, A],
    [R.x - sh * 200 + ch * 13, R.y + ch * 200 + sh * 13, A],
  ], horizonY, FOCAL);
  if (!quad) return;
  ctx.fillStyle = '#3c3f45';
  ctx.beginPath();
  ctx.moveTo(quad[0].x, quad[0].y);
  for (let i = 1; i < quad.length; i++) ctx.lineTo(quad[i].x, quad[i].y);
  ctx.closePath();
  ctx.fill();
  // centreline dashes: every 20 m, 8 m long
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineCap = 'butt';
  for (let s = -180; s <= 180; s += 20) {
    const a = project(g.plane, R.x + sh * s, R.y - ch * s, A, horizonY, FOCAL);
    const b = project(g.plane, R.x + sh * (s + 8), R.y - ch * (s + 8), A, horizonY, FOCAL);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, 1.2 * ((a.s + b.s) / 2));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // threshold bars at both ends
  for (const s0 of [-196, 196]) {
    for (let o = -9; o <= 9; o += 4.5) {
      const a = project(g.plane, R.x + sh * s0 - ch * o, R.y - ch * s0 - sh * o, A, horizonY, FOCAL);
      const b = project(g.plane, R.x + sh * s0 - ch * (o + 2.5), R.y - ch * s0 - sh * (o + 2.5), A, horizonY, FOCAL);
      if (!a || !b) continue;
      ctx.lineWidth = Math.max(1, 1.5 * ((a.s + b.s) / 2));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  // the 07 number at the approach threshold, digits pointing down the runway
  const n = project(g.plane, R.x - sh * 180, R.y + ch * 180, A, horizonY, FOCAL);
  const nFar = project(g.plane, R.x - sh * 130, R.y + ch * 130, A, horizonY, FOCAL);
  if (n && nFar) {
    const ang = Math.atan2(nFar.y - n.y, nFar.x - n.x);
    ctx.save();
    ctx.translate(n.x, n.y);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillStyle = '#f5f5f5';
    ctx.font = `bold ${Math.min(48, Math.max(9, Math.round(9 * n.s)))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('07', 0, 0);
    ctx.restore();
  }
}

export function renderGame(ctx, g) {
  const horizonY = VIEW.H * 0.5 + g.plane.pitch * FOCAL;
  ctx.fillStyle = g.mission.timeOfDay === 'dusk' ? COL.skyDuskMid : COL.skyDayMid;
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  ctx.save();
  ctx.translate(VIEW.W / 2, VIEW.H / 2);
  ctx.rotate(-g.plane.roll * 0.85);
  ctx.translate(-VIEW.W / 2, -VIEW.H / 2);
  drawSky(ctx, g, horizonY);
  drawSun(ctx, g, horizonY);
  drawGround(ctx, g, horizonY);
  drawSunGlint(ctx, g, horizonY);
  drawCloudShadows(ctx, g, horizonY);
  drawClouds(ctx, g, horizonY);
  drawMountains(ctx, g, horizonY);
  drawLighthouse(ctx, g, horizonY);
  drawTown(ctx, g, horizonY);
  drawRunway(ctx, g, horizonY);
  drawRings(ctx, g, horizonY);
  drawWaypoints(ctx, g, horizonY);
  ctx.restore();
  drawPlane(ctx, g);
  drawHUD(ctx, g);
  if (g.state === 'menu') drawMenu(ctx, g);
  else if (g.state === 'crash') drawEnd(ctx, g, 'TERJATUH', g.crashReason, '#ff5d5d');
  else if (g.state === 'done') drawEnd(ctx, g, 'MISI SELESAI', 'Penerbangan yang bagus, Kapten.', '#7dff9a');
  else if (g.state === 'paused') drawPaused(ctx, g);
}

function drawRings(ctx, g, horizonY) {
  g.rings.forEach((r, i) => {
    const p = project(g.plane, r.x, r.y, r.alt, horizonY, FOCAL);
    if (!p) return;
    const radPx = Math.max(3, r.r * p.s);
    const isNext = i === g.nextTarget && !r.passed;
    // The ring faces the leg that leads into it, so a head-on approach sees a full circle.
    const prv = g.rings[Math.max(i - 1, 0)];
    const seg = i === 0 ? g.rings[1] : g.rings[i];
    let nx = seg.x - prv.x;
    let ny = seg.y - prv.y;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const vx = r.x - g.plane.x;
    const vy = r.y - g.plane.y;
    const vl = Math.hypot(vx, vy) || 1;
    const squash = Math.max(0.22, Math.abs((vx * nx + vy * ny) / vl));
    const ry = radPx * squash;
    ctx.save();
    ctx.globalAlpha = r.passed ? 0.25 : isNext ? 1 : 0.55;
    ctx.lineWidth = isNext ? 7 : 4;
    ctx.strokeStyle = isNext ? '#ffc857' : '#7fe7ff';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radPx, ry, 0, 0, TAU);
    ctx.stroke();
    // torus highlight: bright arc across the top rim
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radPx * 0.8, ry * 0.8, 0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -g.time * 30;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radPx, ry, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    if (isNext) {
      ctx.fillStyle = '#ffc857';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`RING ${i + 1}/${g.rings.length} — ${Math.round(p.fwd)} m`, p.x, p.y - radPx - 12);
    }
    ctx.restore();
  });
}

function drawWaypoints(ctx, g, horizonY) {
  g.waypoints.forEach((w, i) => {
    const p = project(g.plane, w.x, w.y, w.alt, horizonY, FOCAL);
    if (!p) return;
    const isNext = i === g.nextTarget && !w.reached;
    const s = Math.max(5, 14 * p.s);
    ctx.save();
    ctx.globalAlpha = w.reached ? 0.3 : isNext ? 1 : 0.6;
    ctx.strokeStyle = isNext ? '#ffc857' : '#7fe7ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s);
    ctx.lineTo(p.x + s, p.y);
    ctx.lineTo(p.x, p.y + s);
    ctx.lineTo(p.x - s, p.y);
    ctx.closePath();
    ctx.stroke();
    if (isNext) {
      ctx.fillStyle = '#ffc857';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${w.label} — ${Math.round(p.fwd / 100) / 10} km`, p.x, p.y - s - 12);
    }
    ctx.restore();
  });
}

function drawPlane(ctx, g) {
  const p = g.plane;
  const cx = VIEW.W / 2;
  const cy = VIEW.H * 0.56 + p.pitch * 120;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 1.15);
  // soft drop shadow under the aircraft (depth cue against the sky)
  ctx.save();
  ctx.translate(14, 30);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 22, 58, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-16, -4); ctx.lineTo(-170, 18); ctx.lineTo(-170, 38); ctx.lineTo(-16, 24); ctx.closePath();
  ctx.moveTo(16, -4); ctx.lineTo(170, 18); ctx.lineTo(170, 38); ctx.lineTo(16, 24); ctx.closePath();
  ctx.fill();
  ctx.restore();
  // main wings
  ctx.fillStyle = '#ddd6c2';
  ctx.beginPath();
  ctx.moveTo(-16, -4); ctx.lineTo(-170, 18); ctx.lineTo(-170, 38); ctx.lineTo(-16, 24); ctx.closePath();
  ctx.moveTo(16, -4); ctx.lineTo(170, 18); ctx.lineTo(170, 38); ctx.lineTo(16, 24); ctx.closePath();
  ctx.fill();
  // wing tips, teal
  ctx.fillStyle = '#0e7a6b';
  ctx.fillRect(-170, 18, 14, 20);
  ctx.fillRect(156, 18, 14, 20);
  // horizontal stabilisers
  ctx.fillStyle = '#cfc8b2';
  ctx.beginPath();
  ctx.moveTo(-10, 50); ctx.lineTo(-66, 64); ctx.lineTo(-66, 76); ctx.lineTo(-10, 66); ctx.closePath();
  ctx.moveTo(10, 50); ctx.lineTo(66, 64); ctx.lineTo(66, 76); ctx.lineTo(10, 66); ctx.closePath();
  ctx.fill();
  // vertical fin
  ctx.fillStyle = '#0e7a6b';
  ctx.beginPath();
  ctx.moveTo(-9, -26); ctx.lineTo(0, -74); ctx.lineTo(9, -26); ctx.closePath();
  ctx.fill();
  // fuselage
  ctx.fillStyle = '#f2ede0';
  ctx.beginPath();
  ctx.moveTo(-20, -30);
  ctx.quadraticCurveTo(0, -46, 20, -30);
  ctx.lineTo(17, 56);
  ctx.quadraticCurveTo(0, 68, -17, 56);
  ctx.closePath();
  ctx.fill();
  // teal cheatline (cockpit windows face forward, unseen from behind)
  ctx.fillStyle = '#0e7a6b';
  ctx.fillRect(-19, 6, 38, 11);
  // spinning prop disc at the nose
  ctx.fillStyle = 'rgba(200,220,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, -46, 26, 6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2;
  const pa = g.time * 22;
  ctx.beginPath();
  ctx.moveTo(-24 * Math.cos(pa), -46 - 5 * Math.sin(pa));
  ctx.lineTo(24 * Math.cos(pa), -46 + 5 * Math.sin(pa));
  ctx.stroke();
  // exhaust glow at high throttle
  if (p.throttle > 0.6) {
    const eg = ctx.createRadialGradient(0, 66, 2, 0, 66, 18);
    eg.addColorStop(0, 'rgba(255,170,60,0.8)');
    eg.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(0, 66, 18, 0, TAU);
    ctx.fill();
  }
  // nav lights
  const blink = Math.sin(g.time * 6) > 0;
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath(); ctx.arc(-170, 28, 4, 0, TAU); ctx.fill();
  ctx.fillStyle = '#37e07a';
  ctx.beginPath(); ctx.arc(170, 28, 4, 0, TAU); ctx.fill();
  if (blink) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, 62, 3, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(4,20,34,0.55)';
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(127,231,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  rr(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.02) {
    rr(ctx, x, y, Math.max(6, w * clamp(frac, 0, 1)), h, 4);
    ctx.fill();
  }
}

function drawHUD(ctx, g) {
  const p = g.plane;
  const kmh = Math.round(p.speed * 3.6);
  ctx.textAlign = 'left';
  // speed + throttle, left
  panel(ctx, 24, 24, 190, 132);
  ctx.fillStyle = COL.hudCyan;
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('KECEPATAN', 38, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(String(kmh), 38, 90);
  ctx.fillStyle = COL.hudCyan;
  ctx.font = '13px sans-serif';
  ctx.fillText('km/h', 140, 88);
  ctx.fillStyle = COL.hudCyan;
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('THR', 38, 122);
  bar(ctx, 82, 112, 112, 12, p.throttle, COL.hudAmber);
  // altitude + vertical speed, right
  panel(ctx, VIEW.W - 214, 24, 190, 132);
  ctx.fillStyle = COL.hudCyan;
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('KETINGGIAN', VIEW.W - 200, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(String(Math.round(p.alt)), VIEW.W - 200, 90);
  ctx.fillStyle = COL.hudCyan;
  ctx.font = '13px sans-serif';
  ctx.fillText('m', VIEW.W - 84, 88);
  ctx.fillStyle = COL.hudCyan;
  ctx.font = 'bold 12px sans-serif';
  const vsTxt = `${p.vs >= 0 ? '+' : ''}${p.vs.toFixed(1)} m/s`;
  ctx.fillText(`VSI ${vsTxt}`, VIEW.W - 200, 122);
  // compass tape, top centre
  panel(ctx, VIEW.W / 2 - 230, 24, 460, 46);
  ctx.save();
  rr(ctx, VIEW.W / 2 - 230, 24, 460, 46, 10);
  ctx.clip();
  const hdg = ((deg(p.heading) % 360) + 360) % 360;
  const labels = { 0: 'U', 45: 'TL', 90: 'T', 135: 'TG', 180: 'S', 225: 'BD', 270: 'B', 315: 'BL' };
  for (let a = Math.floor((hdg - 60) / 5) * 5; a <= hdg + 60; a += 5) {
    const an = ((a % 360) + 360) % 360;
    const dx = (VIEW.W / 2) + (an - hdg) * 3.4;
    const major = an % 45 === 0;
    ctx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(dx, 58);
    ctx.lineTo(dx, major ? 40 : 48);
    ctx.stroke();
    if (major) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(labels[an] || String(an), dx, 36);
    }
  }
  ctx.restore();
  ctx.fillStyle = COL.hudAmber;
  ctx.beginPath();
  ctx.moveTo(VIEW.W / 2 - 7, 70);
  ctx.lineTo(VIEW.W / 2 + 7, 70);
  ctx.lineTo(VIEW.W / 2, 80);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, VIEW.W / 2, 96);
  // attitude ball under the compass
  const ax = VIEW.W / 2;
  const ay = 168;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, 42, 0, TAU);
  ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-p.roll);
  ctx.translate(0, p.pitch * 130);
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(-50, -60, 100, 60);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(-50, 0, 100, 60);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-50, -1, 100, 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ax, ay, 42, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#ffc857';
  ctx.fillRect(ax - 14, ay - 2, 28, 4);
  // fuel, damage, gear, flaps — bottom left
  panel(ctx, 24, VIEW.H - 132, 300, 108);
  ctx.fillStyle = COL.hudCyan;
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FUEL', 38, VIEW.H - 106);
  bar(ctx, 92, VIEW.H - 116, 200, 12, p.fuel, p.fuel > 0.25 ? COL.hudGreen : COL.hudRed);
  ctx.fillText('DMG', 38, VIEW.H - 80);
  bar(ctx, 92, VIEW.H - 90, 200, 12, p.damage / 100, COL.hudRed);
  ctx.fillStyle = p.gear ? COL.hudGreen : 'rgba(255,255,255,0.5)';
  ctx.fillText(p.gear ? '● GEAR DOWN' : '○ GEAR UP', 38, VIEW.H - 50);
  ctx.fillStyle = p.flaps ? COL.hudGreen : 'rgba(255,255,255,0.5)';
  ctx.fillText(p.flaps ? '● FLAPS DOWN' : '○ FLAPS UP', 170, VIEW.H - 50);
  // mission + score + time, top right below alt panel
  panel(ctx, VIEW.W - 324, 172, 300, 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(g.mission.name.toUpperCase(), VIEW.W - 310, 196);
  ctx.fillStyle = COL.hudAmber;
  ctx.font = '13px sans-serif';
  ctx.fillText(`SKOR ${g.score}   •   ${fmtTime(g.time)}`, VIEW.W - 310, 218);
  // objective + messages, bottom centre
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(objectiveText(g), VIEW.W / 2, VIEW.H - 44);
  if (g.msgT > 0) {
    ctx.fillStyle = COL.hudAmber;
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(g.msg, VIEW.W / 2, VIEW.H - 18);
  }
  if (g.stallWarn && g.state === 'fly') {
    ctx.fillStyle = Math.sin(g.time * 10) > 0 ? COL.hudRed : '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('STALL — TURUNKAN HIDUNG, TAMBAH THROTTLE', VIEW.W / 2, 260);
  }
  // controls hint, bottom right
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('W/S throttle · ←/→ belok · ↑/↓ naik-turun · G gear · F flaps · P jeda', VIEW.W - 24, VIEW.H - 18);
}

function objectiveText(g) {
  if (g.mission.id === 'rings') return `Cincin ${g.nextTarget}/${g.rings.length} — terbang lewat tengah cincin kuning`;
  if (g.mission.id === 'landing') return 'Mendarat di runway 07 — gear down, kecepatan di bawah 210 km/h';
  const w = g.waypoints[g.nextTarget];
  return w ? `Tujuan: ${w.label} — ${g.nextTarget}/${g.waypoints.length}` : 'Jelajah selesai';
}

function drawMenu(ctx, g) {
  ctx.fillStyle = 'rgba(4,16,30,0.5)';
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('LANGIT NUSANTARA', VIEW.W / 2, 170);
  ctx.fillStyle = COL.hudAmber;
  ctx.font = '20px sans-serif';
  ctx.fillText('Terbang di atas kepulauan — tiga misi, satu pesawat', VIEW.W / 2, 206);
  const cards = [];
  const cw = 320;
  const ch = 150;
  const gap = 24;
  const x0 = (VIEW.W - (cw * 3 + gap * 2)) / 2;
  g.mission && g.missionIdx !== undefined && MISSIONS.forEach((m, i) => {
    const x = x0 + i * (cw + gap);
    const y = 280;
    cards.push({ x, y, w: cw, h: ch, idx: i });
    ctx.fillStyle = g.menuSel === i ? 'rgba(255,200,87,0.22)' : 'rgba(4,20,34,0.65)';
    rr(ctx, x, y, cw, ch, 12);
    ctx.fill();
    ctx.strokeStyle = g.menuSel === i ? COL.hudAmber : 'rgba(127,231,255,0.4)';
    ctx.lineWidth = g.menuSel === i ? 3 : 1;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(m.name.toUpperCase(), x + cw / 2, y + 44);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '14px sans-serif';
    wrapText(ctx, m.desc, x + cw / 2, y + 74, cw - 36, 20);
  });
  g.menuCards = cards;
  const bx = VIEW.W / 2 - 140;
  const by = 490;
  g.startBtn = { x: bx, y: by, w: 280, h: 58 };
  ctx.fillStyle = '#ffc857';
  rr(ctx, bx, by, 280, 58, 12);
  ctx.fill();
  ctx.fillStyle = '#1c2b39';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('TERBANG', VIEW.W / 2, by + 38);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '15px sans-serif';
  ctx.fillText('Klik misi, lalu TERBANG — atau tekan Enter', VIEW.W / 2, 600);
  ctx.fillText('W/S throttle · ←/→ belok · ↑/↓ naik-turun · G gear · F flaps · P jeda', VIEW.W / 2, 630);
  ctx.fillText('Suara: mesin & angin (WebAudio, tanpa file eksternal)', VIEW.W / 2, 660);
}

function wrapText(ctx, text, cx, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, cx, yy);
      line = w;
      yy += lh;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, cx, yy);
}

function drawEnd(ctx, g, title, sub, color) {
  ctx.fillStyle = 'rgba(6,10,16,0.6)';
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(title, VIEW.W / 2, 300);
  ctx.fillStyle = '#ffffff';
  ctx.font = '22px sans-serif';
  ctx.fillText(sub, VIEW.W / 2, 350);
  ctx.font = '18px sans-serif';
  ctx.fillText(`Waktu ${fmtTime(g.time)}   •   Skor ${g.score}   •   Bahan bakar ${Math.round(g.plane.fuel * 100)}%   •   Damage ${Math.round(g.plane.damage)}%`, VIEW.W / 2, 410);
  ctx.fillStyle = COL.hudAmber;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(g.state === 'done' ? 'N — misi berikutnya   •   R — ulangi   •   M — menu' : 'R — ulangi   •   M — menu', VIEW.W / 2, 470);
}

function drawPaused(ctx, g) {
  ctx.fillStyle = 'rgba(6,10,16,0.55)';
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('JEDA', VIEW.W / 2, VIEW.H / 2);
  ctx.fillStyle = COL.hudAmber;
  ctx.font = '18px sans-serif';
  ctx.fillText('P — lanjut   •   M — menu', VIEW.W / 2, VIEW.H / 2 + 44);
}
