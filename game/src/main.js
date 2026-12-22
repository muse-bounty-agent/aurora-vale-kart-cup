// Aurora Vale Kart Cup — race director. Owns the state machine (title,
// countdown, racing, results), keyboard/mouse/touch input, lap and
// position bookkeeping, crate and boost-pad pickups, particles, the
// follow camera, and the deterministic ?shot= scenes the screenshots are
// taken from (each plays the real rules forward under an autopilot).

import { BOOST_PADS, CRATE_ROWS, SAMPLES, START_INDEX, TOTAL_LAPS, pointAt } from './track.js';
import { collideKarts, createKart, kartSpeed, resetToTrack, updateKart } from './kart.js';
import { aiControl } from './ai.js';
import { grantItem, updateProjectiles, useItem } from './items.js';
import { drawCenterMessage, drawCrates, drawGround, drawHud, drawKart, drawParticles, drawProjectiles, drawResults, drawScenery, drawTitle, drawTrack } from './render.js';
import { engineSound, initAudio, sfx, toggleMute } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const state = {
  phase: 'title', // title | countdown | racing | results
  karts: [], projectiles: [], particles: [],
  raceTime: 0, countdown: 0, message: '', messageUntil: 0,
  cam: { x: 600, y: 1100, zoom: 0.92 },
  paused: false, shake: 0,
};

function resetRace() {
  state.karts = Array.from({ length: 8 }, (_, i) => createKart(i));
  // Player starts 4th on the grid: swap slots so rivals fill the front.
  const order = [3, 0, 1, 2, 4, 5, 6, 7];
  const spots = state.karts.map((k) => ({ x: k.x, y: k.y, angle: k.angle, sample: k.sample, progress: k.progress }));
  order.forEach((slot, i) => Object.assign(state.karts[i], spots[slot]));
  state.projectiles = [];
  state.particles = [];
  state.raceTime = 0;
  state.message = '';
  for (const row of CRATE_ROWS) for (const crate of row.crates) crate.taken = 0;
  updatePlaces();
  snapCamera();
}

function snapCamera() {
  const p = state.karts[0];
  state.cam.x = p.x; state.cam.y = p.y;
}

function updatePlaces() {
  const ranked = [...state.karts].sort((a, b) =>
    (b.finished - a.finished) || (a.finishTime - b.finishTime) || (b.progress - a.progress));
  ranked.forEach((k, i) => { k.place = i + 1; });
}

function announce(text, seconds = 1.6) {
  state.message = text;
  state.messageUntil = state.raceTime + seconds;
  statusEl.textContent = text;
}

function burst(x, y, color, count = 16, speed = 190) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0.55 + Math.random() * 0.5, maxLife: 1.05,
      size: 3 + Math.random() * 5, color,
    });
  }
}

// ---- input ---------------------------------------------------------------
const keys = new Set();
const pointer = { down: false, x: 0, y: 0, steerHold: false };
let itemQueued = false;

window.addEventListener('keydown', (e) => {
  initAudio();
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  if (key === ' ' && !keys.has(' ')) itemQueued = true;
  keys.add(key);
  if (key === 'enter') advance();
  if (key === 'm') announce(toggleMute() ? 'SOUND OFF' : 'SOUND ON', 0.9);
  if (key === 'p' || key === 'escape') {
    if (state.phase === 'racing') state.paused = !state.paused;
  }
  if (key === 'r' && state.phase === 'racing') resetToTrack(state.karts[0]);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  pointer.down = true; pointer.x = e.clientX; pointer.y = e.clientY;
  pointer.steerHold = e.pointerType !== 'touch' || e.clientX > W * 0.35;
  if (state.phase === 'title' || state.phase === 'results') advance();
  else if (e.pointerType === 'mouse') itemQueued = true;
});
canvas.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; });
window.addEventListener('pointerup', () => { pointer.down = false; pointer.steerHold = false; });

function advance() {
  if (state.phase === 'title' || state.phase === 'results') {
    resetRace();
    state.phase = 'countdown';
    state.countdown = 3.6;
    state.paused = false;
  }
}

function playerControl() {
  const p = state.karts[0];
  let throttle = 0, steer = 0;
  if (keys.has('w') || keys.has('arrowup')) throttle += 1;
  if (keys.has('s') || keys.has('arrowdown')) throttle -= 1;
  if (keys.has('a') || keys.has('arrowleft')) steer -= 1;
  if (keys.has('d') || keys.has('arrowright')) steer += 1;
  if (pointer.down && pointer.steerHold && state.phase === 'racing') {
    // Hold the mouse and the kart steers toward the cursor, throttle on.
    const dx = pointer.x - W / 2, dy = pointer.y - H / 2;
    if (Math.hypot(dx, dy) > 36) {
      let diff = Math.atan2(dy, dx) - p.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      steer = Math.max(-1, Math.min(1, diff * 2.2));
      throttle = Math.max(throttle, Math.abs(diff) > 2.4 ? -0.6 : 1);
    }
  }
  if (pointer.down && !pointer.steerHold) throttle = 1; // touch left side: gas
  return { throttle, steer, drift: keys.has('shift') };
}

// ---- race simulation -----------------------------------------------------
function fireItem(kart) {
  const projectile = useItem(kart);
  if (projectile) { state.projectiles.push(projectile); if (kart.id === 0) sfx.snowball(); }
  else if (kart.id === 0) {
    if (kart.shield > 0) sfx.shield(); else sfx.boost();
  }
  burst(kart.x, kart.y, kart.color, 10, 130);
}

function stepRace(dt, autopilotPlayer = false) {
  state.raceTime += dt;
  const leaderProgress = Math.max(...state.karts.map((k) => k.progress));

  for (const kart of state.karts) {
    let control;
    if (kart.finished) {
      control = aiControl(kart, leaderProgress, state.raceTime);
      control.throttle = Math.min(control.throttle, 0.55);
    } else if (kart.id === 0 && !autopilotPlayer) {
      control = playerControl();
      if (itemQueued) { itemQueued = false; fireItem(kart); }
    } else {
      control = aiControl(kart, leaderProgress, state.raceTime);
      if (control.wantsItem) fireItem(kart);
    }
    const prevProgress = kart.progress;
    updateKart(kart, control, dt, state.raceTime);

    // Lap bookkeeping: crossing the start sample at full progress.
    const lapLine = START_INDEX + (kart.lap - 1) * SAMPLES;
    if (!kart.finished && prevProgress < lapLine + SAMPLES && kart.progress >= lapLine + SAMPLES) {
      const lapTime = state.raceTime - kart.lapStart;
      if (kart.lap >= 1 && lapTime > 8) {
        kart.lastLap = lapTime;
        kart.bestLap = Math.min(kart.bestLap, lapTime);
      }
      kart.lapStart = state.raceTime;
      kart.lap += 1;
      if (kart.lap > TOTAL_LAPS) {
        kart.finished = true;
        kart.finishTime = state.raceTime;
        burst(kart.x, kart.y, '#ffd23e', 42, 300);
        burst(kart.x, kart.y, kart.color, 30, 240);
        if (kart.id === 0) {
          state.phase = 'results';
          sfx.finish();
          announce('FINISH!', 3);
        }
      } else if (kart.id === 0) {
        announce(kart.lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${kart.lap}`, 1.8);
        sfx.lap();
      }
    }

    // Item crates.
    if (!kart.item && !kart.finished) {
      for (const row of CRATE_ROWS) {
        for (const crate of row.crates) {
          if (crate.taken <= 0 && Math.hypot(kart.x - crate.x, kart.y - crate.y) < 40) {
            crate.taken = 6;
            kart.item = grantItem(kart, state.karts.length);
            kart.itemAge = 0;
            burst(crate.x, crate.y, '#7dffce', 14, 160);
            if (kart.id === 0) sfx.pickup();
          }
        }
      }
    }
    // Boost pads.
    for (const pad of BOOST_PADS) {
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 58 && kartSpeed(kart) > 60) {
        if (kart.boost < 0.7) { kart.boost = 0.95; if (kart.id === 0) sfx.boost(); }
      }
    }
    // Snow spray and drift sparks.
    if ((kart.offroad && kartSpeed(kart) > 120) || kart.skid > 0.4) {
      if (Math.random() < 0.65) {
        state.particles.push({
          x: kart.x - Math.cos(kart.angle) * 22, y: kart.y - Math.sin(kart.angle) * 22,
          vx: -kart.vx * 0.25 + (Math.random() - 0.5) * 70,
          vy: -kart.vy * 0.25 + (Math.random() - 0.5) * 70,
          life: 0.45, maxLife: 0.45, size: 4 + Math.random() * 5,
          color: kart.drifting && kart.driftCharge > 0.55 ? '#ffb03e' : '#eaf4ff',
        });
      }
    }
  }

  collideKarts(state.karts, (kart) => {
    burst(kart.x, kart.y, '#ffffff', 18, 200);
    if (kart.id === 0) { sfx.spin(); state.shake = 0.35; }
  });
  state.projectiles = updateProjectiles(state.projectiles, state.karts, dt, (kart, kind) => {
    burst(kart.x, kart.y, kind === 'blocked' ? '#ffe98a' : '#ffffff', 22, 230);
    if (kart.id === 0) { sfx.spin(); state.shake = 0.4; announce(kind === 'blocked' ? 'SHIELD BLOCKED IT!' : 'SNOWBALLED!', 1.4); }
  });
  for (const row of CRATE_ROWS) {
    for (const crate of row.crates) crate.taken = Math.max(0, crate.taken - dt);
  }
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  updatePlaces();
}

// ---- camera and drawing --------------------------------------------------
function updateCamera(dt) {
  const p = state.karts[0];
  const lookX = p.x + p.vx * 0.42, lookY = p.y + p.vy * 0.42;
  const follow = state.phase === 'title' ? 0.6 : Math.min(1, dt * 4.2);
  state.cam.x += (lookX - state.cam.x) * follow;
  state.cam.y += (lookY - state.cam.y) * follow;
  const speedZoom = 0.98 - Math.min(0.16, kartSpeed(p) / 2600);
  state.cam.zoom += ((state.phase === 'countdown' ? 0.8 : speedZoom) - state.cam.zoom) * Math.min(1, dt * 2);
  state.shake = Math.max(0, state.shake - dt);
}

function draw(time) {
  const { cam } = state;
  const shakeX = state.shake > 0 ? (Math.random() - 0.5) * 16 * state.shake : 0;
  const shakeY = state.shake > 0 ? (Math.random() - 0.5) * 16 * state.shake : 0;
  ctx.save();
  ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  const view = { w: W / cam.zoom / 2 + 120, h: H / cam.zoom / 2 + 120 };
  drawGround(ctx, cam, view, time);
  drawScenery(ctx, time);
  drawTrack(ctx, time);
  drawCrates(ctx, time);
  drawProjectiles(ctx, state.projectiles);
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, time, kart.id === 0);
  drawParticles(ctx, state.particles);
  ctx.restore();

  // Falling snow over everything, drifting with the camera.
  ctx.save();
  ctx.fillStyle = 'rgba(240,250,255,0.75)';
  for (let i = 0; i < 90; i++) {
    const sx = ((i * 173.3 + time * (26 + (i % 5) * 9) - cam.x * 0.25) % (W + 40) + W + 40) % (W + 40) - 20;
    const sy = ((i * 251.7 + time * (52 + (i % 7) * 11)) % (H + 40) + H + 40) % (H + 40) - 20;
    ctx.beginPath(); ctx.arc(sx, sy, 1.4 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  if (state.phase !== 'title') drawHud(ctx, state, W, H);
  if (state.phase === 'title') drawTitle(ctx, state, W, H, time);
  if (state.phase === 'countdown') {
    const n = Math.ceil(state.countdown - 0.6);
    drawCenterMessage(ctx, n > 0 ? String(n) : 'GO!', n > 0 ? 'Aurora Vale Kart Cup — 3 laps' : '',
      W, H, n > 0 ? '#ffffff' : '#7dffce');
  }
  if (state.phase === 'racing' && state.message && state.raceTime < state.messageUntil) {
    drawCenterMessage(ctx, state.message, '', W, H, '#ffd23e');
  }
  if (state.paused) drawCenterMessage(ctx, 'PAUSED', 'P to resume', W, H);
  if (state.phase === 'results') drawResults(ctx, state, W, H);
}

// ---- screenshot scenes ---------------------------------------------------
// Each scene seeds the RNG, resets the race and plays the real simulation
// forward with the player under autopilot, so a screenshot is a frame a
// real race produced — same seed, same frame, every time.
function stageShot(name) {
  let seed = 987654321;
  Math.random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  resetRace();
  const step = 1 / 60;
  if (name === 'grid') {
    state.phase = 'countdown';
    state.countdown = 3.4;
    state.cam.zoom = 0.74;
    const p = pointAt(START_INDEX + 26, 0);
    state.cam.x = p.x; state.cam.y = p.y;
    return;
  }
  state.phase = 'racing';
  const seconds = name === 'race' ? 15 : name === 'items' ? 80 : 400;
  for (let t = 0; t < seconds; t += step) {
    stepRace(step, true);
    if (name === 'finish' && state.karts[0].finished) break;
    if (state.phase === 'results' && name !== 'finish') break;
    if (name === 'items' && t > 17) {
      // Stop on a frame where item play is actually happening: the
      // player holding an item with rivals close, or a snowball flying.
      const player = state.karts[0];
      const rivalsNear = state.karts.some((k) => k.id !== 0 &&
        Math.hypot(k.x - player.x, k.y - player.y) < 560);
      if ((player.item && rivalsNear) || state.projectiles.length > 0 ||
          player.shield > 0 || player.star > 0) break;
    }
  }
  if (name === 'finish') {
    // Let the rest of the field cross so the results table is complete.
    for (let t = 0; t < 90 && state.karts.some((k) => !k.finished); t += step) stepRace(step, true);
    state.phase = 'results';
  }
  snapCamera();
  state.cam.zoom = 0.92;
  updatePlaces();
}

// ---- main loop -----------------------------------------------------------
resetRace();
if (SHOT) stageShot(SHOT);

let last = performance.now();
let countdownBeep = 4;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const time = now / 1000;
  if (!SHOT) {
    if (state.phase === 'countdown') {
      state.countdown -= dt;
      const n = Math.ceil(state.countdown - 0.6);
      if (n !== countdownBeep && n >= 0) { countdownBeep = n; sfx.countdown(n === 0); }
      if (state.countdown <= 0.6) {
        state.phase = 'racing';
        for (const k of state.karts) k.lapStart = 0;
        announce('GO!', 0.9);
      }
    } else if (state.phase === 'racing' && !state.paused) {
      stepRace(dt);
    } else if (state.phase === 'results') {
      stepRace(dt, true); // rivals keep circulating behind the results
      state.phase = 'results';
    }
    updateCamera(dt);
    engineSound(Math.min(1, kartSpeed(state.karts[0]) / 560),
      state.phase === 'racing' && !state.paused);
  }
  draw(SHOT ? 12.5 : time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
