// Geometry attached to existing blocks, never written to the save or used for
// collisions. Only query the neighbouring cells also sent to the mesh worker.
import { B, LEAF_BLOCKS } from '../core/blocks.js';
import { oakProfile } from './trees.js';
import { hash2, mulberry32 } from '../core/rng.js';

const sprayTile = {
  [B.LEAVES]: 'oak_spray', [B.BIRCH_LEAVES]: 'birch_spray',
  [B.SPRUCE_LEAVES]: 'pine_spray', [B.ACACIA_LEAVES]: 'acacia_spray',
};
const profiles = [
  // spread, crown height, number of forks
  [2.1, 3.7, 4], [3.85, 1.55, 6], [3.25, 2.35, 5], [2.65, 3.1, 5],
];
const axes = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]];
const uv = ([u, v, right, bottom]) => [u, bottom, right, bottom, right, v, u, v];
const light = (l, shade, swing) => [shade, (l >> 4) / 15, (l & 15) / 15, swing];

export function treeDetail(solid, plants, uvOf, get, lightAt) {
  // A single two-sided, leaning fan softens exposed leaf edges. Root vertices
  // stay inside the crown even when wind moves the outer leaves.
  function spray(id, x, y, z, nx, ny, nz, width, reach, l, lean) {
    const dx = nz * width * .5, dz = -nx * width * .5;
    const tx = x + nx * reach + dx * lean, ty = y + ny, tz = z + nz * reach + dz * lean;
    const p = [x-dx,y,z-dz, x+dx,y,z+dz, tx+dx,ty,tz+dz, tx-dx,ty,tz-dz];
    const base = light(l, .72, .2), tip = light(l, 1, .76);
    const lights = [...base, ...base, ...tip, ...tip];
    const tex = uv(uvOf(sprayTile[id]));
    plants.quad(p, [nx * .45, .89, nz * .45], tex, lights, false);
    plants.quad(p, [-nx * .45, .89, -nz * .45], tex, lights, false, true);
  }

  function edge(id, x, y, z, face, n, l, inset) {
    const seed = 89 * y + 37 * face;
    const r = hash2(x, z, seed);
    if (r > (face === 3 ? .34 : .72)) return;
    const top = face === 2, vertical = n[1] !== 0;
    const angle = hash2(x, z, seed + 2) * Math.PI * 2;
    const nx = vertical ? Math.cos(angle) : n[0], nz = vertical ? Math.sin(angle) : n[2];
    const lift = vertical ? n[1] * (.47 + r * .6) : (id === B.SPRUCE_LEAVES ? -.55 : .48) + r * .34;
    spray(id, x + .5 + .32 * n[0], y + .5 + n[1] * .33 + inset * (vertical ? .8 : .53) - (vertical ? 0 : lift * .36),
      z + .5 + .32 * n[2], nx, lift, nz, 1.08, top ? .32 : .57 + r * .5, l, Math.sin(angle) * .55);
  }

  // Square, tapering limbs. Texture V follows the grain along the wood.
  function limb(a, b, r0, r1, l, bark = 'log_side') {
    const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2];
    const h = Math.hypot(dx, dz), len = Math.hypot(h, dy);
    const u = [dz/h, 0, -dx/h], v = [-dx*dy/(len*h), h/len, -dz*dy/(len*h)];
    const ring = (p, r) => axes.map(([i,,j]) => p.map((c,k) => c + r * ((i-j)*u[k] + (i+j)*v[k])));
    const start = ring(a, r0), end = ring(b, r1);
    const [left, top, right, bottom] = uvOf(bark);
    const tex = uv([left, top, left + (right - left) * r0 * 2, bottom]);
    const lights = [...light(l,.72,0), ...light(l,.72,0), ...light(l,.96,0), ...light(l,.96,0)];
    const normals = [v, u.map(t => -t), v.map(t => -t), u];
    for (let i = 0; i < 4; i++) {
      const j = (i+1)%4;
      const n = normals[i];
      solid.quad([...start[i], ...start[j], ...end[j], ...end[i]], n, tex, lights, false);
    }
  }

  // Interlocking tufts at the tips give each fork a distinct crown outline.
  function tuft(x, y, z, size, l, r) {
    const tex = uv(uvOf('leaves'));
    const lo = light(l, .66, .25), hi = light(l, 1, .25);
    const lights = [...lo, ...lo, ...hi, ...hi];
    const a = r() * Math.PI;
    for (let i = 0; i < 3; i++) {
      const angle = a + i * Math.PI / 3;
      const nx = Math.cos(angle), nz = Math.sin(angle);
      const dx = nz * size * .56, dz = -nx * size * .56;
      const y0 = y - size * .38, y1 = y + size * (.33 + r() * .22);
      const p = [x-dx,y0,z-dz, x+dx,y0,z+dz, x+dx*.68,y1,z+dz*.68, x-dx*.68,y1,z-dz*.68];
      solid.quad(p, [nx,0,nz], tex, lights, false);
      solid.quad(p, [-nx,0,-nz], tex, lights, false, true);
      spray(B.LEAVES, x, y, z, nx, size * .42, nz, size * .93, size * .54, l, r() - .5);
    }
  }

  function oak(x, y, z) {
    const cx = x + .5, cz = z + .5;
    const below = get(x, y-1, z), above = get(x, y+1, z);
    const r = mulberry32(Math.floor(hash2(x, z, 2903) * 4294967296));
    if (below === B.GRASS && above === B.LOG && get(x,y+2,z) === B.LOG) {
      for (const [dx,,dz] of axes) {
        const floor = get(x+dx, y-1, z+dz);
        const air = get(x+dx, y, z+dz);
        if (floor !== B.GRASS || (air !== B.AIR && air !== B.TALL_GRASS)) continue;
        const span = .81 + r() * .51;
        limb([cx + dx*.28,y + .36 + r()*.37,cz + dz*.28],
          [cx + dx*span,y-.06,cz + dz*span], .25, .08, lightAt(x+dx,y,z+dz));
      }
    }
    if (above !== B.LEAVES || below !== B.LOG || get(x,y-2,z) !== B.LOG) return;
    const [spread, height, forks] = profiles[oakProfile(x, z)];
    const angle = r() * Math.PI * 2;
    const l = lightAt(x, y+1, z);
    for (let i = 0; i < forks; i++) {
      const a = angle + (i + r() * .42) * Math.PI * 2 / forks;
      const dx = Math.cos(a), dz = Math.sin(a);
      const reach = spread * (.8 + .24 * r());
      const y0 = y - 1.48 + .43 * r();
      const elbow = [cx + dx*reach*.51, y0 + .47 + r()*.27, cz + dz*reach*.51];
      const end = [cx + dx*reach, y + .18 + height * r() * .48, cz + dz*reach];
      const clear = p => {
        const id = get(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]));
        return id === B.AIR || LEAF_BLOCKS.has(id);
      };
      if (!clear(elbow) || !clear(end)) continue;
      limb([cx,y0,cz], elbow, .31, .21, l);
      limb(elbow, end, .22, .105, l);
      const fork = [end[0] - dz*.74 - dx*.61, end[1] + .72, end[2] + dx*.74 - dz*.61];
      limb(elbow, fork, .155, .085, l);
      tuft(...end, 1.65 + r() * .57, l, r);
      tuft(...fork, 1.7, l, r);
    }
    if (height > 2) {
      tuft(cx + .4, y + height, cz - .22, 2.2, l, r);
      tuft(cx - .65, y + height - .58, cz + .26, 1.9, l, r);
    }
  }
  // Taper only trees with roots in soil and a living crown. Timber walls
  // and detached logs use their full square cross section.
  function trunk(id, x, y, z) {
    const pine = id === B.SPRUCE_LOG;
    const leaf = pine ? B.SPRUCE_LEAVES : B.BIRCH_LEAVES;
    let base = y, top = y;
    while (base > y-13 && get(x,base-1,z) === id) base--;
    while (top < y+13 && get(x,top+1,z) === id) top++;
    const ground = get(x,base-1,z);
    if (top-base < 3 || top-base > 12 || get(x,top+1,z) !== leaf ||
        (ground !== B.GRASS && ground !== B.DIRT && ground !== B.SNOW)) return null;
    const seed = hash2(x,z,5731) * Math.PI * 2;
    const ring = i => {
      const t = (i-base)/(top-base+1), bend = pine ? .08 : .28;
      const r = (pine ? .36 : .296) - .16 * t + (i === base ? .09 : 0);
      return [x+.5+Math.sin(seed)*bend*t, z+.5+Math.cos(seed)*bend*t, r];
    };
    const low = ring(y), high = ring(y+1);
    const depth = top-y;
    if (pine ? y > base+1 && (y-base)%2 === 0 : depth > 0 && depth < 4) {
      const count = pine ? 5 : 2;
      for (let j = 0; j < count; j++) {
        const angle = seed + 2.4*y + j*2*Math.PI/count;
        const dx = Math.sin(angle), dz = Math.cos(angle);
        const span = pine ? .72 + 1.87*depth/(top-base) : 1.25 + .85*hash2(x,z,y+j);
        const [cx,cz] = low, l = lightAt(x+Math.round(dx),y,z+Math.round(dz));
        const ex = cx+span*dx, ez = cz+span*dz, ey = y + (pine ? .17 : 1.57);
        const dest = get(Math.floor(ex),Math.floor(ey),Math.floor(ez));
        if (dest !== B.AIR && !LEAF_BLOCKS.has(dest)) continue;
        const mid = [cx+.56*span*dx, y+(pine ? .45 : .92), cz+.56*span*dz];
        limb([cx,y+.37,cz], mid, .14, .095, l, pine ? 'spruce_log_side' : 'birch_log_side');
        limb(mid, [ex,ey,ez], .10, .05, l, 'spruce_log_side');
        spray(leaf, ex, ey, ez, dx, pine ? -.48 : -1.18, dz, pine ? 1.6 : 1.14, .58, l, .17);
        spray(leaf, ex, ey, ez, dz, -.69, -dx, 1.1, .5, l, -.32);
      }
    }
    return [low, high];
  }
  return { edge, oak, trunk };
}
