// A complete site fits inside a single chunk. The doorway faces downslope,
// and two bends separate daylight at the entrance from the burial chamber.
import { B, BIOME_BLOCKS, WATER_IDS } from '../core/blocks.js';
import { hash2 } from '../core/rng.js';

export const CAVES = {
  barrow: { name: 'Курган стылых клинков', trim: B.MOSSY_COBBLE, seal: B.SKULL_BLOCK },
  rime: { name: 'Грот синего льда', trim: B.PACKED_ICE, seal: B.AMETHYST, guardian: 'rime_wisp' },
  cinder: { name: 'Кузня под горой', trim: B.DARK_STONE, seal: B.MAGMA, guardian: 'ember_sentinel' },
};

const RESERVED = new Set([B.CHEST, B.SPAWNER, B.LADDER, B.STONE_BRICKS, B.PLANKS,
  B.BOOKSHELF, B.LAVA, B.IRON_BARS, B.BEDROCK]);

export function treasureCave(gen, x0, z0, cols, blocks, idx) {
  const { world, seed } = gen;
  const X = x0 + 8, Z = z0 + 8, center = cols[136];
  if (center.dist < 54 || center.h < gen.sea || X + 7 >= world.size || Z + 7 >= world.size) return;
  if (gen.boulders.some(b => Math.abs(b.x-X) <= 9 && Math.abs(b.z-Z) <= 9)) return;
  const rnd = (x, z, salt = 0) => hash2(X+x, Z+z, seed+7531+salt);
  const mirror = rnd(0, 0, 8) < .5 ? 1 : -1;
  let dx, dz, h, best = -Infinity;
  // Test the centre and both edges of the approach. Keep the last step
  // within one block of the undisturbed ground outside the arch.
  for (const [ax, az] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    const at = (x,z) => cols[136 + ax*mirror*x - az*z + 16*(az*mirror*x + ax*z)].h;
    const base = at(-2,-7);
    if (base < gen.sea || base > world.height-12 || Math.abs(base-center.h) > 5 ||
        Math.abs(at(-3,-7)-base) > 1 || Math.abs(at(-1,-7)-base) > 1) continue;
    const slope = at(-2,4) - base + rnd(ax,az);
    if (slope > best) { best = slope; dx = ax; dz = az; h = base; }
  }
  if (best === -Infinity) return;
  // Reject a site before writing anything, including spawner metadata.
  for (let v=-7; v<=7; v++) for (let u=-7; u<=7; u++) {
    const c = cols[136+u+16*v];
    if (c.dist < 44 || c.h < gen.sea || c.h < h-4 || c.h > h+10 || gen.dungeons.castleAt(X+u,Z+v)) return;
    const base = idx(X+u,h,Z+v);
    for (let y=-21; y<=10; y++) {
      const id = blocks[base+256*y];
      if (RESERVED.has(id) || WATER_IDS[id]) return;
    }
  }

  const wx = (x,z) => X + dx*mirror*x - dz*z;
  const wz = (x,z) => Z + dz*mirror*x + dx*z;
  const col = (x,z) => cols[wx(x,z)-x0 + 16*(wz(x,z)-z0)];
  const put = (x,y,z,id) => { blocks[idx(wx(x,z),h+y,wz(x,z))] = id; };
  const stack = (x,z,lo,hi,id) => {
    for (let y=lo; y<=hi; y++) put(x,y,z,id);
  };
  const region = center.b, r = rnd(7,3);
  const tier = r < .36 ? 'barrow' : (region === 9 || (region !== 4 && region !== 6 && r < .68)) ? 'rime' : 'cinder';
  const { trim, seal, guardian } = CAVES[tier];
  const rock = (x,z) => rnd(x,z,1) < .33 ? B.STONE : BIOME_BLOCKS[col(x,z).b];
  // Irregular rock mantle over the cut, with the local soil on its crown.
  for (let z=-6; z<=5; z++) for (let x=-7; x<=5; x++) {
    const d = Math.hypot((x+1.4)*.93, z+.9);
    const roof = Math.floor(7.7 - d*1.04 + 1.8*rnd(x,z,4));
    const c = col(x,z);
    if (roof <= 0 || roof < c.h-h) continue;
    stack(x,z,c.h-h,roof-1,B.STONE);
    put(x,roof,z, d < 4 && z > -3 ? gen.surfaceTop(wx(x,z),wz(x,z),h+roof,c.b) : rock(x,z));
    stack(x,z,roof+1,Math.min(16,world.height-1-h),B.AIR);
  }
  // Stepped stone arch with paired beacons flanking the trail.
  for (let x=-5; x<=1; x++) {
    const a = Math.abs(x+2);
    for (let z=-7; z<=-4; z++) {
      stack(x,z,Math.min(0,col(x,z).h-h),0,a < 2 ? B.PATH : B.COBBLESTONE);
      stack(x,z,1,Math.min(16,world.height-1-h),B.AIR);
    }
    const sill = [5,5,4,1][a];
    stack(x,-4,sill,5-Math.floor(a/2),trim);
    put(x,5-Math.floor(a/2),-4, a ? B.CRACKED_BRICKS : seal);
    if (a === 3) {
      stack(x,-5,1,3,B.STONE_BRICKS);
      put(x,4,-5,rock(x,-5));
      put(x,1,-6,trim); put(x,2,-6,B.LANTERN);
    }
  }
  // Three-wide switchback. Landings are level so that the inner corner of
  // a turn never overwrites a stair in the other direction.
  const step = (x,y,z) => {
    put(x,y,z,rnd(x,z,3) < .7 ? B.STONE : B.CRACKED_BRICKS);
    stack(x,z,y+1,y+4+Math.floor(rnd(x,z,6)*2),B.AIR);
  };
  for (let a=-1; a<=1; a++) {
    for (let z=-3; z<=6; z++) step(-2+a,-Math.min(8,z+4),z);
    for (let x=0; x<=2; x++) step(x,-10-x,5+a);
    for (let z=6; z>=-3; z--) step(4+a,-13-Math.max(0,4-z),z);
  }
  // Make the last step on each side of the first corner a single rise.
  for (let z=4; z<=6; z++) step(-1,-9,z);
  for (const [x,y,z] of [[-4,-2,-1],[0,-5,2],[-2,-7,6],[1,-10,3],[5,-12,5],[2,-15,1]]) {
    put(x,y,z,B.GLOW_MOSS);
  }
  // A high domed chamber, open into neighbouring natural passages. Preserve
  // the stairs along the right-hand wall and a clear central aisle.
  for (let z=-7; z<=2; z++) for (let x=-7; x<=6; x++) {
    if (x >= 3 && z >= -3) continue;
    const edge = (x+.8)**2*.075 + (z+2.5)**2*.18;
    const roof = Math.floor(8.8 - edge + rnd(x,z,9)*1.5);
    if (roof < 2) continue;
    put(x,-20,z,rnd(x,z,7) < .22 ? trim : B.STONE);
    stack(x,z,-19,-20+roof,B.AIR);
    if (edge > 3 && rnd(x,z,11) < .24) put(x,-20+roof,z,rock(x,z));
  }
  for (const x of [-5,-1]) {
    stack(x,-5,-19,-16,trim);
    put(x,-16,-5,seal);
    stack(x,-4,-19,-18,trim);
    put(x,-17,-4,B.TORCH);
  }
  if (tier === 'barrow') {
    for (const x of [-5,-2,1]) {
      stack(x,1,-19,-17,B.CRACKED_BRICKS);
      put(x,-19,0,B.DARK_STONE);
      put(x,-18,0,B.SKULL_BLOCK);
    }
  } else if (tier === 'rime') {
    for (const x of [-5,-3,-2,0,1,2]) {
      stack(x,1,-19,-18+Math.floor(rnd(x,1,12)*4),B.PACKED_ICE);
      put(x,-19,0,B.AMETHYST);
    }
  } else {
    for (let x=-4; x<=2; x++) {
      stack(x,1,-19,-17,B.DARK_STONE);
      put(x,-19,0,B.DARK_STONE);
      put(x,-18,0,x%2 ? B.FURNACE : B.IRON_BARS);
    }
  }
  for (let x=-4; x<=-2; x++) put(x,-19,-3,B.MARBLE);
  put(-3,-18,-3,B.CHEST);
  for (let x=-5; x<=-1; x++) put(x,-15,-5,B.STONE_BRICKS);
  put(-3,-15,-5,B.LANTERN);
  const chest = { x: wx(-3,-3), y: h-18, z: wz(-3,-3) };
  world.chestTier.set(world.index(chest.x,chest.y,chest.z),tier);
  function cage(x,type) {
    const z = -1, y = -19;
    put(x,y,z,B.SPAWNER);
    const sp = { x: wx(x,z), y: h+y, z: wz(x,z), type, cap: 1, hp: 1, radius: 11, interval: 24 };
    world.spawners.set(world.index(sp.x,sp.y,sp.z),sp);
  }
  cage(-5,'draugr');
  if (guardian) cage(1,guardian);
  world._meta(X,Z).grotto = { x: wx(-2,-5), y: h, z: wz(-2,-5), tier, chest };
  return 'treasure';
}
