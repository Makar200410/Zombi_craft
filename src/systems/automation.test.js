import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../core/events.js';
import { GameState } from '../core/state.js';
import { B, BLOCKS } from '../core/blocks.js';
import { Crafting } from './crafting.js';
import { encodeBlueprint, decodeBlueprint } from './blueprintData.js';
import { defineCustom, BUILDING_TYPES } from '../village/buildings.js';

function setup() {
  const bus = new EventBus(), state = new GameState(bus);
  const g = { bus, state, time: 0, village: { buildings: [{state:'complete', type:'house'}] } };
  g.crafting = new Crafting(g);
  return g;
}
function run(g, seconds) {
  for (let t = 0; t < seconds; t += .25) {
    g.time += .25;
    g.crafting.update(.25);
  }
}

test('automatic jobs survive saving, give manual orders priority and check inventory before spending', () => {
  const g = setup(), c = g.crafting, r = g.state.resources;
  Object.assign(r, { wood: 20, iron: 0, iron_ore: 8, coal: 4 });
  c.setAuto('smelt_iron', 4);
  run(g, 2);
  const saved = JSON.parse(JSON.stringify(c.serialize()));
  g.crafting = new Crafting(g);
  g.crafting.deserialize(saved);
  assert.ok(g.crafting.craft('charcoal'));
  run(g, 3);
  assert.equal(r.coal, 5);
  assert.equal(r.iron_ore, 8);
  g.village.buildings.length = 0;
  run(g, 5);
  assert.equal(r.iron, 0);
  g.village.buildings.push({state:'complete',type:'forge'});
  g.state.capProvider = () => 1;
  run(g, 6);
  assert.equal(r.iron_ore, 8);
  g.state.capProvider = null;
  run(g, 16);
  assert.deepEqual([r.iron,r.coal,r.iron_ore], [4,3,4]);
  r.iron = 2;
  run(g, 6);
  assert.deepEqual([r.iron,r.coal,r.iron_ore], [4,2,2]);
  g.crafting.setAuto('smelt_iron',0);
  r.iron = 0;
  run(g, 7);
  assert.equal(r.iron,0);
});

test('automatic tool requests wait for stock, execute only once and ignore clients', () => {
  const g = setup(), c = g.crafting, r = g.state.resources;
  r.wood = 0;
  c.setAuto('c_shovel', 1);
  run(g, 2);
  assert.equal(c.owns('shovel'), false);
  r.wood = r.stone = 10;
  run(g, 3);
  assert.equal(c.owns('shovel'), true);
  assert.equal(r.wood,6);
  assert.equal(c.auto.size,0);
  g.net = { isClient:true };
  c.setAuto('charcoal',10);
  assert.equal(c.auto.size,0);
});

test('all non-air block IDs can travel by blueprint, with rotated belt direction and age gate', () => {
  const blocks = BLOCKS.slice(1).map(({id},i) => [i%16,0,i>>4,id]);
  blocks.find(b => b[3] === B.BELT).push(0);
  const bp = { name:'Фабрика', author:'Тест', w:16,d:Math.ceil(blocks.length/16),h:1,blocks };
  const decoded = decodeBlueprint(encodeBlueprint(bp));
  assert.deepEqual(decoded,bp);
  const def = BUILDING_TYPES[defineCustom({...decoded,id:'all'})];
  assert.equal(def.age,Math.max(...BLOCKS.map(b => b.minAge)));
  for (let rot = 0; rot < 4; rot++) {
    const built = def.layout(rot).blocks;
    assert.equal(built.length,blocks.length);
    assert.equal(built.find(b => b.id === B.BELT).face, [0,4,1,5][rot]);
  }
  assert.equal(decodeBlueprint(encodeBlueprint({...bp, w:41})),null);
});
