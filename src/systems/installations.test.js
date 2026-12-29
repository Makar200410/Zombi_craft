import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../core/events.js';
import { GameState } from '../core/state.js';
import { B } from '../core/blocks.js';
import { World } from '../world/World.js';
import { Kinetics } from './kinetics.js';
import { INSTALLATIONS, planInstallation, assemble } from './installations.js';

const [river, wind, steam] = INSTALLATIONS;
const hit = { x: 8, y: 16, z: 8, id: B.GRASS };

function game() {
  const g = {
    bus: new EventBus(), running: true, time: 0,
    cameraRig: { forward: { x: 0, z: -1 } }, player: { _entityInCell: () => false },
  };
  const w = g.world = new World(g, { size: 16, height: 32, sea: 15 });
  w.generated.fill(1);
  w.changes = new Map();
  g.bus.on('block:changed', ({ x, y, z, id }) => w.changes.set(w.index(x,y,z), id));
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    w.rawSet(x,16,z,B.GRASS);
    w.rawSet(x,15,z,B.STONE);
    w.rawSet(x,14,z,B.BEDROCK);
  }
  w.lcols[0].fill(0xf0);
  g.state = new GameState(g.bus);
  g.state.age = 5;
  Object.assign(g.state.resources, { iron: 100, steel: 100, coal: 3 });
  g.kinetics = new Kinetics(g);
  return g;
}
function run(g, seconds) {
  for (let t = 0; t < seconds; t += .25) {
    g.time += .25;
    g.kinetics.update(.25);
  }
}

test('installation checks the final footprint, era, host, entities and costs before spending', () => {
  const g = game(), w = g.world, before = { ...g.state.resources };
  assert.equal(planInstallation(g, steam, hit).error, '');
  g.village = { buildingAt: (x, y, z) => x === 7 && z === 7 };
  assert.match(assemble(g, steam, hit), /здание/);
  g.village = null;
  w.rawSet(11,17,8,B.CHEST);
  assert.ok(assemble(g, steam, hit));
  w.rawSet(11,17,8,B.AIR);
  g.state.age = 2;
  assert.ok(assemble(g, steam, hit));
  g.net = { isClient: true };
  assert.ok(assemble(g, wind, hit));
  g.net = null;
  assert.ok(assemble(g, river, hit));
  g.player._entityInCell = () => true;
  assert.ok(assemble(g, wind, hit));
  g.player._entityInCell = () => false;
  assert.deepEqual(g.state.resources, before);
  g.state.resources.iron = 0;
  assert.ok(assemble(g, wind, hit));
  assert.equal(w.changes.size, 0);
});

test('wind and river drive vertical drills and pay exactly for their components', () => {
  for (const design of [wind, river]) {
    const g = game(), w = g.world;
    if (design === river) w.rawSet(8,16,6,B.WATER);
    const before = { ...g.state.resources };
    assert.equal(assemble(g, design, hit), '');
    assert.equal(g.state.stats.blocksPlaced, design.parts.length);
    for (const [res, cost] of Object.entries(design.cost)) assert.equal(before[res] - g.state.resources[res], cost);
    run(g, 7);
    assert.equal(g.kinetics.nets.length, 1);
    assert.equal(g.kinetics.nets[0].stress, 4);
    assert.ok(g.kinetics.nets[0].rpm > 0);
    assert.equal(w.getBlock(8,15,8), B.AIR);
    assert.equal(w.getBlock(8,14,8), B.BEDROCK);
    assert.equal(w.getBlock(9,15,8), B.STONE);
    assert.equal(g.state.resources.coal, before.coal);
  }
});

test('steam quarry mines the actual 3×3 layer, processes both ores, and idles at bedrock', () => {
  const g = game(), w = g.world, r = g.state.resources;
  w.rawSet(7,15,7,B.IRON_ORE);
  w.rawSet(9,15,9,B.GOLD_ORE);
  assert.equal(assemble(g, steam, hit), '');
  const iron = r.iron, gold = r.gold;
  run(g, 2);
  const saved = g.kinetics.serialize();
  assert.ok(saved.fuel[0][1] > 0);
  g.kinetics.deserialize(saved);
  g.bus.emit('game:begin', { loaded: true });
  run(g, 45);
  assert.equal(g.kinetics.nets[0].stress, 14);
  assert.equal(r.coal, 2);
  assert.ok(r.iron >= iron + 2);
  assert.equal(r.gold, gold + 1);
  assert.equal(r.iron_ore + r.gold_ore, 0);
  for (let x = 7; x <= 9; x++) for (let z = 7; z <= 9; z++) {
    assert.equal(w.getBlock(x,15,z), B.AIR);
    assert.equal(w.getBlock(x,14,z), B.BEDROCK);
  }
  assert.match(g.kinetics.describe(8,17,8), /3×3/);
  assert.equal(w.getBlock(10,15,8), B.STONE);
});

test('full warehouse pauses an entire ore drop, resumes on room, and protects built blocks', () => {
  const g = game(), w = g.world, r = g.state.resources;
  w.rawSet(8,16,8,B.IRON_ORE);
  assert.equal(assemble(g, steam, hit), '');
  w.setBlock(7,16,8,B.PLANKS);
  g.state.capProvider = key => key === 'iron_ore' ? 2 : 1000;
  r.iron_ore = 1; r.iron = 1000;
  run(g, 3);
  assert.equal(w.getBlock(8,16,8), B.IRON_ORE);
  assert.equal(r.iron_ore, 1);
  assert.equal(r.coal, 3);
  assert.match(g.kinetics.describe(8,17,8), /склад заполнен/);
  r.iron = 100;
  run(g, 12);
  assert.equal(w.getBlock(8,16,8), B.AIR);
  assert.equal(r.iron_ore, 0);
  assert.ok(r.iron >= 103);
  assert.equal(w.getBlock(7,16,8), B.PLANKS);
  assert.equal(w.getBlock(8,15,8), B.STONE);
});

test('washing line requires connected water intake, pauses at capacity and consumes only a full batch', () => {
  const g = game(), w = g.world, r = g.state.resources, washer = INSTALLATIONS[3];
  w.rawSet(7,16,6,B.WATER);
  w.rawSet(9,16,6,B.WATER);
  assert.match(assemble(g,washer,hit), /Насос/);
  w.rawSet(8,16,6,B.WATER);
  assert.equal(assemble(g,washer,hit), '');
  r.stone = 16;
  r.iron_ore = 0;
  run(g, 12);
  assert.equal(r.iron_ore, 1);
  assert.equal(r.stone, 8);
  w.rawSet(8,16,6,B.AIR);
  run(g, 16);
  assert.equal(r.stone, 8);
  w.rawSet(8,16,6,B.WATER);
  g.state.capProvider = () => 1;
  run(g, 14);
  assert.equal(r.stone, 8);
  r.iron_ore = 0;
  run(g, 14);
  assert.equal(r.stone, 0);
  assert.equal(r.iron_ore, 1);
});

test('steel workshop starts on one coal, processes wood and ore, and stops at empty input', () => {
  const g = game(), r = g.state.resources;
  assert.equal(assemble(g,INSTALLATIONS[4],hit), '');
  Object.assign(r, { wood: 4, coal: 1, iron: 0, iron_ore: 2, steel: 0 });
  run(g, 20);
  assert.equal(g.kinetics.nets[0].stress, 14);
  assert.equal(r.steel, 1);
  assert.equal(r.iron_ore + r.coal + r.wood, 0);
  r.iron = 0; // Discard any bonus iron rolled by the crusher.
  r.coal = 4;
  run(g, 30);
  assert.equal(r.coal, 4);
  assert.equal(g.kinetics.nets[0].rpm, 0);
});

test('vein miner follows natural ore, respecting edits, solid walls and storage', () => {
  const g = game(), w = g.world, r = g.state.resources;
  w.setBlock(7,17,8,B.STEAM_ENGINE);
  w.setBlock(8,17,8,B.VEIN_MINER);
  w.rawSet(9,17,8,B.IRON_ORE);
  w.rawSet(10,17,8,B.GOLD_ORE);
  w.setBlock(10,18,8,B.COAL_ORE);
  for (let y=16;y<=20;y++) for (let z=6;z<=10;z++) w.rawSet(11,y,z,B.STONE);
  w.rawSet(12,17,8,B.IRON_ORE);
  g.state.capProvider = () => 1;
  r.iron_ore = 1;
  run(g, 3);
  assert.equal(r.coal,3);
  assert.equal(w.getBlock(9,17,8),B.IRON_ORE);
  g.state.capProvider = null; r.iron_ore = 0;
  run(g, 12);
  assert.equal(r.iron_ore,2);
  assert.equal(r.gold_ore,1);
  assert.equal(w.getBlock(10,18,8),B.COAL_ORE);
  assert.equal(w.getBlock(12,17,8),B.IRON_ORE);
  assert.equal(g.kinetics.nets[0].rpm,0);
});
