// Rendering: the whole valley is drawn with canvas paths — snowfield and
// aurora light, pine forest, cabins, lanterns, the asphalt ribbon with
// neon edges, the Lantern Cut shortcut, item crates, boost chevrons,
// eight distinct karts, particles, and a HUD with lap counter, position,
// item slot, speedometer and minimap. Screenshots are this code's output.

import { BOOST_PADS, CENTERLINE, CRATE_ROWS, ROAD_HALF, SAMPLES, SCENERY, SHORTCUT, START_INDEX, TOTAL_LAPS, pointAt, sampleAt } from './track.js';
import { ITEMS } from './items.js';
import { kartSpeed } from './kart.js';

const TAU = Math.PI * 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function traceCenterline(ctx, close = true) {
  ctx.beginPath();
  CENTERLINE.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
  if (close) ctx.closePath();
}

export function drawGround(ctx, cam, view, time) {
  const grad = ctx.createLinearGradient(cam.x - view.w, cam.y - view.h, cam.x + view.w, cam.y + view.h);
  grad.addColorStop(0, '#16283f');
  grad.addColorStop(0.45, '#1d3550');
  grad.addColorStop(1, '#122238');
  ctx.fillStyle = grad;
  ctx.fillRect(cam.x - view.w, cam.y - view.h, view.w * 2, view.h * 2);

  // Aurora light pooling on the snow: slow translucent ribbons.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    const baseY = -260 + band * 210 + Math.sin(time * 0.24 + band * 2) * 36;
    for (let x = -420; x <= 2400; x += 90) {
      const y = baseY + Math.sin(x * 0.0022 + time * 0.35 + band * 1.7) * 95 + x * 0.16;
      if (x === -420) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = ['rgba(64,255,190,0.17)', 'rgba(90,170,255,0.14)', 'rgba(190,120,255,0.11)'][band];
    ctx.lineWidth = 130 - band * 26;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // Frozen lake inside the south sweep, and snowdrifts.
  ctx.fillStyle = 'rgba(120,190,235,0.20)';
  ctx.beginPath(); ctx.ellipse(1020, 900, 330, 190, -0.25, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(210,240,255,0.35)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = 'rgba(226,240,252,0.13)';
  for (const d of SCENERY.drifts) {
    ctx.beginPath(); ctx.ellipse(d.x, d.y, d.rx, d.ry, d.a, 0, TAU); ctx.fill();
  }
}

function drawShortcut(ctx) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(SHORTCUT.ax, SHORTCUT.ay); ctx.lineTo(SHORTCUT.bx, SHORTCUT.by);
  ctx.strokeStyle = '#5d5348'; ctx.lineWidth = SHORTCUT.half * 2; ctx.stroke();
  ctx.strokeStyle = '#77685a'; ctx.lineWidth = SHORTCUT.half * 2 - 18; ctx.stroke();
  ctx.setLineDash([16, 22]);
  ctx.strokeStyle = 'rgba(255,214,150,0.75)'; ctx.lineWidth = 5; ctx.stroke();
  ctx.setLineDash([]);
  // Lanterns marking both mouths of the cut.
  for (const [x, y] of [[SHORTCUT.ax, SHORTCUT.ay], [SHORTCUT.bx, SHORTCUT.by]]) {
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,205,110,0.22)';
    ctx.beginPath(); ctx.arc(x, y, 30, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

export function drawTrack(ctx, time) {
  drawShortcut(ctx);
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Shoulder glow, asphalt, then a lighter racing surface.
  traceCenterline(ctx);
  ctx.strokeStyle = 'rgba(80,220,255,0.20)'; ctx.lineWidth = ROAD_HALF * 2 + 26; ctx.stroke();
  traceCenterline(ctx);
  ctx.strokeStyle = '#2c3444'; ctx.lineWidth = ROAD_HALF * 2 + 10; ctx.stroke();
  traceCenterline(ctx);
  ctx.strokeStyle = '#39445a'; ctx.lineWidth = ROAD_HALF * 2 - 8; ctx.stroke();

  // Edge lines in aurora teal and magenta, sampled as offset polylines.
  for (const [side, color] of [[1, '#39e6c3'], [-1, '#ff5da2']]) {
    ctx.beginPath();
    for (let i = 0; i <= SAMPLES; i += 4) {
      const s = CENTERLINE[i % SAMPLES];
      const x = s.x + s.nx * side * (ROAD_HALF - 7), y = s.y + s.ny * side * (ROAD_HALF - 7);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.globalAlpha = 0.85; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Center dashes.
  ctx.fillStyle = 'rgba(240,248,255,0.55)';
  for (let i = 0; i < SAMPLES; i += 12) {
    const s = CENTERLINE[i];
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.fillRect(-13, -3, 26, 6);
    ctx.restore();
  }

  drawStartLine(ctx);
  drawBoostPads(ctx, time);
  ctx.restore();
}

function drawStartLine(ctx) {
  const s = sampleAt(START_INDEX);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const cell = 16;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 12; col++) {
      ctx.fillStyle = (row + col) % 2 ? '#f4f8ff' : '#141a26';
      ctx.fillRect(-cell + row * cell, -ROAD_HALF + 6 + col * ((ROAD_HALF * 2 - 12) / 12),
        cell, (ROAD_HALF * 2 - 12) / 12);
    }
  }
  ctx.restore();
  // Grid slots behind the line, at the karts' own start spots.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 4;
  for (let r = 0; r < 4; r++) {
    for (const lat of [-42, 42]) {
      const spot = pointAt(START_INDEX - 16 - r * 17, lat);
      ctx.save(); ctx.translate(spot.x, spot.y); ctx.rotate(spot.angle);
      ctx.strokeRect(-28, -25, 56, 50);
      ctx.restore();
    }
  }

  // Start gantry: two posts and a banner naming the cup.
  const a = pointAt(START_INDEX, -ROAD_HALF - 34);
  const b = pointAt(START_INDEX, ROAD_HALF + 34);
  ctx.strokeStyle = '#0e1624'; ctx.lineWidth = 14; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  ctx.strokeStyle = '#39e6c3'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  for (const p of [a, b]) {
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, TAU); ctx.fill();
  }
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx) + Math.PI / 2);
  ctx.fillStyle = 'rgba(8,16,30,0.88)';
  roundRect(ctx, -252, -24, 504, 48, 12); ctx.fill();
  ctx.strokeStyle = '#39e6c3'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 29px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 6;
  ctx.fillText('AURORA VALE KART CUP', 0, -2);
  ctx.restore();
}

function drawBoostPads(ctx, time) {
  for (const pad of BOOST_PADS) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.75 + Math.sin(time * 6) * 0.25;
    ctx.fillStyle = `rgba(255,150,40,${0.85 * pulse})`;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const x = -36 + i * 34;
      ctx.moveTo(x, -52); ctx.lineTo(x + 26, 0); ctx.lineTo(x, 52);
      ctx.lineTo(x + 14, 0); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

export function drawScenery(ctx, time) {
  // Cabins with lit windows and snow roofs.
  for (const c of SCENERY.cabins) {
    ctx.save(); ctx.translate(c.x, c.y); if (c.flip) ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(6, 34, 74, 18, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5a4030'; ctx.fillRect(-58, -8, 116, 48);
    ctx.fillStyle = '#e9f4ff';
    ctx.beginPath(); ctx.moveTo(-70, -8); ctx.lineTo(0, -58); ctx.lineTo(70, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(-38, 6, 22, 22); ctx.fillRect(16, 6, 22, 22);
    ctx.fillStyle = '#3a2a20'; ctx.fillRect(-8, 12, 18, 28);
    ctx.restore();
  }
  // Pines: layered triangles with snow tips, sorted so nearer overlap.
  const trees = [...SCENERY.trees].sort((a, b) => a.y - b.y);
  for (const t of trees) {
    ctx.save(); ctx.translate(t.x, t.y); ctx.scale(t.s, t.s);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.ellipse(4, 6, 26, 9, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4a3423'; ctx.fillRect(-4, -6, 8, 16);
    const greens = ['#14532d', '#17603a', '#1d7a48'];
    for (let i = 0; i < 3; i++) {
      const w = 34 - i * 8, y = -8 - i * 22;
      ctx.fillStyle = greens[i];
      ctx.beginPath(); ctx.moveTo(-w, y); ctx.lineTo(0, y - 34); ctx.lineTo(w, y); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(240,250,255,0.9)';
    ctx.beginPath(); ctx.moveTo(-9, -66); ctx.lineTo(0, -84); ctx.lineTo(9, -66); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // Trackside lanterns with warm halos.
  for (const l of SCENERY.lanterns) {
    const flicker = 0.85 + Math.sin(time * 7 + l.x * 0.05) * 0.15;
    ctx.fillStyle = `rgba(255,196,96,${0.20 * flicker})`;
    ctx.beginPath(); ctx.arc(l.x, l.y, 34, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2a2018'; ctx.fillRect(l.x - 3, l.y - 4, 6, 20);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(l.x, l.y - 10, 8, 0, TAU); ctx.fill();
  }
}

export function drawCrates(ctx, time) {
  for (const row of CRATE_ROWS) {
    for (const crate of row.crates) {
      if (crate.taken > 0) continue;
      const bob = Math.sin(time * 3.2 + crate.x * 0.04) * 4;
      ctx.save(); ctx.translate(crate.x, crate.y + bob);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 20 - bob, 24, 8, 0, 0, TAU); ctx.fill();
      const hue = (time * 60 + crate.x) % 360;
      ctx.fillStyle = `hsl(${hue} 85% 62%)`;
      roundRect(ctx, -21, -21, 42, 42, 9); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 30px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 2);
      ctx.restore();
    }
  }
}

export function drawKart(ctx, k, time, isPlayer) {
  ctx.save();
  ctx.translate(k.x, k.y);
  // Shadow and boost flame under the body.
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath(); ctx.ellipse(3, 8, 30, 17, k.angle, 0, TAU); ctx.fill();
  ctx.rotate(k.angle);
  if (k.boost > 0 || k.star > 0) {
    const flame = 34 + Math.sin(time * 42 + k.id) * 12;
    const grad = ctx.createLinearGradient(-24, 0, -24 - flame, 0);
    grad.addColorStop(0, k.star > 0 ? '#7dffce' : '#ffd23e');
    grad.addColorStop(0.55, '#ff8a3e');
    grad.addColorStop(1, 'rgba(255,80,40,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-22, -11); ctx.lineTo(-24 - flame, 0); ctx.lineTo(-22, 11);
    ctx.closePath(); ctx.fill();
  }
  // Wheels.
  ctx.fillStyle = '#10141d';
  for (const [wx, wy] of [[16, -19], [16, 19], [-17, -20], [-17, 20]]) {
    roundRect(ctx, wx - 9, wy - 6, 18, 12, 5); ctx.fill();
  }
  // Body, nose, seat, spoiler.
  ctx.fillStyle = k.color;
  roundRect(ctx, -25, -17, 52, 34, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(10,16,28,0.55)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = k.trim;
  roundRect(ctx, 12, -11, 17, 22, 8); ctx.fill();
  roundRect(ctx, -30, -20, 10, 40, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  roundRect(ctx, -14, -3, 30, 6, 3); ctx.fill(); // centre stripe
  ctx.fillStyle = k.trim;
  roundRect(ctx, -16, -12, 15, 24, 6); ctx.fill(); // seat
  // Driver: helmet with visor stripe, ringed in the kart's trim.
  ctx.fillStyle = k.trim;
  ctx.beginPath(); ctx.arc(-6, 0, 12, 0, TAU); ctx.fill();
  ctx.fillStyle = k.color;
  ctx.beginPath(); ctx.arc(-5, 0, 10.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#eaf6ff';
  ctx.beginPath(); ctx.arc(-1, 0, 7, -1.15, 1.15); ctx.fill();
  ctx.restore();

  if (k.shield > 0) {
    ctx.save(); ctx.translate(k.x, k.y);
    ctx.strokeStyle = 'rgba(255,233,138,0.95)'; ctx.lineWidth = 4;
    ctx.fillStyle = 'rgba(255,233,138,0.14)';
    ctx.beginPath(); ctx.arc(0, 0, 40 + Math.sin(time * 5) * 3, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (k.star > 0) {
    ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(time * 3);
    ctx.fillStyle = 'rgba(125,255,206,0.9)';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 42, Math.sin(a) * 42, 5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  // Name tag; the player also gets a bouncing marker arrow.
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(6,12,22,0.55)';
  const w = ctx.measureText(k.name).width + 14;
  roundRect(ctx, -w / 2, -58, w, 21, 10); ctx.fill();
  ctx.fillStyle = isPlayer ? '#ffd23e' : '#eaf2ff';
  ctx.fillText(k.name, 0, -43);
  if (isPlayer) {
    const bob = Math.sin(time * 5) * 4;
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(-11, -78 + bob); ctx.lineTo(11, -78 + bob); ctx.lineTo(0, -63 + bob);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

export function drawProjectiles(ctx, projectiles) {
  for (const p of projectiles) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(p.x + 2, p.y + 7, 13, 6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, TAU); ctx.fill();
    ctx.fillStyle = '#cfe8ff';
    ctx.beginPath(); ctx.arc(p.x - 4, p.y - 4, 6, 0, TAU); ctx.fill();
  }
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,16,30,0.72)';
  roundRect(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(120,220,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
}

export function formatTime(seconds) {
  if (!isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function drawHud(ctx, state, w, h) {
  const player = state.karts[0];
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // Lap counter and position, top-left — the race state at a glance.
  panel(ctx, 18, 18, 252, 96);
  ctx.fillStyle = '#8fd8ff';
  ctx.font = '800 17px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('LAP', 38, 50);
  ctx.fillText('POSITION', 150, 50);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px system-ui, sans-serif';
  ctx.fillText(`${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 36, 98);
  ctx.fillStyle = '#ffd23e';
  ctx.fillText(`${player.place}`, 150, 98);
  ctx.fillStyle = '#cfe4ff';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(`/ ${state.karts.length}`, 186, 98);

  // Race clock and best lap, top-right.
  panel(ctx, w - 270, 18, 252, 96);
  ctx.fillStyle = '#8fd8ff'; ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText('TIME', w - 250, 50);
  ctx.fillText('BEST LAP', w - 140, 50);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 31px system-ui, sans-serif';
  ctx.fillText(formatTime(state.raceTime), w - 252, 92);
  ctx.fillStyle = '#7dffce';
  ctx.fillText(formatTime(player.bestLap), w - 148, 92);

  drawMinimap(ctx, state, 18, h - 196, 252, 178);

  // Item slot and speedometer, bottom-right.
  panel(ctx, w - 270, h - 150, 252, 132);
  ctx.strokeStyle = player.item ? ITEMS[player.item].color : 'rgba(160,190,220,0.4)';
  ctx.lineWidth = 3;
  roundRect(ctx, w - 248, h - 128, 74, 74, 14); ctx.stroke();
  if (player.item) {
    ctx.fillStyle = ITEMS[player.item].color;
    ctx.font = '900 44px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(ITEMS[player.item].icon, w - 211, h - 76);
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(ITEMS[player.item].label, w - 211, h - 34);
    ctx.fillStyle = '#cfe4ff'; ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText('SPACE / CLICK', w - 211, h - 112);
  } else {
    ctx.fillStyle = 'rgba(190,215,240,0.6)';
    ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('NO ITEM', w - 211, h - 84);
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('hit a ? crate', w - 211, h - 62);
  }
  const kmh = Math.round(kartSpeed(player) * 0.32);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff'; ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(`${kmh}`, w - 76, h - 66);
  ctx.fillStyle = '#8fd8ff'; ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText('km/h', w - 38, h - 66);
  if (player.driftCharge > 0.15) {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, w - 160, h - 44, 122, 12, 6); ctx.fill();
    ctx.fillStyle = player.driftCharge > 0.55 ? '#ffb03e' : '#39e6c3';
    roundRect(ctx, w - 160, h - 44, 122 * Math.min(1, player.driftCharge / 1.1), 12, 6); ctx.fill();
    ctx.fillStyle = '#cfe4ff'; ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('DRIFT', w - 38, h - 33);
  }
  ctx.restore();
}

function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x, y, w, h);
  const scale = Math.min((w - 28) / 2350, (h - 28) / 1750);
  const ox = x + w / 2 - 970 * scale, oy = y + h / 2 - 620 * scale;
  ctx.save();
  ctx.beginPath();
  CENTERLINE.forEach((p, i) => {
    const px = ox + p.x * scale, py = oy + p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(210,232,255,0.85)';
  ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#2c3e58'; ctx.lineWidth = 4; ctx.stroke();
  for (const k of state.karts) {
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(ox + k.x * scale, oy + k.y * scale, k.id === 0 ? 7 : 5, 0, TAU); ctx.fill();
    if (k.id === 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
  }
  ctx.restore();
}

export function drawCenterMessage(ctx, text, sub, w, h, color = '#ffffff') {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2 - 30);
  if (sub) {
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillStyle = '#eaf4ff';
    ctx.fillText(sub, w / 2, h / 2 + 34);
  }
  ctx.restore();
}

export function drawTitle(ctx, state, w, h, time) {
  ctx.save();
  ctx.fillStyle = 'rgba(5,12,24,0.42)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 16;
  ctx.fillStyle = '#7dffce';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('❄  MOONLIT SNOW-VALLEY RACING  ❄', w / 2, h * 0.20);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillText('AURORA VALE', w / 2, h * 0.20 + 82);
  ctx.fillStyle = '#ffd23e';
  ctx.fillText('KART CUP', w / 2, h * 0.20 + 164);
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '700 25px system-ui, sans-serif';
  ctx.fillText('3 laps · 8 karts · drift, boost and snowball your way to first', w / 2, h * 0.20 + 216);
  const pulse = 0.72 + Math.sin(time * 4) * 0.28;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER OR CLICK TO RACE', w / 2, h * 0.82);
  ctx.globalAlpha = 1;
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillStyle = '#bcd8f5';
  ctx.fillText('WASD / arrows drive · SHIFT drift · SPACE or click uses item · hold mouse to steer · R reset · P pause', w / 2, h * 0.82 + 42);
  ctx.restore();
  void state;
}

export function drawResults(ctx, state, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(5,12,24,0.55)';
  ctx.fillRect(0, 0, w, h);
  const pw = 560, ph = 470, px = (w - pw) / 2, py = (h - ph) / 2;
  panel(ctx, px, py, pw, ph);
  ctx.textAlign = 'center';
  const player = state.karts[0];
  ctx.fillStyle = player.place === 1 ? '#ffd23e' : '#ffffff';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText(player.place === 1 ? '🏆 YOU WIN!' : `FINISHED ${ordinal(player.place)}`, w / 2, py + 72);
  ctx.fillStyle = '#8fd8ff'; ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(`Your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, w / 2, py + 108);
  const order = [...state.karts].sort((a, b) => a.place - b.place);
  ctx.textAlign = 'left';
  order.forEach((k, i) => {
    const y = py + 156 + i * 34;
    if (k.id === 0) {
      ctx.fillStyle = 'rgba(255,210,62,0.18)';
      roundRect(ctx, px + 36, y - 24, pw - 72, 32, 9); ctx.fill();
    }
    ctx.fillStyle = k.color;
    ctx.beginPath(); ctx.arc(px + 70, y - 7, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 23px system-ui, sans-serif';
    ctx.fillText(`${i + 1}.  ${k.name}`, px + 96, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#cfe4ff';
    ctx.fillText(k.finished ? formatTime(k.finishTime) : 'racing…', px + pw - 52, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER TO RACE AGAIN', w / 2, py + ph - 28);
  ctx.restore();
}

function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}
