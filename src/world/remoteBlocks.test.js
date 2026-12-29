import test from 'node:test';
import assert from 'node:assert/strict';
import { B } from '../core/blocks.js';
import { EventBus } from '../core/events.js';
import { CHUNK, World, WORLD_FORMAT, WORLD_FORMATS } from './World.js';

const options = { ...WORLD_FORMATS[WORLD_FORMAT], format: WORLD_FORMAT, size: CHUNK * 2, seed: 333 };
const x = CHUNK + 1, y = options.height - 4, z = 3;

function joinedWorld() {
  const bus = new EventBus();
  const net = { isClient: true, sendSet: () => assert.fail('echoed a host edit back to the host') };
  const world = new World({ bus, net }, options);
  world.changes = new Map();
  return world;
}

test('the latest live edit supersedes a join snapshot and decorations even when the edit is air', () => {
  const w = joinedWorld();
  w.decorators.push(() => w.rawSet(x, y, z, B.LOG));
  w.changes.set(w.index(x, y, z), B.PLANKS);
  w.applyChanges(w.changes);
  w.applyRemoteBlock(x, y, z, B.STONE);
  w.applyRemoteBlock(x, y, z, B.AIR);
  w.applyRemoteBlock(x, y + 1, z, B.BRICK);
  assert.equal(w.colAt(x, z), null);
  assert.equal(w.changes.get(w.index(x, y, z)), B.AIR);
  assert.equal(w.changes.size, 2);
  w.ensureChunk(1, 0);
  assert.equal(w.getBlock(x, y, z), B.AIR);
  assert.equal(w.getBlock(x, y + 1, z), B.BRICK);
  assert.equal(w.pending.size, 0);
});

test('a chunk generated in flight uses later remote edits and recomputes its light', () => {
  const w = joinedWorld();
  const worker = new World(null, options);
  worker.ensureChunk(1, 0);
  const surface = worker.heightAt(x, z);
  assert.notEqual(worker.getBlock(x, surface, z), B.AIR);
  w.worker = { postMessage() {} };
  w.requested = new Set();
  assert.ok(w.requestChunk(1, 0));
  w.applyRemoteBlock(x, surface, z, B.AIR);
  w.applyRemoteBlock(x, y, z, B.LAMP);
  w._install({ cx: 1, cz: 0, blocks: worker.cols[1], light: worker.lcols[1],
    ...worker.meta[1], spawners: [], chests: [] });
  assert.ok(w.isGenerated(x, z));
  assert.equal(w.getBlock(x, surface, z), B.AIR);
  assert.equal(w.getBlock(x, y, z), B.LAMP);
  assert.equal(w.lightAt(x, y, z) & 15, 15);
  assert.equal(w.pending.size, 0);
});

test('loaded edits notify local systems once without echoing and survive eviction', () => {
  const w = joinedWorld();
  w.ensureChunk(1, 0);
  const events = [];
  w.game.bus.on('block:changed', e => events.push(e));
  w.applyRemoteBlock(x, y, z, B.BRICK);
  w.applyRemoteBlock(x, y, z, B.BRICK);
  assert.equal(w.getBlock(x, y, z), B.BRICK);
  assert.deepEqual(events, [{ x, y, z, id: B.BRICK, prev: B.AIR }]);
  assert.ok(w.unloadChunk(1, 0));
  w.ensureChunk(1, 0);
  assert.equal(w.getBlock(x, y, z), B.BRICK);
  assert.equal(events.length, 1);
});

test('malformed remote edits neither allocate chunks nor enter saved edits', () => {
  const w = joinedWorld();
  for (const edit of [[-1, y, z, B.BRICK], [x, w.height, z, B.AIR], [x, y, w.size, B.STONE],
    [x + .5, y, z, B.STONE], [x, NaN, z, B.AIR], [x, y, z, '1'], [x, y, z, 256]]) {
    w.applyRemoteBlock(...edit);
  }
  assert.ok(w.cols.every(c => c === null));
  assert.equal(w.changes.size, 0);
  assert.equal(w.pending.size, 0);
});
