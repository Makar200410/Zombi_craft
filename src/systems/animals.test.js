import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { World } from '../world/World.js';
import { BIOME_NAMES } from '../world/terrain.js';
import { B, BIOME_BLOCKS } from '../core/blocks.js';
import { Animal, Animals, BIOME_FAUNA, PREDATORS, animalHabitat } from './animals.js';

const surfaces = [B.GRASS, B.GRASS, B.STONE, B.SAND, B.DARK_STONE, B.GRASS, B.RED_SAND, B.DRY_GRASS, B.MUD, B.SNOW];

test('each biome supports its own species on natural ground and deposits, not under water or in caves', () => {
  const w = new World(null, { size: 16 });
  w.generated[0] = 1;
  assert.equal(new Set(BIOME_FAUNA).size, BIOME_NAMES.length);
  for (const [id, kind] of BIOME_FAUNA.entries()) {
    w.setColumn(4, 6, 30, id);
    const allowed = (species, y = 30) => animalHabitat(w, species, 4, y, 6);
    for (const block of [surfaces[id], BIOME_BLOCKS[id]]) {
      w.rawSet(4, 30, 6, block);
      assert.ok(allowed(kind), kind);
      assert.ok(!allowed(BIOME_FAUNA[(id + 1) % BIOME_FAUNA.length]), kind);
    }
    w.rawSet(4, 31, 6, B.WATER);
    assert.ok(!allowed(kind));
    w.rawSet(4, 31, 6, B.AIR);
    w.rawSet(4, 24, 6, surfaces[id]);
    assert.ok(!allowed(kind, 24));
  }
});

// Exercise the actual coat painter, rig assembly and animation without WebGL.
function mockCanvas(t) {
  const noop = () => {};
  const ctx = { fillRect: noop, arc: noop, fill: noop, stroke: noop, beginPath: noop,
    moveTo: noop, lineTo: noop, closePath: noop, quadraticCurveTo: noop,
    createLinearGradient: () => ({ addColorStop: noop }) };
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
}

test('native herds use the existing caps and have animated meshes and coats', t => {
  mockCanvas(t);
  const player = { position: new Vector3(80, 31, 80) };
  for (const [id, kind] of BIOME_FAUNA.entries()) {
    const world = new World(null, { size: 160 });
    world.generated.fill(1);
    for (let x = 0; x < 160; x++) for (let z = 0; z < 160; z++) {
      world.setColumn(x, z, 30, id);
      world.rawSet(x, 30, z, surfaces[id]);
    }
    const added = [], g = { state: {}, world, player, entities: { add: a => added.push(a), nearest: () => null } };
    const animals = new Animals(g);
    animals._spawn(PREDATORS.has(kind), 1);
    animals._spawn(PREDATORS.has(kind), 1);
    assert.equal(added.length, 1, kind);
    const a = added[0];
    assert.equal(a.species, kind);
    assert.equal(a.faction, PREDATORS.has(kind) ? 'wild' : 'neutral');
    assert.equal(a.model.material.map.image.width, 128);
    a.update(.016);
    a.model.update(.1, 2);
    a.object3d.updateMatrixWorld(true);
    let accents = 0;
    a.object3d.traverse(obj => {
      if (!obj.isMesh) return;
      if (obj.material.vertexColors) accents++;
      assert.ok(obj.matrixWorld.elements.every(Number.isFinite));
      assert.ok(obj.geometry.attributes.position.array.every(Number.isFinite));
    });
    assert.ok(accents > 0 && accents <= 3, kind);
    a.dispose();
  }
});

test('a hare can be approached while crouching and flees from an upright player', t => {
  mockCanvas(t);
  const world = new World(null, { size: 16 });
  world.rawSet(4, 30, 4, B.GRASS);
  const player = { position: new Vector3(5, 31, 4), crouching: true };
  const hare = new Animal({ world, player, state: {} }, 'hare');
  hare.position.set(4.5, 31, 4.5);
  hare.update(.016);
  assert.equal(hare.panicT, 0);
  player.crouching = false;
  hare.update(.016);
  assert.ok(hare.panicT > 0);
  assert.equal(hare.from, player.position);
  hare.dispose();
});
