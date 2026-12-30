// Rotated, chunk-local wilderness sites with a private random stream.
import { B, BLOCKS } from '../core/blocks.js';
import { treasureCave } from './treasureCaves.js';
import { hash2 } from '../core/rng.js';

export function landmark(gen, x0, z0, cols, blocks, idx) {
  const roll = hash2(x0, z0, gen.seed + 15839);
  if (roll >= .33 || !cols[238]) return;
  const cave = roll < .108, X = x0 + 8, Z = z0 + 8;
  const center = cols[136], h = center.h;
  if (gen.world.format >= 8 && cave) return treasureCave(gen, x0, z0, cols, blocks, idx);
  if (center.b === 6 || center.dist < 52 || h <= gen.sea || h > gen.world.height - 15) return;
  const turn = Math.floor(hash2(X,Z,gen.seed + 166) * 4);
  const dx = [1,0,-1,0][turn], dz = [0,1,0,-1][turn];
  if (cave && Math.abs(cols[136 + 3*dx + 6*dz + 16*(3*dz - 6*dx)].h - h) > 1) return;
  const at = (x,y,z) => idx(X + dx*x - dz*z, h+y, Z + dz*x + dx*z);
  const put = (x,y,z,id) => { blocks[at(x,y,z)] = id; };
  const box = (x0,y0,z0,x1,y1,z1,id) => {
    for (let z=z0; z<=z1; z++) for (let x=x0; x<=x1; x++)
      for (let y=y0; y<=y1; y++) put(x,y,z,id);
  };
  // Avoid flooded sites, village clearings, shrines and existing dungeon rooms.
  for (let z=-6; z<=6; z++) for (let x=-6; x<=6; x++) {
    const c = cols[136+x+16*z];
    if (c.h < gen.sea || Math.abs(c.h - h) > (cave ? 5 : 3) || c.dist < 45 ||
        gen.dungeons.castleAt(X+x, Z+z)) return;
    for (let y=cave ? -24 : -3; y<=10; y++) {
      const id = blocks[at(x,y,z)];
      if (id === B.SPAWNER || id === B.CHEST || id === B.LADDER || id === B.LAVA ||
          id === B.WATER || id === B.STONE_BRICKS || id === B.PLANKS) return;
    }
  }
  if (cave) {
    // Three-wide switchback from the surface into an ore chamber, open to
    // any neighbouring natural passages. Clear at least four blocks overhead.
    const step = (x,y,z,across,open=false) => {
      for (let a=-1; a<=1; a++) {
        const u=x+(across?a:0), v=z+(across?0:a);
        put(u,y,v,B.STONE);
        const roof = 4 + Math.floor(2.8 * hash2(X+u,Z+v,gen.seed));
        box(u,y+1,v,u,open ? Math.min(17,gen.world.height-h-1) : y+roof,v,B.AIR);
      }
    };
    // Keep a clear landing on the approach, even under old-growth trees.
    box(2,0,-6,4,0,-6,B.PATH);
    box(2,1,-6,4,12,-6,B.AIR);
    for (let i=0; i<10; i++) step(3,-i,-5+i,true,i<5);
    for (let i=0; i<7; i++) step(2-i,-9-i,4,false);
    for (let i=0; i<6; i++) step(-4,-15-i,3-i,true);
    for (let z=-6; z<=1; z++) for (let x=-6; x<=5; x++) {
      const height = 6 - (x+1)**2*.11 - (z+2)**2*.24 + hash2(X+x,Z+z,711);
      if (height < 1 || (x >= -5 && x <= -3 && z >= -2)) continue;
      for (let y=-19; y<=-20+height; y++) put(x,y,z,B.AIR);
      if (x <= 1) put(x,-20,z,hash2(x,z,83)<.12 ? B.IRON_ORE : B.STONE);
      if (x > 1 && height > 3) put(x,-20,z,B.COAL_ORE);
    }
    // Small irregular alcoves break up the long rock walls of the descent.
    for (let z=-4; z<=2; z++) for (const x of [1,5]) {
      const t = hash2(X+x,Z+z,gen.seed+587);
      if (t < .32) continue;
      const y = -5-z;
      box(x,y+1,z,x,y+2+Math.floor(t*3),z,B.AIR);
      put(x,y,z,t > .86 ? B.COAL_ORE : B.MOSSY_COBBLE);
    }
    for (const [x,y,z] of [[1,-2,-2],[1,-7,2],[-1,-12,2],[-2,-17,2],[0,-19,-4]]) put(x,y,z,B.GLOW_MOSS);
    for (const x of [1,5]) { box(x,-3,-2,x,2,-2,B.LOG); put(x,3,-2,B.LANTERN); }
    box(1,2,-2,5,2,-2,B.LOG);
    return 'cave';
  }
  const kind = Math.floor(hash2(X,Z,gen.seed+133) * 5);
  for (let z=-5; z<=5; z++) for (let x=-5; x<=5; x++) {
    box(x,1,z,x,Math.min(17,gen.world.height-h-1),z,B.AIR);
    for (let y=-3; y<=0; y++) {
      if (y === 0 || !BLOCKS[blocks[at(x,y,z)]].solid) put(x,y,z,y===0 ? B.PATH : B.COBBLESTONE);
    }
  }
  const posts = (a,b,height,id) => {
    for (const x of [-a,a]) for (const z of [-b,b]) box(x,1,z,x,height,z,id);
  };
  if (kind === 0) {
    posts(2,2,8,B.SPRUCE_LOG);
    box(-3,7,-3,3,7,3,B.PLANKS);
    box(0,1,-2,0,8,-2,B.LADDER);
    for (let i=-3; i<=3; i+=2) for (const side of [-3,3]) {
      put(i,8,side,B.STONE_BRICKS); put(side,8,i,B.STONE_BRICKS);
    }
    box(2,8,2,2,11,2,B.LOG); put(1,11,2,B.BANNER);
    put(-2,8,0,B.LANTERN); put(1,8,1,B.CHEST);
  } else if (kind === 1 || kind === 2) {
    const forge = kind === 2;
    box(-3,0,-3,3,0,3,forge ? B.STONE_BRICKS : B.PLANKS);
    for (let i=-3; i<=3; i++) {
      for (const side of [-3,3]) box(side,1,i,side,3,i,i===0 ? B.WINDOW : B.TIMBER_FRAME);
      box(i,1,-3,i,3,-3,B.PLASTER);
      if (!forge && i!==0) box(i,1,3,i,3,3,B.PLANKS);
    }
    posts(3,3,4,B.LOG);
    for (let i=-4;i<=4;i++) box(i,7-Math.abs(i),-4,i,7-Math.abs(i),4,forge ? B.SLATE : B.SHINGLES);
    for (let i=-2;i<=2;i++) for (const z of [-3,3]) box(i,4,z,i,6-Math.abs(i),z,B.PLASTER);
    put(2,1,-2,B.CHEST); put(2,1,1,B.WORKBENCH); put(0,3,2,B.LANTERN);
    if (forge) { box(-2,1,-2,-2,8,-2,B.BRICK); put(-2,1,-1,B.FURNACE); put(-2,1,1,B.IRON_BLOCK); }
    else { put(-2,1,-2,B.BED); put(-2,1,-1,B.BOOKSHELF); }
  } else if (kind === 3) {
    posts(3,3,3,B.LOG);
    for (let i=-3; i<=3; i++) box(i,5-Math.abs(i),-3,i,5-Math.abs(i),3,B.HIDE);
    box(-2,1,-2,-2,1,0,B.HAY_BALE);
    put(1,1,-2,B.CHEST); put(0,1,4,B.LANTERN); put(-2,1,4,B.LOG);
  } else {
    box(-3,0,-3,3,0,3,B.MOSSY_COBBLE);
    posts(3,3,5,B.CRACKED_BRICKS);
    for (const z of [-3,3]) box(-3,6,z,3,6,z,B.STONE_BRICKS);
    box(-1,1,0,1,1,0,B.MARBLE); put(0,2,0,B.AMETHYST);
    put(0,1,-2,B.CHEST); put(2,1,2,B.GLOW_MOSS);
  }
  return ['tower','cabin','forge','camp','shrine'][kind];
}
