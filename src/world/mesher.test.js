import test from 'node:test';
import assert from 'node:assert/strict';
import { B } from '../core/blocks.js';
import { CHUNK, SECTION, World } from './World.js';
import { meshChunk } from './mesher.js';

const atlas = { uv: () => [0, 0, 1, 1] };
const mesh = (world, section, opts = { ultra: true }) => meshChunk(world, 0, 0, section, atlas, opts);

function meadow() {
  const world = new World({}, { size: CHUNK, height: SECTION * 2 });
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) world.rawSet(x, SECTION - 1, z, B.GRASS);
  world.lcols[0].fill(0xF0);
  return world;
}

test('ultra meadow details are stable across rebuilds and leave blocks and solid geometry intact', () => {
  const world = meadow();
  const before = world.cols[0].slice();
  const regular = mesh(world, 0, {});
  const ultra = mesh(world, 0);
  assert.equal(regular.plants, null);
  assert.ok(ultra.plants);
  assert.deepEqual(ultra, mesh(world, 0));
  assert.deepEqual(world.cols[0], before);
  assert.deepEqual(ultra.solid.position, regular.solid.position);
  assert.notDeepEqual(ultra.solid.uv, regular.solid.uv);
  for (let i = 1; i < ultra.plants.position.length; i += 3) {
    const y = ultra.plants.position[i];
    assert.ok(y >= SECTION && y <= SECTION + 0.5);
  }
});

test('tufts require daylight and air above the grass, including across the section boundary', () => {
  const world = meadow();
  world.lcols[0].fill(0x0F);
  assert.equal(mesh(world, 0).plants, null);
  world.lcols[0].fill(0xF0);
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) world.rawSet(x, SECTION, z, B.FLOWER_RED);
  assert.equal(mesh(world, 0).plants, null);
  const flowers = mesh(world, 1);
  assert.equal(flowers.sky, true);
  assert.ok(flowers.plants.index.length > mesh(world, 1, {}).plants.index.length);
});
