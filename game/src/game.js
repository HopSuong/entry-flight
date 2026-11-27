// Langit Nusantara — game: state, physics, missions, main loop.
// Fly a prop plane over the islands: rings, a runway landing, a sunset tour.
import { VIEW, PHYS, COL, clamp, lerp, deg, rad, angDiff, fmtTime, MISSIONS } from './config.js';
import { initInput, keys, mouse, down, consumeClick, throttleAxis, pitchAxis, rollAxis } from './input.js';
import { buildWorld, heightAt, RUNWAY } from './world.js';
import { renderGame } from './render.js';
import { AudioEngine } from './audio.js';
import { applyShot } from './shots.js';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = new AudioEngine();
    this.state = 'menu'; // menu | fly | crash | done | paused
    this.menuSel = 0;
    this.missionIdx = 0;
    this.mission = MISSIONS[0];
    this.time = 0;
    this.score = 0;
    this.msg = '';
    this.msgT = 0;
    this.crashReason = '';
    this.plane = null;
    this.rings = [];
    this.waypoints = [];
    this.nextTarget = 0;
    this.stallWarn = false;
    this.last = 0;
    initInput(canvas);
    buildWorld();
    this.reset(0);
    this.state = 'menu';
  }

  planeAt(x, y, alt, heading, speed, throttle) {
    return {
      x, y, alt, heading, speed, throttle,
      pitch: 0, roll: 0, vs: 0,
      fuel: this.mission.fuel, damage: 0,
      gear: false, flaps: false,
    };
  }

  reset(missionIdx) {
    this.missionIdx = missionIdx;
    this.mission = MISSIONS[missionIdx];
    this.time = 0;
    this.score = 0;
    this.nextTarget = 0;
    this.msg = '';
    this.msgT = 0;
    this.crashReason = '';
    this.stallWarn = false;
    this.rings = this.mission.rings.map((r) => ({ ...r, r: 18, passed: false }));
    this.waypoints = this.mission.waypoints.map((w) => ({ ...w, reached: false }));
    const fx = Math.sin(RUNWAY.heading);
    const fy = -Math.cos(RUNWAY.heading);
    if (this.mission.id === 'rings') {
      const h0 = Math.atan2(this.rings[0].x - 2048, -(this.rings[0].y - 2650));
      this.plane = this.planeAt(2048, 2650, 120, h0, 55, 0.7);
    } else if (this.mission.id === 'landing') {
      this.plane = this.planeAt(
        RUNWAY.x - fx * (RUNWAY.len / 2 + 900),
        RUNWAY.y - fy * (RUNWAY.len / 2 + 900),
        95, RUNWAY.heading, 55, 0.35,
      );
      this.plane.gear = true;
      this.plane.flaps = true;
    } else {
      const h0 = Math.atan2(this.waypoints[0].x - 1500, -(this.waypoints[0].y - 2900));
      this.plane = this.planeAt(1500, 2900, 220, h0, 62, 0.7);
    }
    this.state = 'fly';
  }

  headingTo(t) {
    const dx = t.x - this.plane.x;
    const dy = t.y - this.plane.y;
    return Math.atan2(dx, -dy);
  }

  update(dt) {
    const p = this.plane;
    this.time += dt;
    if (this.msgT > 0) this.msgT -= dt;
    const thIn = throttleAxis();
    p.throttle = clamp(p.throttle + thIn * dt * 0.6, 0, 1);
    const rollIn = rollAxis();
    p.roll = clamp(p.roll + rollIn * PHYS.rollRate * dt, -1.1, 1.1);
    p.roll = lerp(p.roll, 0, dt * 0.22);
    const pitchIn = pitchAxis();
    p.pitch = clamp(p.pitch + pitchIn * PHYS.pitchRate * dt, rad(-PHYS.maxDiveDeg), rad(PHYS.maxClimbDeg));
    p.heading += -p.roll * PHYS.turnGain * (p.speed / 40) * dt;
    if (p.heading > Math.PI) p.heading -= Math.PI * 2;
    if (p.heading < -Math.PI) p.heading += Math.PI * 2;
    const thrust = p.throttle * PHYS.maxThrust * (p.fuel > 0 ? 1 : 0);
    const drag = PHYS.drag * p.speed * p.speed + (p.gear ? PHYS.gearDrag : 0) + (p.flaps ? PHYS.flapDrag : 0);
    const accel = thrust - drag - Math.sin(p.pitch) * 9.8 * 0.55;
    p.speed = clamp(p.speed + accel * dt, 0, PHYS.maxSpeed);
    const stall = p.flaps ? PHYS.stallFlaps : PHYS.stallClean;
    let vs = Math.sin(p.pitch) * p.speed;
    this.stallWarn = p.speed < stall && p.alt > 20;
    if (p.speed < stall) vs -= (stall - p.speed) * 0.9;
    p.vs = vs;
    p.alt += vs * dt;
    const fx = Math.sin(p.heading);
    const fy = -Math.cos(p.heading);
    p.x += fx * p.speed * dt;
    p.y += fy * p.speed * dt;
    p.x = clamp(p.x, 60, 4036);
    p.y = clamp(p.y, 60, 4036);
    if (p.fuel > 0) {
      p.fuel = Math.max(0, p.fuel - PHYS.fuelBurn * (0.25 + p.throttle * 0.75) * dt * (this.mission.id === 'tour' ? 1.6 : 1));
    }
    if (p.speed > 90) p.damage = Math.min(100, p.damage + dt * 2);
    if (p.damage >= 100) {
      this.crash('Pesawat rusak parah');
      return;
    }
    if (this.mission.id === 'rings') {
      const r = this.rings[this.nextTarget];
      if (r) {
        const dx = p.x - r.x;
        const dy = p.y - r.y;
        const dz = p.alt - r.alt;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < r.r) {
          r.passed = true;
          this.nextTarget++;
          this.score += 100;
          this.audio.chime();
          this.setMsg(`CINCIN ${this.nextTarget}/${this.rings.length} — +100`);
          if (this.nextTarget >= this.rings.length) this.complete();
        } else if (d < r.r + 8 && this.msgT <= 0) {
          p.damage = Math.min(100, p.damage + 4);
          this.setMsg('Serempet cincin! Damage +4');
        }
      }
    } else if (this.mission.id === 'tour') {
      const w = this.waypoints[this.nextTarget];
      if (w) {
        const dx = p.x - w.x;
        const dy = p.y - w.y;
        const dh = Math.sqrt(dx * dx + dy * dy);
        if (dh < 120 && Math.abs(p.alt - w.alt) < 60) {
          w.reached = true;
          this.nextTarget++;
          this.score += 150;
          this.audio.chime();
          this.setMsg(`${w.label} tercapai — +150`);
          if (this.nextTarget >= this.waypoints.length) this.complete();
        }
      }
    }
    const gh = heightAt(p.x, p.y);
    if (p.alt <= Math.max(gh, 0) + 1.2) {
      if (this.onRunway() && p.vs > -3.5 && p.speed < 58 && p.speed > 18 && p.gear) this.land();
      else this.crash(gh < 0 ? 'Jatuh ke laut' : p.vs < -6 ? 'Mendarat terlalu keras' : 'Menabrak terrain');
    }
    if (p.fuel <= 0 && this.msgT <= 0) this.setMsg('BAHAN BAKAR HABIS — cari runway!');
    this.audio.update(p.throttle, p.speed, this.state === 'fly');
  }

  setMsg(t) {
    this.msg = t;
    this.msgT = 3.5;
  }

  onRunway() {
    const p = this.plane;
    const sh = Math.sin(RUNWAY.heading);
    const ch = Math.cos(RUNWAY.heading);
    const dx = p.x - RUNWAY.x;
    const dy = p.y - RUNWAY.y;
    const along = dx * sh - dy * ch;
    const across = dx * ch + dy * sh;
    return (
      Math.abs(along) < RUNWAY.len / 2 &&
      Math.abs(across) < RUNWAY.w / 2 + 4 &&
      Math.abs(angDiff(p.heading, RUNWAY.heading)) < 0.35
    );
  }

  land() {
    const p = this.plane;
    this.score += 500 + Math.round(p.fuel * 200) + Math.max(0, 120 - Math.round(this.time));
    this.audio.thud();
    this.state = 'done';
    this.setMsg('Mendarat mulus di runway 07!');
  }

  complete() {
    this.score += 200 + Math.round(this.plane.fuel * 150);
    this.audio.chime();
    this.state = 'done';
  }

  crash(reason) {
    this.crashReason = reason;
    this.audio.thud();
    this.state = 'crash';
  }

  handleKeys() {
    if (down('KeyG') && !this._gDown) {
      this.plane.gear = !this.plane.gear;
      this.setMsg(this.plane.gear ? 'GEAR DOWN' : 'GEAR UP');
    }
    this._gDown = down('KeyG');
    if (down('KeyF') && !this._fDown) {
      this.plane.flaps = !this.plane.flaps;
      this.setMsg(this.plane.flaps ? 'FLAPS DOWN' : 'FLAPS UP');
    }
    this._fDown = down('KeyF');
    if (down('KeyP') && !this._pDown) {
      if (this.state === 'fly') this.state = 'paused';
      else if (this.state === 'paused') this.state = 'fly';
    }
    this._pDown = down('KeyP');
    if (down('KeyR') && (this.state === 'crash' || this.state === 'done')) this.reset(this.missionIdx);
    if (down('KeyM') && this.state !== 'menu') this.state = 'menu';
    if (down('KeyN') && this.state === 'done') this.reset((this.missionIdx + 1) % MISSIONS.length);
  }

  loop(t) {
    requestAnimationFrame((tt) => this.loop(tt));
    const dt = Math.min(0.05, Math.max(0.001, (t - this.last) / 1000 || 0.016));
    this.last = t;
    this.audio.ensure();
    if (this.state === 'menu') {
      this.plane.heading += dt * 0.04;
      this.plane.alt = 200;
      if (consumeClick()) {
        const c = (this.menuCards || []).find(
          (cd) => mouse.x >= cd.x && mouse.x <= cd.x + cd.w && mouse.y >= cd.y && mouse.y <= cd.y + cd.h,
        );
        if (c) this.menuSel = c.idx;
        else if (
          this.startBtn &&
          mouse.x >= this.startBtn.x &&
          mouse.x <= this.startBtn.x + this.startBtn.w &&
          mouse.y >= this.startBtn.y &&
          mouse.y <= this.startBtn.y + this.startBtn.h
        ) {
          this.reset(this.menuSel);
        }
      }
      if (down('Enter')) this.reset(this.menuSel);
    } else if (this.state === 'fly') {
      this.handleKeys();
      if (!this.frozen) this.update(dt);
    } else if (this.state === 'paused') {
      this.handleKeys();
    } else {
      this.handleKeys();
    }
    renderGame(this.ctx, this);
  }
}

const canvas = document.getElementById('game');
const game = new Game(canvas);
applyShot(game);
requestAnimationFrame((t) => game.loop(t));
