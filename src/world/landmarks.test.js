import test from 'node:test';
import assert from 'node:assert/strict';
import { World, WORLD_FORMATS } from './World.js';
import { B } from '../core/blocks.js';
import { hash2, mulberry32 } from '../core/rng.js';
import { landmark } from './landmarks.js';
import { birch, spruce } from './trees.js';
import { meshChunk } from './mesher.js';

const h = 325, idx = (x,y,z) => x+16*z+256*y;
function site(seed, { dist = 120, castle = false, protectedBlock } = {}) {
  const gen = { seed, sea:320, world:{height:384}, dungeons:{castleAt:()=>castle} };
  const cols = Array(256).fill({h,b:0,dist});
  const blocks = new Uint8Array(256*384).fill(B.STONE,0,256*(h+1));
  if (protectedBlock) blocks[idx(8,h,8)] = protectedBlock;
  const kind = landmark(gen,0,0,cols,blocks,idx);
  return {kind,blocks};
}

test('wilderness has five reproducible sites, treasure and protected areas', () => {
  const found = new Set();
  for (let seed=0;seed<600 && found.size<6;seed++) {
    const {kind,blocks} = site(seed);
    if (!kind || found.has(kind)) continue;
    found.add(kind);
    assert.deepEqual(site(seed).blocks,blocks);
    if (kind !== 'cave') assert.ok(blocks.includes(B.CHEST));
    for (const opts of [{dist:10},{castle:true},{protectedBlock:B.CHEST},{protectedBlock:B.SPAWNER},{protectedBlock:B.WATER}]) {
      assert.equal(site(seed,opts).kind,undefined);
    }
  }
  assert.deepEqual([...found].sort(),['cabin','camp','cave','forge','shrine','tower']);
});

test('surface mine descends twenty steps with a return path and two blocks of headroom in every rotation', () => {
  const turns = new Set();
  for (let seed=0;seed<500 && turns.size<4;seed++) {
    const {kind,blocks} = site(seed);
    if (kind !== 'cave') continue;
    const turn = Math.floor(hash2(8,8,seed+166)*4);
    if (turns.has(turn)) continue;
    turns.add(turn);
    const dx = [1,0,-1,0][turn], dz = [0,1,0,-1][turn];
    const cell = (x,y,z) => blocks[idx(8+dx*x-dz*z,h+y,8+dz*x+dx*z)];
    function walk(x,y,z) {
      assert.equal(cell(x,y,z),B.STONE);
      assert.equal(cell(x,y+1,z),B.AIR);
      assert.equal(cell(x,y+2,z),B.AIR);
    }
    for (let i=0;i<10;i++) walk(3,-i,-5+i);
    for (let i=0;i<7;i++) walk(2-i,-9-i,4);
    for (let i=0;i<6;i++) walk(-4,-15-i,3-i);
    assert.ok(blocks.includes(B.IRON_ORE) && blocks.includes(B.COAL_ORE));
  }
  assert.equal(turns.size,4);
});

test('real starter region includes a surface entrance only for new generation', () => {
  for (const format of [5,6]) {
    const w = new World(null,{...WORLD_FORMATS[format],format,seed:1234});
    const x=8192+40,z=8192-56;
    w.ensureChunk(x>>4,z>>4,false);
    const y=w.heightAt(x,z);
    assert.equal(w.getBlock(x+2,y+3,z+1) === B.LANTERN, format === 6);
    if (format === 6) assert.equal(w.getBlock(x+2,y-19,z-4), B.AIR);
  }
});

test('birch and spruce grow tapered crowns with detailed branches only on close meshes', () => {
  for (const [grow,id,leaf] of [[spruce,B.SPRUCE_LOG,B.SPRUCE_LEAVES],[birch,B.BIRCH_LOG,B.BIRCH_LEAVES]]) {
    const w = new World(null,{size:16,height:32,format:6});
    w.rawSet(8,1,8,B.GRASS);
    grow(w,8,2,8,mulberry32(123));
    const col = w.cols[0].slice();
    const logs = col.filter(b => b===id).length;
    assert.ok(logs >= (grow === spruce ? 8 : 6));
    assert.equal(w.getBlock(8,logs+2,8),leaf);
    w.lcols[0].fill(0xf0);
    const mesh = details => meshChunk(w,0,0,0,{uv:()=>[0,0,1,1]},{ultra:true,details});
    const near=mesh(true), far=mesh(false);
    assert.ok(near.solid.index.length > far.solid.index.length);
    for (const bucket of [near.solid,near.plants]) for (const data of Object.values(bucket)) assert.ok(data.every(Number.isFinite));
    assert.deepEqual(w.cols[0],col);
  }
});
