// Kart physics: a velocity-vector model split into forward and lateral
// parts, so steering, drifting and snow all fall out of one grip number.
// Holding drift through a corner charges a mini-turbo that fires on
// release; leaving the road onto snow bleeds speed; a snowball hit spins
// the kart exactly once.

import { ROAD_HALF, SAMPLES, START_INDEX, nearestSample, pointAt, shortcutDistance, SHORTCUT } from './track.js';

export const RACERS = [
  { name: 'YOU', color: '#ffd23e', trim: '#20304a', skill: 1 },
  { name: 'MIRA', color: '#ff5d73', trim: '#3a1020', skill: 1.0 },
  { name: 'JUNIPER', color: '#3ecf8e', trim: '#0d2b1d', skill: 0.99 },
  { name: 'BORIS', color: '#5d8bff', trim: '#101f3a', skill: 0.985 },
  { name: 'WREN', color: '#c792ff', trim: '#2a1440', skill: 0.975 },
  { name: 'TALO', color: '#ff9f43', trim: '#3a2008', skill: 0.965 },
  { name: 'SABLE', color: '#e8f2ff', trim: '#243447', skill: 0.955 },
  { name: 'PIP', color: '#39d5e8', trim: '#0a2e36', skill: 0.945 },
];

export function createKart(i) {
  // Two-by-two starting grid behind the line, player in slot 4 of 8.
  const row = Math.floor(i / 2), col = i % 2;
  const spot = pointAt(START_INDEX - 16 - row * 17, col === 0 ? -42 : 42);
  return {
    id: i, ...RACERS[i],
    x: spot.x, y: spot.y, angle: spot.angle,
    vx: 0, vy: 0, steerVis: 0,
    sample: START_INDEX - 16 - row * 17, lateral: col === 0 ? -42 : 42,
    progress: -16 - row * 17, lap: 1, lapStart: 0, bestLap: Infinity, lastLap: 0,
    finished: false, finishTime: 0, place: i + 1,
    item: null, itemAge: 0, boost: 0, shield: 0, star: 0, spin: 0,
    driftCharge: 0, drifting: false, offroad: false, onShortcut: false,
    skid: 0, wobble: Math.random() * Math.PI * 2,
  };
}

const MAX_SPEED = 430;      // world px per second on asphalt
const ACCEL = 340;
const REVERSE_MAX = 130;

export function kartSpeed(k) { return Math.hypot(k.vx, k.vy); }

// control: { throttle -1..1, steer -1..1, drift bool }
export function updateKart(k, control, dt, raceTime) {
  const near = nearestSample(k.x, k.y, k.sample);
  const delta = ((near.index - k.sample + SAMPLES * 1.5) % SAMPLES) - SAMPLES / 2;
  k.sample = near.index;
  k.lateral = near.lateral;
  // Progress only ever moves as fast as the kart physically can, so a
  // nearest-sample hop where the track passes near itself (or the
  // shortcut rejoin) can never inflate laps or position.
  const maxDelta = 2.5 + Math.hypot(k.vx, k.vy) * dt / 4.5;
  k.progress += Math.max(-maxDelta, Math.min(maxDelta, delta));
  k.onShortcut = shortcutDistance(k.x, k.y) < SHORTCUT.half;
  k.offroad = near.dist > ROAD_HALF && !k.onShortcut;

  const fx = Math.cos(k.angle), fy = Math.sin(k.angle);
  let fwd = k.vx * fx + k.vy * fy;
  let lat = -k.vx * fy + k.vy * fx;
  const speed = Math.abs(fwd);

  if (k.spin > 0) {
    k.spin -= dt;
    k.angle += dt * Math.PI * 2 * Math.max(0, k.spin); // one full turn, easing out
    fwd *= Math.pow(0.12, dt);
    lat *= Math.pow(0.12, dt);
  } else {
    const steerAuthority = Math.min(1, speed / 130) * (fwd < 0 ? -1 : 1);
    const driftNow = control.drift && speed > 190 && Math.abs(control.steer) > 0.25;
    const turnRate = (driftNow ? 3.1 : 2.25) * steerAuthority;
    k.angle += control.steer * turnRate * dt;
    k.steerVis += (control.steer - k.steerVis) * Math.min(1, dt * 10);

    if (driftNow) {
      k.drifting = true;
      k.driftCharge = Math.min(1.6, k.driftCharge + dt);
    } else {
      if (k.drifting && k.driftCharge > 0.55) {
        k.boost = Math.max(k.boost, 0.45 + k.driftCharge * 0.45); // mini-turbo
      }
      k.drifting = false;
      k.driftCharge = 0;
    }

    const boosting = k.boost > 0 || k.star > 0;
    const cap = boosting ? MAX_SPEED * 1.42
      : k.offroad ? MAX_SPEED * 0.42
      : k.onShortcut ? MAX_SPEED * 0.72
      : MAX_SPEED;
    if (control.throttle > 0) fwd += ACCEL * control.throttle * dt * (fwd < cap ? 1 : 0.15);
    else if (control.throttle < 0) fwd += (fwd > 8 ? -560 : -ACCEL * 0.7) * dt;
    if (boosting) fwd += 620 * dt;
    fwd -= fwd * (k.offroad ? 0.9 : 0.22) * dt;                    // drag / snow
    if (fwd > cap) fwd -= (fwd - cap) * Math.min(1, dt * 1.6);      // soft cap
    fwd = Math.max(-REVERSE_MAX, fwd);

    const grip = k.drifting ? 2.1 : k.offroad ? 5.5 : 9.5;
    lat *= Math.exp(-grip * dt);
  }

  const nfx = Math.cos(k.angle), nfy = Math.sin(k.angle);
  k.vx = nfx * fwd - nfy * lat;
  k.vy = nfy * fwd + nfx * lat;
  k.x += k.vx * dt;
  k.y += k.vy * dt;
  k.skid = k.drifting || Math.abs(lat) > 90 ? Math.min(1, k.skid + dt * 6) : Math.max(0, k.skid - dt * 4);

  k.boost = Math.max(0, k.boost - dt);
  k.shield = Math.max(0, k.shield - dt);
  k.star = Math.max(0, k.star - dt);
  k.itemAge += dt;
  void raceTime;
}

// Soft kart-to-kart contact: push apart and trade a little momentum.
// A star-powered kart shoves rivals into a spin instead.
export function collideKarts(karts, onSpin) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 46 * 46 || d2 === 0) continue;
      const d = Math.sqrt(d2), push = (46 - d) / 2;
      const ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      if (a.star > 0 && b.spin <= 0 && b.shield <= 0) { b.spin = 1; onSpin(b); }
      if (b.star > 0 && a.spin <= 0 && a.shield <= 0) { a.spin = 1; onSpin(a); }
    }
  }
}

export function resetToTrack(k) {
  const spot = pointAt(k.sample, 0);
  k.x = spot.x; k.y = spot.y; k.angle = spot.angle;
  k.vx = 0; k.vy = 0; k.spin = 0;
}
