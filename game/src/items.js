// Items: crates grant one of four tools, weighted by race position so
// the back of the field gets comebacks and the leader gets defence.
// Comet Boost and Aurora Star are speed, Lantern Shield blocks one hit,
// and the Snowball flies straight and spins the first rival it touches.

export const ITEMS = {
  boost: { label: 'COMET BOOST', icon: '»', color: '#ffb03e' },
  shield: { label: 'LANTERN SHIELD', icon: '◉', color: '#ffe98a' },
  snowball: { label: 'SNOWBALL', icon: '●', color: '#eaf6ff' },
  star: { label: 'AURORA STAR', icon: '★', color: '#7dffce' },
};

export function grantItem(kart, fieldSize, rand = Math.random) {
  const back = (kart.place - 1) / Math.max(1, fieldSize - 1); // 0 leader, 1 last
  const table = [
    ['shield', 0.34 - back * 0.2],
    ['snowball', 0.3],
    ['boost', 0.24 + back * 0.22],
    ['star', 0.04 + back * 0.2],
  ];
  let roll = rand();
  for (const [name, weight] of table) {
    roll -= weight;
    if (roll <= 0) return name;
  }
  return 'boost';
}

// Fire the held item. Returns a projectile for a snowball, else null.
export function useItem(kart) {
  const item = kart.item;
  if (!item) return null;
  kart.item = null;
  kart.itemAge = 0;
  if (item === 'boost') kart.boost = Math.max(kart.boost, 1.5);
  if (item === 'shield') kart.shield = 9;
  if (item === 'star') { kart.star = 4.2; kart.boost = Math.max(kart.boost, 4.2); }
  if (item === 'snowball') {
    return {
      x: kart.x + Math.cos(kart.angle) * 34,
      y: kart.y + Math.sin(kart.angle) * 34,
      vx: Math.cos(kart.angle) * 720 + kart.vx * 0.4,
      vy: Math.sin(kart.angle) * 720 + kart.vy * 0.4,
      owner: kart.id, life: 2.4,
    };
  }
  return null;
}

export function updateProjectiles(projectiles, karts, dt, onHit) {
  for (const p of projectiles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    for (const k of karts) {
      if (k.id === p.owner || k.finished) continue;
      if (Math.hypot(k.x - p.x, k.y - p.y) < 30) {
        p.life = 0;
        if (k.shield > 0) { k.shield = 0; onHit(k, 'blocked'); }
        else if (k.star <= 0) { k.spin = 1; onHit(k, 'spin'); }
        break;
      }
    }
  }
  return projectiles.filter((p) => p.life > 0);
}
