import test from 'node:test';
import assert from 'node:assert/strict';
import { allianceComponents, HOME_SIDE } from './clans.js';

test('alliances form transitive strategic clans', () => {
  assert.deepEqual(allianceComponents(4, ['0:P', '0:2', '1:3']), [
    [HOME_SIDE, 0, 2],
    [1, 3],
  ]);
});

test('vassals join their owner clan without changing the save shape', () => {
  assert.deepEqual(allianceComponents(5, [], ['player', null, 1, null, 2]), [
    [HOME_SIDE, 0],
    [1, 2, 4],
    [3],
  ]);
});

test('invalid and legacy treaty entries are ignored safely', () => {
  assert.deepEqual(allianceComponents(2, ['bad', '0:9', 'P:x', null]), [
    [HOME_SIDE],
    [0],
    [1],
  ]);
});

test('AI avoids indirect allies but can attack after the pact breaks', async t => {
  const { Rivals } = await import('./rivals.js');
  t.mock.method(Math, 'random', () => 0);
  for (const target of ['P', 2]) {
    const attacks = [];
    const rivals = Object.assign(Object.create(Rivals.prototype), {
      game: { state: { age: 4, day: 5 }, world: { size: 100 } },
      list: [0, 1, 2].map(i => ({
        i, owner: null, tier: 1, army: 10, aggro: 1, x: i, z: 0,
        warT: i ? 100 : 0, rel: target === 'P' ? 'peace' : 'war',
      })),
      pacts: new Set(['0:1', '1:' + target]), wars: new Set(), warCD: 0,
      playerDefense: () => 5,
      declareWar: () => attacks.push('P'),
      townWar: (_, town) => attacks.push(town.i),
    });
    if (target === 'P') rivals.list[2].x = 1000;
    rivals._diplomacy(1);
    assert.deepEqual(attacks, []);
    rivals.pacts.delete('1:' + target);
    rivals.list[0].warT = 0;
    rivals._diplomacy(1);
    assert.deepEqual(attacks, [target]);
  }
});

async function aidWorld() {
  const { Rivals } = await import('./rivals.js');
  return Object.assign(Object.create(Rivals.prototype), {
    game: { state: {}, net: {}, bus: { emit() {} } },
    list: [400, 60, 10, 900].map((wealth, i) => ({ i, wealth, tier: 1, army: 2 })),
    wars: new Set(), pacts: new Set(['0:1', '1:2']),
  });
}

test('dawn aid crosses indirect alliances once and persists in saves and snapshots', async () => {
  const rivals = await aidWorld();
  rivals._tribute();
  for (const net of [true, false]) {
    assert.deepEqual(rivals.serialize({ net }).list.map(r => r.wealth), [360, 60, 50, 900]);
  }
  rivals.pacts.clear();
  rivals._tribute();
  assert.equal(rivals.list[0].wealth, 360);
});

test('aid respects donor reserve and recipient ceiling', async () => {
  const rivals = await aidWorld();
  const [rich, , poor] = rivals.list;
  rich.wealth = 103;
  rivals._tribute();
  assert.deepEqual([rich.wealth, poor.wealth], [100, 13]);
  rich.wealth = 2000;
  rivals._tribute();
  assert.deepEqual([rich.wealth, poor.wealth], [1913, 100]);
});

test('clients, enemies and active or offline player towns cannot initiate aid', async () => {
  const rivals = await aidWorld();
  rivals.game.net.isClient = true;
  rivals._tribute();
  rivals.game.net.isClient = false;
  rivals.wars.add('0:2');
  rivals._tribute();
  rivals.wars.clear();
  rivals.list[0].commander = 0;
  rivals._tribute();
  rivals.list[0].commander = null;
  rivals.list[0].pvData = {};
  rivals._tribute();
  assert.deepEqual(rivals.list.map(r => r.wealth), [400, 60, 10, 900]);
});
