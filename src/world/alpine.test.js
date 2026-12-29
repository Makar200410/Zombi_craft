import test from 'node:test';
import assert from 'node:assert/strict';
import { World, WORLD_FORMATS, WORLD_FORMAT } from './World.js';
import { B } from '../core/blocks.js';
import { oak, oakProfile } from './trees.js';
import { mulberry32 } from '../core/rng.js';
import { meshChunk } from './mesher.js';

test('alpine worlds preserve the home clearing and village sites with real snowy peaks and valleys', () => {
  const world = format => new World(null, { ...WORLD_FORMATS[format], seed: 1234, format });
  const old = world(4)._makeGen(), w = world(WORLD_FORMAT), gen = w._makeGen();
  const centre = w.size / 2;
  assert.deepEqual(old.sites, gen.sites);
  for (const {x, z, h} of gen.sites) assert.equal(gen.column(x + 31, z).h, h);
  let peaks = 0, valleys = 0, rock = 0, sample;
  for (let i = -210; i <= 210; i += 5) for (let j = -210; j <= 210; j += 5) {
    const x = centre + i, z = centre + j, dist = Math.hypot(i, j);
    const c = gen.column(x, z);
    if (dist < 74) assert.deepEqual(c, old.column(x, z));
    if (dist < 110 || dist > 195) continue;
    if (c.h < w.sea + 10) valleys++;
    assert.ok(c.h < w.height - 5);
    const top = gen.surfaceTop(x, z, c.h, c.b);
    if (top === B.STONE) rock++;
    if (top === B.SNOW && c.h > w.sea + 35) {
      peaks++;
      if (!sample || sample.h < c.h) sample = {x, z, h: c.h};
      assert.equal(gen.treeAt(x, z, c.h, c.b, top, c.dist), null);
    }
  }
  assert.ok(peaks > 35 && valleys > 35 && rock > 35);
  w.ensureChunk(sample.x >> 4, sample.z >> 4, false);
  assert.equal(w.getBlock(sample.x, sample.h, sample.z), B.SNOW);
});

test('four oak crowns have reproducible branches and a lighter distant mesh without editing blocks', () => {
  const shapes = new Set();
  for (let x = 4; x <= 11; x++) for (let z = 4; z <= 11; z++) {
    const shape = oakProfile(x, z);
    if (shapes.has(shape)) continue;
    shapes.add(shape);
    const w = new World(null, { size: 16, height: 32, format: 5 });
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) w.rawSet(x+i,1,z+j,B.GRASS);
    oak(w,x,2,z,mulberry32(135));
    w.lcols[0].fill(0xf0);
    const blocks = w.cols[0].slice();
    const mesh = details => meshChunk(w,0,0,0,{ uv: () => [0,0,1,1] },{ ultra: true, details });
    const near = mesh(true), far = mesh(false);
    assert.ok(near.solid.index.length > far.solid.index.length);
    assert.ok(near.plants && !far.plants);
    for (const bucket of [near.solid, near.plants]) {
      for (const data of Object.values(bucket)) assert.ok(data.every(Number.isFinite));
    }
    assert.deepEqual(mesh(true), near);
    assert.deepEqual(w.cols[0], blocks);
  }
  assert.equal(shapes.size, 4);
});
