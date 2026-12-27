// Solid rounded obstacles (rocks, coral boulders) as squashed spheres in a spatial
// hash, so the turtle and camera slide around them instead of passing through.
const CELL = 24, PAD = 1.6; // (known a little beyond its own cells: a turtle's width across the line it is still there)
const grid = new Map();
// The drawn shapes themselves (solids.js), once they are known: for her and for the lens, who then have nothing to do with the balls that stand
// for the same rock (drawn). Everybody else keeps to the balls
let field = null;
export const setField = (f) => { field = f; };
const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;

export function addCollider(x, y, z, r, squash = 1) {
  const c = { x, y, z, r, sq: squash };
  const x0 = Math.floor((x - r - PAD) / CELL), x1 = Math.floor((x + r + PAD) / CELL);
  const z0 = Math.floor((z - r - PAD) / CELL), z1 = Math.floor((z + r + PAD) / CELL);
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
    const k = key(i, j);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(c);
  }
  return c;
}

// Push point p (Vector3) out of any collider, with an extra margin. Returns the
// last push normal (or null) so callers can kill velocity into the surface.
const _n = { x: 0, y: 0, z: 0 };
export function resolve(p, margin) {
  if (field) {
    if (field.isHer(p)) { field.slide(field.game.player, field.dt); const hit = balls(p, margin, true); if (hit) field.stopped(field.game.player, hit); return hit; }
    if (field.isLens(p)) { if (field.game.rig.view !== 'first') field.free(p, margin, 5); return balls(p, margin, LENS); }
  }
  return balls(p, margin, false);
}
// where something may lie: out of the balls, and out of what is drawn there too (rock: of rock only, for what lies in the same place in both windows)
export function clearOf(p, margin, rock = false) { const hit = balls(p, margin, false); return (field && field.free(p, margin, 8, rock)) || !!hit; }
// (rest: without those that stand for rock that is solid by itself. Some of them still hold the lens: drawn = HERS)
const LENS = 2;
export const HERS = 2;
export function balls(p, margin, rest = false) {
  const list = grid.get(key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)));
  if (!list) return null;
  let hit = null;
  for (const c of list) {
    if (rest && c.drawn && !(rest === LENS && c.drawn === HERS)) continue;
    const dx = p.x - c.x, dy = (p.y - c.y) / c.sq, dz = p.z - c.z;
    const R = c.r + margin;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= R * R) continue;
    const d = Math.sqrt(d2) || 1e-4;
    const push = R - d;
    _n.x = dx / d; _n.y = dy / d; _n.z = dz / d;
    p.x += _n.x * push; p.y += _n.y * push * c.sq; p.z += _n.z * push;
    hit = _n;
  }
  return hit;
}

// How far along the line from a to b one can see before a rock is in the way (0..1).
export function clearLine(a, b, margin) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
  if (L < 1e-4) return 1;
  const rest = !!field && field.lens && field.ready; let best = rest ? field.clear(a, b, margin) : 1, last = null;
  for (let i = 0; i <= 4; i++) {
    const f = i / 4, list = grid.get(key(Math.floor((a.x + dx * f) / CELL), Math.floor((a.z + dz * f) / CELL)));
    if (!list || list === last) continue;
    last = list;
    for (const c of list) {
      if (rest && c.drawn && c.drawn !== HERS) continue;
      const R = c.r + margin, ex = a.x - c.x, ey = (a.y - c.y) / c.sq, ez = a.z - c.z, uy = dy / c.sq;
      const C = ex * ex + ey * ey + ez * ez - R * R;
      if (C < 0) continue; // (she is touching it herself)
      const A = dx * dx + uy * uy + dz * dz, B = ex * dx + ey * uy + ez * dz, D = B * B - A * C;
      if (B >= 0 || D < 0) continue;
      const t = (-B - Math.sqrt(D)) / A;
      if (t > 0 && t < best) best = t;
    }
  }
  return best;
}

// how far a place is from the nearest of those that are not solid by themselves (minus: inside)
export function gap(x, y, z) {
  const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); let best = 1e9; if (!list) return best;
  for (const c of list) if (!c.drawn) best = Math.min(best, (Math.hypot(x - c.x, (y - c.y) / c.sq, z - c.z) - c.r) * Math.min(1, c.sq));
  return best;
}

// every one of them (for the tests)
export const rocks = () => [...new Set([...grid.values()].flat())];
