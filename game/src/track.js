// Aurora Vale circuit: a closed Catmull-Rom spline through a snow valley,
// sampled once into a centerline every other system (physics, AI, laps,
// minimap, rendering) shares. Also owns the shortcut, item-crate rows,
// boost pads and the seeded scenery placement.

export const ROAD_HALF = 96;          // half the drivable road width, world px
export const SAMPLES = 720;           // centerline samples around the loop
export const TOTAL_LAPS = 3;

// Control points, counter-clockwise from the start straight (bottom).
// The loop climbs the east ridge, threads the north hairpins, drops down
// the west switchbacks and sweeps home along the frozen lake.
const CONTROL = [
  [420, 1180], [860, 1260], [1320, 1210], [1680, 1010], [1620, 700],
  [1880, 470], [1760, 210], [1360, 300], [1080, 140], [720, 300],
  [430, 210], [250, 470], [470, 760], [280, 990],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t +
    (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

export const CENTERLINE = (() => {
  const pts = [];
  const n = CONTROL.length;
  for (let i = 0; i < SAMPLES; i++) {
    const u = (i / SAMPLES) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const [x, y] = catmullRom(
      CONTROL[(seg + n - 1) % n], CONTROL[seg],
      CONTROL[(seg + 1) % n], CONTROL[(seg + 2) % n], t);
    pts.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, curve: 0 });
  }
  for (let i = 0; i < SAMPLES; i++) {
    const a = pts[(i + SAMPLES - 1) % SAMPLES], b = pts[(i + 1) % SAMPLES];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    pts[i].tx = dx / len; pts[i].ty = dy / len;
    pts[i].nx = -pts[i].ty; pts[i].ny = pts[i].tx;
    const c = pts[(i + 14) % SAMPLES];
    pts[i].curve = Math.abs(Math.atan2(c.y - pts[i].y, c.x - pts[i].x) -
      Math.atan2(pts[i].ty, pts[i].tx));
  }
  return pts;
})();

export const START_INDEX = 8; // just past the first control point, on the straight

export function sampleAt(index) {
  return CENTERLINE[((Math.round(index) % SAMPLES) + SAMPLES) % SAMPLES];
}

export function pointAt(index, lateral = 0) {
  const s = sampleAt(index);
  return { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral, angle: Math.atan2(s.ty, s.tx) };
}

// Nearest centerline sample to (x, y), searching a window around `hint`
// when one is given (karts move a few samples per frame), else globally.
export function nearestSample(x, y, hint = -1) {
  let best = 0, bestD = Infinity;
  const scan = (i) => {
    const s = CENTERLINE[((i % SAMPLES) + SAMPLES) % SAMPLES];
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d < bestD) { bestD = d; best = ((i % SAMPLES) + SAMPLES) % SAMPLES; }
  };
  if (hint >= 0) {
    for (let k = -30; k <= 55; k++) scan(hint + k);
    if (bestD > 420 * 420) { bestD = Infinity; for (let i = 0; i < SAMPLES; i += 2) scan(i); }
  } else {
    for (let i = 0; i < SAMPLES; i++) scan(i);
  }
  const s = CENTERLINE[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, dist: Math.sqrt(bestD), lateral };
}

// The Lantern Cut: a gravel chord across the infield between the east
// climb and the north ridge. Shorter, but loose gravel caps your speed
// unless you carry a boost through it — a shortcut you find by trying.
export const SHORTCUT = (() => {
  const from = nearestSample(1640, 640).index;
  const to = nearestSample(1420, 290).index;
  const a = CENTERLINE[from], b = CENTERLINE[to];
  return { from, to, ax: a.x, ay: a.y, bx: b.x, by: b.y, half: 52 };
})();

export function shortcutDistance(x, y) {
  const { ax, ay, bx, by } = SHORTCUT;
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

// Item crates sit in rows of three across the road; boost pads are single
// chevron strips on the fast lines out of two corners.
export const CRATE_ROWS = [120, 285, 455, 620].map((index) => ({
  index,
  crates: [-52, 0, 52].map((lateral) => ({ ...pointAt(index, lateral), taken: 0 })),
}));

export const BOOST_PADS = [205, 520].map((index) => ({ index, ...pointAt(index, 0) }));

// Deterministic scenery: pines, lanterns, cabins and snowdrifts scattered
// clear of the road and the shortcut, from a fixed seed so every load and
// every screenshot shows the same valley.
export const SCENERY = (() => {
  let seed = 20261223;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const trees = [], lanterns = [], drifts = [];
  let guard = 0;
  while (trees.length < 240 && guard++ < 6000) {
    const x = -260 + rand() * 2560, y = -240 + rand() * 1900;
    if (nearestSample(x, y).dist < ROAD_HALF + 46) continue;
    if (shortcutDistance(x, y) < SHORTCUT.half + 40) continue;
    trees.push({ x, y, s: 0.7 + rand() * 0.9, hue: rand() });
  }
  for (let i = 0; i < SAMPLES; i += 36) {
    const side = (i / 36) % 2 === 0 ? 1 : -1;
    lanterns.push(pointAt(i, side * (ROAD_HALF + 26)));
  }
  guard = 0;
  while (drifts.length < 90 && guard++ < 3000) {
    const x = -200 + rand() * 2400, y = -180 + rand() * 1800;
    if (nearestSample(x, y).dist < ROAD_HALF + 24) continue;
    drifts.push({ x, y, rx: 40 + rand() * 110, ry: 14 + rand() * 30, a: rand() * Math.PI });
  }
  const cabins = [[980, 560], [620, 940], [1560, 1330], [240, 1320]]
    .filter(([x, y]) => nearestSample(x, y).dist > ROAD_HALF + 90)
    .map(([x, y], i) => ({ x, y, flip: i % 2 === 0 }));
  return { trees, lanterns, drifts, cabins };
})();

export const WORLD = { minX: -340, minY: -320, maxX: 2280, maxY: 1560 };
