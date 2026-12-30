import test from 'node:test';
import assert from 'node:assert/strict';
import { B, BIOME_BLOCKS } from '../core/blocks.js';
import { ZOMBIE_TYPES } from '../enemies/zombieTypes.js';
import { Underground } from '../systems/underground.js';
import { CAVES, treasureCave } from './treasureCaves.js';
import { World, WORLD_FORMATS } from './World.js';

const world = (seed, format = 8) => new World(null, { ...WORLD_FORMATS[format], seed, format });

// Can climb one block and needs clearance above the lower step on the way back.
function reachChest(w, { x, y, z, chest }) {
  const path = [[x,y,z]], seen = new Set([w.index(x,y,z)]);
  for (const [a,b,c] of path) {
    if (Math.abs(chest.x-a)+Math.abs(chest.z-c) === 1 && Math.abs(b+1-chest.y)<=1) return true;
    for (const [u,v] of [[a+1,c],[a-1,c],[a,c+1],[a,c-1]]) {
      if (u>>4 !== x>>4 || v>>4 !== z>>4) continue;
      for (const level of [b-1,b,b+1]) {
        const key = w.index(u,level,v);
        if (seen.has(key) || !w.isSolid(u,level,v)) continue;
        const head = Math.max(b,level)+2;
        if (w.isSolid(u,level+1,v) || w.isSolid(u,level+2,v) || w.isSolid(u,head,v) || w.isSolid(a,head,c)) continue;
        path.push([u,level,v]); seen.add(key);
      }
    }
  }
  return false;
}

test('guarded caves are traversable in every rotation and never cut through other treasure, water or castles', () => {
  const w = new World(null,{size:16,height:96,sea:32,format:8});
  const idx = (x,y,z) => x + 16*z + 256*y, blocks = w.colAt(0,0,true);
  const cols = Array(256).fill({h:40,b:0,dist:120});
  const gen = { world:w, sea:32, boulders:[], dungeons:{castleAt:()=>false}, surfaceTop:()=>B.GRASS };
  const seen = new Set();
  for (let seed=1;seed<=100;seed++) {
    gen.seed = seed;
    blocks.fill(B.STONE,0,256*41); blocks.fill(B.AIR,256*41);
    w.chestTier.clear(); w.spawners.clear();
    assert.equal(treasureCave(gen,0,0,cols,blocks,idx),'treasure');
    const site = w.meta[0].grotto, {x,y,z} = site.chest;
    seen.add(site.x+','+site.z);
    assert.ok(reachChest(w,site), JSON.stringify(site));
    assert.equal(w.getBlock(x,y,z),B.CHEST);
    assert.equal(w.chestTier.get(w.index(x,y,z)),site.tier);
    const expected = ['draugr', CAVES[site.tier].guardian].filter(Boolean);
    assert.deepEqual([...w.spawners.values()].map(s=>s.type),expected);
    for (const sp of w.spawners.values()) {
      assert.ok(ZOMBIE_TYPES[sp.type].cave);
      assert.equal(w.getBlock(sp.x,sp.y,sp.z),B.SPAWNER);
    }
  }
  assert.equal(seen.size,8);
  for (const obstacle of [B.CHEST,B.SPAWNER,B.WATER,B.LAVA,B.LADDER,B.STONE_BRICKS,null]) {
    blocks.fill(B.STONE,0,256*41); blocks.fill(B.AIR,256*41);
    if (obstacle) blocks[idx(8,39,8)] = obstacle;
    else gen.dungeons.castleAt = () => true;
    const before = blocks.slice();
    assert.equal(treasureCave(gen,0,0,cols,blocks,idx),undefined);
    assert.deepEqual(blocks,before);
  }
});

test('real caves persist across chunk eviction and opening a hoard pays out gold', () => {
  const w = world(1234);
  const x = 8237, z = 8138;
  w.ensureChunk(x>>4,z>>4,false);
  const {grotto} = w._meta(x,z), c = grotto.chest;
  assert.equal(grotto.tier,'rime');
  assert.ok(reachChest(w,grotto));
  const legacy = world(1234,7);
  legacy.ensureChunk(x>>4,z>>4,false);
  assert.equal(legacy._meta(x,z).grotto,undefined);
  const state = { stats:{}, addAll(r) { this.loot = r; } };
  const ug = new Underground({world:w,state,bus:{emit(){}},crafting:{owns:()=>true}});
  ug.openChest(c.x,c.y,c.z);
  assert.ok(state.loot.gold >= 3 && state.loot.crystal >= 2);
  w.changes = new Map();
  w.applyRemoteBlock(c.x,c.y,c.z,B.AIR);
  w.unloadChunk(x>>4,z>>4);
  w.ensureChunk(x>>4,z>>4,false);
  assert.deepEqual(w._meta(x,z).grotto,grotto);
  assert.equal(w.getBlock(c.x,c.y,c.z),B.AIR);
});

test('each regional seam follows its biome and respects village clearings', () => {
  const gen = world(1234)._makeGen(), blocks = new Uint8Array(256*448);
  const h = 325, j = h*256;
  for (const [b, id] of BIOME_BLOCKS.entries()) {
    const cols = Array(256).fill({b,h,dist:180});
    blocks.fill(B.GRASS,0,j+256);
    gen._outcrops(8192,8192,cols,blocks);
    assert.ok(blocks.includes(id));
    assert.ok(blocks.subarray(j,j+256).every(v => v===id || v===B.GRASS));
    blocks.fill(B.GRASS,0,j+256);
    gen._outcrops(8192,8192,Array(256).fill({b,h,dist:30}),blocks);
    assert.ok(!blocks.includes(id));
  }
});

test('the glacial lake widens the river in new worlds only', () => {
  const gen = world(333)._makeGen(), old = world(333,7)._makeGen();
  let water = 0, previous = 0;
  for (let u=-70;u<=70;u+=5) for (let v=-145;v<=-90;v+=5) {
    const x = Math.round(gen.cx + u*gen.cos - v*gen.sin);
    const z = Math.round(gen.cz + v*gen.cos + u*gen.sin);
    if (gen.column(x,z).h < gen.sea) water++;
    if (old.column(x,z).h < old.sea) previous++;
  }
  assert.ok(water > previous + 80);
});
