// Screenshot presets — deterministic scenes via ?shot=takeoff|rings|cruise|landing.
// The game starts directly in the scene, no menu click needed.
import { RUNWAY } from './world.js';

export function applyShot(g) {
  const q = new URLSearchParams(location.search);
  const shot = q.get('shot');
  if (!shot) return false;
  const fx = Math.sin(RUNWAY.heading);
  const fy = -Math.cos(RUNWAY.heading);
  if (shot === 'takeoff') {
    g.reset(1);
    g.plane.x = RUNWAY.x - fx * 160;
    g.plane.y = RUNWAY.y - fy * 160;
    g.plane.alt = 22;
    g.plane.speed = 56;
    g.plane.throttle = 0.9;
    g.plane.heading = RUNWAY.heading;
    g.plane.pitch = 0.12;
    g.plane.gear = true;
    g.plane.flaps = true;
    g.time = 14;
    g.msg = 'LEPAS LANDAS — roda segera naik';
    g.msgT = 5;
  } else if (shot === 'rings') {
    g.reset(0);
    g.rings[0].passed = true;
    g.nextTarget = 1;
    const r = g.rings[1];
    const to = Math.atan2(r.x - 2200, -(r.y - 1900));
    g.plane.x = r.x - Math.sin(to) * 170;
    g.plane.y = r.y + Math.cos(to) * 170;
    // sit 10 m below the ring and 30 m off to the side, so the ring reads
    // clear of the fuselage instead of hiding behind it
    g.plane.x += Math.cos(to) * 30;
    g.plane.y += Math.sin(to) * 30;
    g.plane.alt = r.alt - 10;
    g.plane.speed = 68;
    g.plane.throttle = 0.75;
    g.plane.heading = to;
    g.plane.pitch = 0.02;
    g.time = 42;
    g.score = 100;
    g.msg = 'CINCIN 2/8 — 170 m';
    g.msgT = 5;
  } else if (shot === 'cruise') {
    g.reset(2);
    g.plane.x = 2600;
    g.plane.y = 2900;
    g.plane.alt = 260;
    g.plane.speed = 66;
    g.plane.throttle = 0.7;
    g.plane.heading = g.headingTo(g.waypoints[0]);
    g.plane.pitch = 0.01;
    g.time = 96;
    g.msg = 'MERCUSUAR — 1,2 km';
    g.msgT = 5;
  } else if (shot === 'landing') {
    g.reset(1);
    g.plane.x = RUNWAY.x - fx * 220;
    g.plane.y = RUNWAY.y - fy * 220;
    g.plane.alt = 25;
    g.plane.speed = 52;
    g.plane.throttle = 0.3;
    g.plane.heading = RUNWAY.heading;
    g.plane.pitch = -0.06;
    g.plane.gear = true;
    g.plane.flaps = true;
    g.time = 74;
    g.msg = 'FINAL — runway 07 di depan';
    g.msgT = 5;
  } else {
    return false;
  }
  g.state = 'fly';
  g.shot = shot;
  g.frozen = true; // screenshot mode: render this exact scene, do not simulate on
  window.__shot = shot;
  return true;
}
