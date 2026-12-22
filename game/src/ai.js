// Rival drivers: each follows the racing line a look-ahead distance in
// front of its own progress, with a personal lateral offset that wanders
// between corners, braking for curvature and using items on a delay.
// A mild rubber-band keeps the pack honest without teleporting anyone.

import { ROAD_HALF, pointAt, sampleAt } from './track.js';
import { kartSpeed } from './kart.js';

function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function aiControl(kart, leaderProgress, raceTime) {
  const speed = kartSpeed(kart);
  const lookAhead = 26 + speed * 0.11;
  const wander = Math.sin(raceTime * 0.35 + kart.wobble * 3) * 34;
  const lineBias = Math.max(-ROAD_HALF + 30, Math.min(ROAD_HALF - 30,
    wander + (kart.id % 3 - 1) * 26));
  const target = pointAt(kart.sample + lookAhead, lineBias);
  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = angleDelta(desired, kart.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  const curveAhead = Math.max(
    sampleAt(kart.sample + 30).curve,
    sampleAt(kart.sample + 55).curve);
  const gap = leaderProgress - kart.progress;
  const rubberBand = Math.max(0.95, Math.min(1.1, 1 + gap * 0.0008));
  const cornerSpeed = (curveAhead > 0.55 ? 250 : curveAhead > 0.3 ? 330 : 460)
    * kart.skill * rubberBand;

  let throttle = 1;
  if (speed > cornerSpeed && Math.abs(diff) > 0.25) throttle = -0.55;
  else if (speed > cornerSpeed + 60) throttle = 0.25;
  if (Math.abs(diff) > 2.2) throttle = -0.7; // spun around: reverse out

  return {
    throttle,
    steer,
    drift: Math.abs(diff) > 0.5 && speed > 260 && curveAhead > 0.35,
    wantsItem: kart.item !== null && kart.itemAge > 1.2 + (kart.id % 4) * 0.7,
  };
}
