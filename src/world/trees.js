// Tree and plant shapes, shared by the terrain generators and the woodcutters who replant forests.
import { hash2 } from '../core/rng.js';
import { B } from '../core/blocks.js';

// While a deep-world chunk is generated, trees are clipped to it (its neighbours draw their own parts of them).
let CLIP = null;
/** [x0, z0, x1, z1) box trees may write into, or null. */
export function setTreeClip(box) { CLIP = box; }

function put(world, x, y, z, id, onlyAir = true) {
  if (x < 0 || z < 0 || x >= world.size || z >= world.size || y < 0 || y >= world.height) return;
  if (CLIP && (x < CLIP[0] || z < CLIP[1] || x >= CLIP[2] || z >= CLIP[3])) return;
  const cur = world.rawGet(x, y, z);
  if (onlyAir && cur !== B.AIR && cur !== B.TALL_GRASS) return;
  world.rawSet(x, y, z, id);
}

// Rounded, umbrella, spreading and domed oaks. The physical leaf shells match
// the fork geometry even at low quality. Stay inside the generator's 3-cell halo.
const crowns = [
  [2.1, 2.6, 2.3, 1.8, .9], [3.3, 3.4, 2.5, 1.2],
  [3.25, 2.9, 1.8], [2.5, 3.1, 2.85, 2.1, 1.2],
];
export const oakProfile = (x, z) => Math.floor(hash2(x, z, 2903) * crowns.length);

export function oak(world, x, y, z, rnd) {
  if (world.format >= 5) {
    const profile = oakProfile(x, z), layers = crowns[profile];
    const h = (profile === 2 ? 4 : 5) + (world.format >= 9 ? Math.floor(rnd() * 4) - 1 : Math.floor(rnd() * 2));
    for (let i = 0; i < h; i++) put(world, x, y + i, z, B.LOG, false);
    const skew = rnd() - .5;
    for (let i = 0; i < layers.length; i++) {
      const offset = skew * (i - 1) * .45;
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
        const r = layers[i] + rnd() * .87 - .44;
        if ((dx + offset) ** 2 + (dz - offset) ** 2 > r * r) continue;
        put(world, x + dx, y + h - 1 + i, z + dz, B.LEAVES);
      }
    }
    return;
  }
  const h = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < h; i++) put(world, x, y + i, z, B.LOG, false);
  const top = y + h;
  for (let dy = -2; dy <= 1; dy++) {
    const r = dy >= 0 ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r && (dy === 1 || rnd() < 0.5)) continue;
      put(world, x + dx, top + dy, z + dz, B.LEAVES);
    }
  }
  put(world, x, top + 1, z, B.LEAVES);
}
export function birch(world, x, y, z, rnd) {
  if (world.format >= 6) {
    const h = world.format >= 9 ? 4 + Math.floor(rnd() * 5) : 6 + Math.floor(rnd() * 3);
    const lean = rnd() * Math.PI * 2;
    for (let i = 0; i < h; i++) put(world, x, y+i, z, B.BIRCH_LOG, false);
    const layers = [1.34, 2.24, 2.12, 1.73, 1.22, .77];
    for (let j = 0; j < layers.length; j++) {
      const drift = (j - 1) * .14;
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
        const r = layers[j] + (rnd() - .5) * .84;
        if ((a - Math.cos(lean)*drift)**2 + (b - Math.sin(lean)*drift)**2 > r*r) continue;
        put(world, x+a, y+h+j-2, z+b, B.BIRCH_LEAVES);
      }
    }
    put(world, x, y+h, z, B.BIRCH_LEAVES);
    return;
  }
  const h = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < h; i++) put(world, x, y + i, z, B.BIRCH_LOG, false);
  const top = y + h;
  for (let dy = -3; dy <= 1; dy++) {
    const r = dy >= 0 || dy === -3 ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r && rnd() < 0.6) continue;
      put(world, x + dx, top + dy, z + dz, B.BIRCH_LEAVES);
    }
  }
}
export function spruce(world, x, y, z, rnd) {
  if (world.format >= 9) {
    // Keep the 3-cell spill and the 13-log limit of the tapered trunk mesh.
    // Lower boughs follow the five fork angles in treeDetail.trunk. The
    // shorter intervening layers leave daylight between the branch tips.
    const h = 8 + Math.floor(rnd() * 6);
    const spread = 1.65 + rnd() * .73;
    const seed = hash2(x, z, 5731) * Math.PI * 2;
    for (let j = 0; j < h; j++) put(world, x, y+j, z, B.SPRUCE_LOG, false);
    for (let j = 2; j < h; j++) {
      const depth = (h - 1 - j) / (h - 3);
      const width = .77 + depth * spread;
      const core = j === h - 1 ? .97 : (j % 2 ? .46 : .68) * width;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
        if (!(a || b)) continue;
        const r = core + .6 * (rnd() - .5);
        if (a*a + b*b <= r*r) put(world, x+a, y+j, z+b, B.SPRUCE_LEAVES);
      }
      if (j % 2) continue;
      for (let i = 0; i < 5; i++) {
        const angle = seed + 2.4 * (y+j) + i * Math.PI * 2 / 5;
        const dx = Math.sin(angle), dz = Math.cos(angle);
        const reach = width * (.85 + .24 * rnd());
        for (let t = reach; t > .5; t -= .82) {
          put(world, x+Math.round(dx*t), y+j, z+Math.round(dz*t), B.SPRUCE_LEAVES);
        }
        if (j > 2 && reach > 1.65 && rnd() < .58) {
          put(world, x+Math.round(dx*reach), y+j-1, z+Math.round(dz*reach), B.SPRUCE_LEAVES);
        }
      }
    }
    put(world, x, y+h, z, B.SPRUCE_LEAVES);
    return;
  }
  if (world.format >= 6) {
    const h = 8 + Math.floor(rnd() * 5);
    for (let j = 0; j < h; j++) put(world, x, y+j, z, B.SPRUCE_LOG, false);
    for (let j = 2; j <= h; j++) {
      // A continuous leader above staggered whorls, with broad lower boughs.
      const radius = j === h ? .28 : j >= h-2 ? 1.26 + .25*(h-j-1)
        : 1.02 + (h-j)/(h-2)*1.93 - (j%2)*.66;
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
        if (a || b) {
          if (Math.hypot(a,b) > radius + (rnd() - .5) * .93) continue;
        }
        put(world, x+a, y+j, z+b, B.SPRUCE_LEAVES);
      }
    }
    return;
  }
  const h = 6 + Math.floor(rnd() * 4);
  for (let i = 0; i < h; i++) put(world, x, y + i, z, B.SPRUCE_LOG, false);
  let r = 2;
  for (let yy = y + 2; yy <= y + h + 1; yy++) {
    const rr = Math.max(0, r);
    for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) {
      if (Math.abs(dx) + Math.abs(dz) > rr + (rr > 1 ? 1 : 0)) continue;
      put(world, x + dx, yy, z + dz, B.SPRUCE_LEAVES);
    }
    r = (yy - y) % 2 === 0 ? r - 1 : r; if (r < 0) r = 1;
    if (yy > y + h - 2) r = 0;
  }
  put(world, x, y + h + 1, z, B.SPRUCE_LEAVES);
  put(world, x, y + h + 2, z, B.SPRUCE_LEAVES);
}
/** Savanna acacia: a leaning trunk that forks into flat, wide canopies. */
export function acacia(world, x, y, z, rnd) {
  const h = 4 + Math.floor(rnd() * 2);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const [ax, az] = dirs[Math.floor(rnd() * 4)];
  let tx = x, tz = z;
  for (let i = 0; i < h; i++) {
    if (i >= 2 && i < h - 1 && rnd() < 0.6) { tx += ax; tz += az; }
    put(world, tx, y + i, tz, B.LOG, false);
  }
  const canopy = (cx, cy, cz, r) => {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r) continue;
      put(world, cx + dx, cy, cz + dz, B.ACACIA_LEAVES);
    }
    for (let dx = -r + 1; dx <= r - 1; dx++) for (let dz = -r + 1; dz <= r - 1; dz++) if (Math.abs(dx) + Math.abs(dz) < r) put(world, cx + dx, cy + 1, cz + dz, B.ACACIA_LEAVES);
  };
  canopy(tx, y + h, tz, 3);
  if (rnd() < 0.6) {
    const bx = x - ax * 2, bz = z - az * 2;
    put(world, x - ax, y + 2, z - az, B.LOG, false); put(world, bx, y + 3, bz, B.LOG, false);
    canopy(bx, y + 4, bz, 2);
  }
}
/** Swamp oak: an oak with a wide, drooping crown. */
export function swampOak(world, x, y, z, rnd) {
  const h = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < h; i++) put(world, x, y + i, z, B.LOG, false);
  const top = y + h;
  for (let dy = -1; dy <= 1; dy++) {
    const r = dy === 1 ? 1 : 3;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r) continue;
      if (dy === -1 && Math.abs(dx) < 3 && Math.abs(dz) < 3) continue;
      put(world, x + dx, top + dy, z + dz, B.LEAVES);
    }
  }
  // hanging curtains of leaves
  for (let k = 0; k < 8; k++) {
    const a = rnd() * Math.PI * 2, hx = x + Math.round(Math.cos(a) * 3), hz = z + Math.round(Math.sin(a) * 3);
    const L = 1 + Math.floor(rnd() * 3);
    for (let i = 1; i <= L; i++) put(world, hx, top - 1 - i, hz, B.LEAVES);
  }
}
/** A cactus column. */
export function cactus(world, x, y, z, h) {
  for (let i = 0; i < h; i++) put(world, x, y + i, z, B.CACTUS);
}
