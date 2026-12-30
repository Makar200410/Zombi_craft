// Builds chunk geometry buffers (world-space positions) with smooth lighting + ambient occlusion.
// Output buckets: solid (opaque + cutout cubes), plants (cross sprites, double sided), water, glass.
import { DataUtils } from 'three';
import { BLOCKS, B, LEAF_BLOCKS, WATER_IDS } from '../core/blocks.js';
import { bevelFace } from './bevel.js';
import { treeDetail } from './treeDetail.js';
import { hash2, Simplex } from '../core/rng.js';
import { CHUNK, SECTION, LIGHT_BLOCKING, SOLID } from './World.js';
import { cornerHeight, waterFlow } from './waterShape.js';

// face: n (normal), u, v (tangent axes, u×v=n), base corner
const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], base: [1, 0, 1], tile: 'side' },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], base: [0, 0, 0], tile: 'side' },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], base: [0, 1, 1], tile: 'top' },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], base: [0, 0, 0], tile: 'bottom' },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], base: [0, 0, 1], tile: 'side' },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], base: [1, 0, 0], tile: 'side' },
];
const SHAPE = new Uint8Array(256);   // 0 none, 1 cube, 2 cross, 3 liquid
const RENDER = new Uint8Array(256);  // 0 none, 1 opaque, 2 cutout, 3 transparent
const ROCK = new Set([B.STONE, B.SNOW, B.GRAVEL]);
// -2 in the material channel selects fine rock strata. Water has a separate
// shader and distant alpine faces override this tag with the slope flag (-1).
const STRATA = new Set([B.STONE, B.GRAVEL, B.COBBLESTONE, B.DARK_STONE, B.MOSSY_COBBLE,
  B.SANDSTONE, B.MEADOW_CHALK, B.MOSS_AGATE, B.BLUE_GRANITE, B.SHELL_LIMESTONE,
  B.BANDED_SANDSTONE, B.RED_LATERITE, B.FROST_QUARTZ]);
const meadow = new Simplex(7619);
for (const b of BLOCKS) if (b) {
  SHAPE[b.id] = b.shape === 'cube' ? 1 : b.shape === 'cross' ? 2 : b.shape === 'liquid' ? 3 : 0;
  RENDER[b.id] = b.render === 'opaque' ? 1 : b.render === 'cutout' ? 2 : b.render === 'transparent' ? 3 : 0;
}

class Bucket {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.light = []; this.idx = []; this.count = 0; }
  quad(p, n, uvs, l, flip, reverse = false) {
    const c = this.count;
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      this.nrm.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i * 2], uvs[i * 2 + 1]);
      this.light.push(l[i * 4], l[i * 4 + 1], l[i * 4 + 2], l[i * 4 + 3]);
    }
    if (reverse) this.idx.push(c, c + 2, c + 1, c, c + 3, c + 2);
    else if (flip) this.idx.push(c + 1, c + 2, c + 3, c + 1, c + 3, c);
    else this.idx.push(c, c + 1, c + 2, c, c + 2, c + 3);
    this.count += 4;
  }
  result(compact) {
    if (!this.count) return null;
    // World positions need full precision at 16 km. Normals, atlas UVs and
    // lighting fit in 15 bytes instead of 36, including negative foam weights.
    let normal, uv, light;
    if (compact) {
      normal = new Int8Array(this.nrm.length);
      uv = new Uint16Array(this.uv.length);
      light = new Uint16Array(this.light.length);
      for (let i = 0; i < normal.length; i++) normal[i] = Math.round(this.nrm[i] * 127);
      for (let i = 0; i < uv.length; i++) uv[i] = Math.round(this.uv[i] * 65535);
      for (let i = 0; i < light.length; i++) light[i] = DataUtils.toHalfFloat(this.light[i]);
    } else {
      normal = new Float32Array(this.nrm);
      uv = new Float32Array(this.uv);
      light = new Float32Array(this.light);
    }
    return {
      position: new Float32Array(this.pos), normal, uv, light,
      index: this.count > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx),
    };
  }
}

/** Geometry of one section (SECTION blocks high) of a chunk. Returns the buckets and whether any sky light reaches it. */
export function meshChunk(world, cx, cz, sy, atlas, opts = {}) {
  const lowDetail = !!opts.lowDetail;
  const ultra = !!opts.ultra && !lowDetail;
  const distant = ultra && opts.details === false, detailed = ultra && !distant;
  const rounded = detailed && !!opts.rounded;
  const fancyLeaves = opts.fancyLeaves !== false && !distant;
  const size = world.size, HEIGHT = world.height, N = world.chunksX, cols = world.cols, lcols = world.lcols;
  const solid = new Bucket(), plants = new Bucket(), water = new Bucket(), glass = new Bucket();
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const x1 = Math.min(size, x0 + CHUNK), z1 = Math.min(size, z0 + CHUNK);
  const y0 = sy * SECTION, y1 = Math.min(HEIGHT, y0 + SECTION);
  const own = cols[cz * N + cx];
  const uvCache = new Map();
  const uvOf = (name) => { let r = uvCache.get(name); if (!r) { r = atlas.uv(name); uvCache.set(name, r); } return r; };
  if (!own) return { solid: null, plants: null, water: null, glass: null, sky: true };

  const get = (x, y, z) => {
    if (y < 0) return B.BEDROCK;
    if (y >= HEIGHT || x < 0 || z < 0 || x >= size || z >= size) return 0;
    const c = cols[(z >> 4) * N + (x >> 4)];
    return c ? c[(x & 15) + 16 * ((z & 15) + 16 * y)] : 0;
  };
  const lightAt = (x, y, z) => {
    if (y >= HEIGHT) return 0xF0;
    if (y < 0 || x < 0 || z < 0 || x >= size || z >= size) return 0xF0;
    const c = lcols[(z >> 4) * N + (x >> 4)];
    return c ? c[(x & 15) + 16 * ((z & 15) + 16 * y)] : 0;
  };
  const occ = (x, y, z) => LIGHT_BLOCKING[get(x, y, z)];
  const solidAt = (id) => SOLID[id];
  const trees = detailed && fancyLeaves ? treeDetail(solid, plants, uvOf, get, lightAt) : null;
  const flow = { x: 0, z: 0, fall: false };

  const P = new Array(12), UV = new Array(8), L = new Array(16);
  const aoArr = [0, 0, 0, 0];
  const normalCache = ultra && !rounded && world.format >= 9 && y1 > world.sea + 13 ? new Map() : null;
  let skySeen = 0;

  for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
    const id = own[(x & 15) + 16 * ((z & 15) + 16 * y)];
    if (id === 0) continue;
    const shape = SHAPE[id], render = RENDER[id];
    const def = BLOCKS[id];
    if (shape === 2) { if (!((lowDetail || distant) && id === B.TALL_GRASS)) crossQuads(x, y, z, id); continue; }
    if (def.noMesh) continue;
    const foliage = trees && LEAF_BLOCKS.has(id);
    // Air beneath an overhanging crown exposes its branches. Recess only
    // the underside, keeping isolated hedge blocks and their top faces intact.
    const lift = foliage && get(x, y-1, z) === B.AIR && get(x, y+1, z) === id
      ? .45 + .43 * hash2(x, z, y + 543) : 0;
    const trunk = trees && (id === B.BIRCH_LOG || id === B.SPRUCE_LOG) ? trees.trunk(id, x, y, z) : null;
    const leader = foliage && id === B.SPRUCE_LEAVES && get(x,y-1,z) === B.SPRUCE_LOG && !get(x,y+1,z);
    if (trees && id === B.LOG) trees.oak(x, y, z);
    const isLiquid = shape === 3, isLava = id === B.LAVA, isWater = WATER_IDS[id] === 1;
    // water: sloped surface (corner heights like Minecraft) and a flow direction for the animated current
    let flowA = 0, flowS = 0, waterTop = false;
    if (isWater) {
      waterTop = !WATER_IDS[get(x, y + 1, z)];
      waterFlow(get, solidAt, x, y, z, flow);
      const len = Math.hypot(flow.x, flow.z);
      flowS = Math.min(1, len * 1.6);
      flowA = flowS > 0.02 ? ((Math.atan2(flow.z, flow.x) / (Math.PI * 2)) + 1) % 1 : 0;
    }
    const rock = ultra && STRATA.has(id);
    const emissive = (def.light > 0 && shape === 1 && id !== B.GLOW_MOSS && id !== B.AMETHYST) || isLava;   // moss & geodes only light their surroundings
    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const nx = x + F.n[0], ny = y + F.n[1], nz = z + F.n[2];
      const nb = get(nx, ny, nz);
      // visibility rules
      if (isLiquid) {
        if (nb === id || (isWater && WATER_IDS[nb])) continue;
        if (LIGHT_BLOCKING[nb]) continue;
        if (f !== 2 && nb !== 0 && SHAPE[nb] === 1 && RENDER[nb] !== 3) continue;
      } else {
        // A tapered log no longer occludes a full cell. Keep the soil beneath
        // it and walls alongside it, including across mesh-section boundaries.
        if (LIGHT_BLOCKING[nb]) {
          const beside = F.n[1] === 0;
          const log = trees && (nb === B.BIRCH_LOG || nb === B.SPRUCE_LOG);
          if (!(beside && trunk) && !(log && (beside || id !== nb))) continue;
        }
        if (nb === id && (render === 3 || (render === 2 && !fancyLeaves))) continue;
      }
      // Retain one layer of internal foliage for depth through the cutouts.
      if (foliage && nb === id && (f & 1)) continue;
      // tile uv
      const alpineSnow = ultra && id === B.SNOW && y > world.sea + 25;
      // On a single step the turf follows the slope. Taller cliffs expose soil.
      const turf = world.format >= 9 && id === B.GRASS && F.n[1] === 0 &&
        y > world.sea + 4 && get(nx, ny - 1, nz) === B.GRASS;
      const t = uvOf(isLiquid && !isLava ? 'water' : alpineSnow ? 'snow' : turf ? def.tiles.top : def.tiles[F.tile]);
      // Break up repeating grass tiles. Noise in world coordinates groups the short tufts
      // across chunk seams, without adding any plants to the world's block data.
      let turn = foliage ? Math.floor(hash2(x, z, y * 71 + f) * 4) : 0;
      if (foliage && opts.leafDetail !== 0 && nb === B.AIR) trees.edge(id, x, y, z, f, F.n, lightAt(nx, ny, nz), lift);
      if (ultra && f === 2 && (id === B.GRASS || id === B.DRY_GRASS || id === B.JUNGLE_GRASS)) {
        turn = Math.floor(hash2(x, z, 5621) * 4);
        if (detailed && nb === B.AIR && ny < HEIGHT && (lightAt(x, ny, z) >> 4) >= 14) {
          const density = (id === B.DRY_GRASS ? .32 : .66) + .41 * meadow.noise2(x * .112, z * .112);
          if (hash2(x, z, 7619) < density) crossQuads(x, ny, z, B.TALL_GRASS, true);
        }
      }
      // Mirror individual lengths of clay and timber to break up repeated marks.
      if (ultra && F.n[1] === 0 && (id === B.WATTLE || id === B.PLANKS || id === B.THATCH) &&
          hash2(x, z, 741 + y) < .5) turn = -1;
      // corner positions
      let top = 1;
      if (isLava && get(x, y + 1, z) !== id) top = 0.875;
      for (let c = 0; c < 4; c++) {
        const a = (c === 1 || c === 2) ? 1 : 0, b = (c >= 2) ? 1 : 0;
        let px = x + F.base[0] + F.u[0] * a + F.v[0] * b;
        let py = y + F.base[1] + F.u[1] * a + F.v[1] * b;
        let pz = z + F.base[2] + F.u[2] * a + F.v[2] * b;
        if (trunk) {
          const [cx, cz, radius] = trunk[py - y];
          px = cx + (px - x - .5) * radius * 2;
          pz = cz + (pz - z - .5) * radius * 2;
        }
        if (leader && py > y) {
          px = x+.5 + (px-x-.5)*.24;
          pz = z+.5 + (pz-z-.5)*.24;
          py += .42;
        }
        if (lift && py === y) py += lift;
        if (isLiquid && py > y + 0.5) py = y + (isWater ? (waterTop ? cornerHeight(get, solidAt, px, y, pz) : 1) : top);
        P[c * 3] = px; P[c * 3 + 1] = py; P[c * 3 + 2] = pz;
        const uv = (turn < 0 ? c ^ 1 : (c + turn) & 3) * 2;
        UV[uv] = a ? t[2] : t[0];
        UV[uv + 1] = b ? t[1] : t[3];
        // AO + smooth light: sample the 4 cells in front of this vertex
        const su0 = a ? F.u[0] : -F.u[0], su1 = a ? F.u[1] : -F.u[1], su2 = a ? F.u[2] : -F.u[2];
        const sv0 = b ? F.v[0] : -F.v[0], sv1 = b ? F.v[1] : -F.v[1], sv2 = b ? F.v[2] : -F.v[2];
        const s1 = occ(nx + su0, ny + su1, nz + su2), s2 = occ(nx + sv0, ny + sv1, nz + sv2);
        const cc = occ(nx + su0 + sv0, ny + su1 + sv1, nz + su2 + sv2);
        const ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + cc);
        aoArr[c] = ao;
        let sky = 0, blk = 0, cnt = 0;
        const l0 = lightAt(nx, ny, nz); sky += l0 >> 4; blk += l0 & 15; cnt++; skySeen |= l0 >> 4;
        if (!s1) { const l = lightAt(nx + su0, ny + su1, nz + su2); sky += l >> 4; blk += l & 15; cnt++; }
        if (!s2) { const l = lightAt(nx + sv0, ny + sv1, nz + sv2); sky += l >> 4; blk += l & 15; cnt++; }
        if (!cc && !(s1 && s2)) { const l = lightAt(nx + su0 + sv0, ny + su1 + sv1, nz + su2 + sv2); sky += l >> 4; blk += l & 15; cnt++; }
        L[c * 4] = isWater ? flowA : render === 3 ? 1 : (0.45 + 0.55 * ao / 3);
        L[c * 4 + 1] = sky / cnt / 15;
        L[c * 4 + 2] = blk / cnt / 15;
        // water: w = 0.4 + current strength (1.4 = pouring down the sides), read by the water shader
        L[c * 4 + 3] = isWater ? (flow.fall && f !== 2 && f !== 3 ? 1.4 : flowS > 0.02 ? 0.4 + flowS * 0.9 : 0) : emissive ? 2 : rock ? -2 : (render === 2 ? 0.25 : 0);
        if (ultra && isWater && f === 2 && flowS <= 0.02) {
          // Still surfaces don't need the current vector. Sample the four cells at this corner
          // so banks (negative w) and depth (x) interpolate continuously across chunk borders.
          let bank = 0, deep = 0;
          for (let k = 0; k < 4; k++) {
            const wx = px - (k & 1), wz = pz - (k >> 1);
            if (solidAt(get(wx, y, wz))) bank++;
            else if (WATER_IDS[get(wx, y - 1, wz)]) deep++;
          }
          L[c * 4] = deep * 0.25;
          L[c * 4 + 3] = -bank * 0.25;
        }
      }
      const flip = aoArr[0] + aoArr[2] < aoArr[1] + aoArr[3];
      const bucket = isLava ? solid : isLiquid ? water : render === 3 ? glass : solid;   // lava is opaque and glows
      if (rounded && render === 1 && !isLiquid && !trunk &&
          bevelFace(solid, occ, x, y, z, F, P, UV, L, flip)) continue;
      // Smooth distant highland lighting over stairs. Each vertex has the same
      // density gradient on either side of the chunk border. No collision changes.
      const slope = ultra && !rounded && y > world.sea + 13 && (ROCK.has(id) || (normalCache && id === B.GRASS));
      if (slope) for (let i = 3; i < 16; i += 4) L[i] = -1;
      bucket.quad(P, F.n, UV, L, flip);
      if (slope) smoothSlope(bucket, P, occ, normalCache);
    }
    // Cosmetic branch-tip clusters at the outside of a canopy. No world data,
    // collision, harvesting or chunk generation changes. One bounded cluster per leaf cell.
    if (foliage && opts.leafDetail === 2 && hash2(x + y * 11, z, 938) < .36) {
      const dirs = [[1,0], [0,1], [-1,0], [0,-1]];
      const start = Math.floor(hash2(x + y * 17, z, 891) * 4);
      for (let side = 0; side < 4; side++) {
        const [dx, dz] = dirs[(start + side) & 3];
        const ax = x + dx, az = z + dz;
        if (get(ax, y, az) !== B.AIR || (lightAt(ax, y, az) >> 4) < 9) continue;
        const v = hash2(x, z + y * 13, 197), r = .18 + .11 * v, h = .42 + .22 * v;
        addCross(x + .5 + dx * .50, y + .16 + v * .16, z + .5 + dz * .50, r, r * .8, h, uvOf(def.tiles.side), lightAt(ax, y, az));
        break;
      }
    }
  }

  function crossQuads(x, y, z, id, tuft = false) {
    let tile = BLOCKS[id].tiles.side;
    if (ultra && id === B.TALL_GRASS) {
      const ground = get(x, y - 1, z);
      const moisture = meadow.noise2(x * .067 + 29, z * .067);
      const pick = hash2(x, z, 522);
      if (ground === B.DRY_GRASS || (moisture < -.25 && pick < (tuft ? .15 : .49))) tile = 'wild_oats';
      else if (pick > (tuft ? .93 : .81) || ground === B.JUNGLE_GRASS) tile = 'fern';
      else if (tuft || pick < .25) tile = 'meadow';
    }
    const t = uvOf(tile);
    const l = lightAt(x, y, z);
    skySeen |= l >> 4;
    const flower = id === B.FLOWER_RED || id === B.FLOWER_YELLOW;
    if (ultra && (id === B.TALL_GRASS || flower)) {
      const angle = hash2(x, z, 5612) * Math.PI * 2;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const scale = hash2(x, z, 3645);
      const h = tuft ? .25 + .25 * scale : .74 + .26 * scale;
      const radius = flower ? .36 + .1 * scale : tuft ? .32 + .17 * scale : .46 + .04 * scale;
      const offset = flower ? 0.5 - radius : .24;
      const mx = x + 0.5 + offset * (hash2(x, z, 452) * 2 - 1);
      const mz = z + 0.5 + offset * (hash2(x, z, 451) * 2 - 1);
      addCross(mx, y, mz, dx * radius, dz * radius, h, t, l);
      if (tuft && opts.leafDetail === 2 && scale > .58) {
        // One outlying fan breaks up regular X silhouettes on the highest preset.
        addCross(mx + .23 * dz, y, mz - .23 * dx, (dx+dz)*.16, (dz-dx)*.16, h*.78, uvOf('meadow'), l);
      }
      // Low blades between clumps soften the gaps without adding harvestable blocks.
      if (id === B.TALL_GRASS && !tuft) {
        addCross(x + .5 - dz * .29, y, z + .5 + dx * .29, (dx + dz) * .27, (dz - dx) * .27,
          .29 + .15 * scale, uvOf('meadow'), l);
      }
      // A shorter companion flower within the same harvestable block.
      if (flower && hash2(x, z, 151) < 0.4) {
        addCross(x + 0.5 - dx * 0.27, y, z + 0.5 - dz * 0.27, (dx - dz) * 0.15, (dz + dx) * 0.15, h * 0.66, t, l);
      }
      return;
    }
    const isTorch = id === B.TORCH;
    const d = isTorch ? 0.15 : 0.35;
    // jitter plant position a little for natural look
    const jx = isTorch ? 0 : (((x * 73856093) ^ (z * 19349663)) & 7) / 7 * 0.2 - 0.1;
    const jz = isTorch ? 0 : (((x * 83492791) ^ (z * 2654435761)) & 7) / 7 * 0.2 - 0.1;
    addCross(x + 0.5 + jx, y, z + 0.5 + jz, d, d, isTorch ? 0.7 : 1, t, l, isTorch);
  }

  function addCross(mx, y, mz, dx, dz, h, t, l, isTorch = false) {
    const sky = (l >> 4) / 15, blk = (l & 15) / 15;
    const normalScale = 0.3 / Math.hypot(dx, dz);
    UV[0] = t[0]; UV[1] = t[3]; UV[2] = t[2]; UV[3] = t[3]; UV[4] = t[2]; UV[5] = t[1]; UV[6] = t[0]; UV[7] = t[1];
    if (isTorch) { UV[5] = t[1] + (t[3] - t[1]) * 0.3; UV[7] = UV[5]; }
    for (let c = 0; c < 4; c++) {
      L[c * 4] = c < 2 ? 0.8 : 1;
      L[c * 4 + 1] = sky;
      L[c * 4 + 2] = blk;
      L[c * 4 + 3] = isTorch ? 2 : (c >= 2 ? h : 0);
    }
    for (let side = 0; side < 2; side++) {
      const rx = side ? dz : dx, rz = side ? -dx : dz;
      const ax = mx - rx, az = mz - rz, bx = mx + rx, bz = mz + rz;
      P[0] = ax; P[1] = y; P[2] = az;
      P[3] = bx; P[4] = y; P[5] = bz;
      P[6] = bx; P[7] = y + h; P[8] = bz;
      P[9] = ax; P[10] = y + h; P[11] = az;
      const nx = rz * normalScale, nz = -rx * normalScale;
      plants.quad(P, [nx, 0.9, nz], UV, L, false);
      // back side: same vertices, reversed winding, same (upward) normal so both sides light identically
      plants.quad(P, [-nx, 0.9, -nz], UV, L, false, true);
    }
  }

  return { solid: solid.result(opts.compact), plants: plants.result(opts.compact), water: water.result(opts.compact), glass: glass.result(opts.compact), detailed, rounded, sky: skySeen > 0 };
}

// The outward normal is the gradient of the eight surrounding solid/air cells.
function smoothSlope(bucket, p, occ, cache) {
  for (let k = 0; k < 12; k += 3) {
    const x = p[k], y = p[k+1], z = p[k+2];
    const j = bucket.nrm.length - 12 + k;
    // Reuse the normal shared by up to six faces. These are integer corners
    // within one section, so five bits per horizontal coordinate suffice.
    const key = (x & 31) + 32*(z & 31) + 1024*y;
    const cached = cache?.get(key);
    if (cached !== undefined) {
      for (let n = 0; n < 3; n++) bucket.nrm[j+n] = bucket.nrm[cached+n];
      continue;
    }
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < 8; i++) {
      const a = i & 1, b = (i >> 1) & 1, c = i >> 2;
      const dx = 2*a-1, dy = 2*b-1, dz = 2*c-1;
      let weight = occ(x-a, y-b, z-c);
      // The worker includes a two-block margin. Sample one extra cell
      // on each axis to soften the horizontal stripes of a terraced slope.
      if (cache) weight += occ(x-a-dx, y-b, z-c) + occ(x-a, y-b-dy, z-c) + occ(x-a, y-b, z-c-dz);
      nx += dx*weight; ny += dy*weight; nz += dz*weight;
    }
    const length = Math.sqrt(nx*nx + ny*ny + nz*nz);
    if (!length) continue;
    cache?.set(key, j);
    bucket.nrm[j] = nx / length;
    bucket.nrm[j+1] = ny / length;
    bucket.nrm[j+2] = nz / length;
  }
}
