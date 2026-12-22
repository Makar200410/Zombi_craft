import test from 'node:test';
import assert from 'node:assert/strict';
import { Siege } from './siege.js';
import { clanDoctrine } from '../systems/clans.js';

function rulerSiege(doctrine) {
  const town = { i: 1, built: 0, tier: 1, pop: 10, drive: 1, hall: 1 };
  const clan = { members: [1], doctrine, goal: { text: 'Общая цель', progress: 42 } };
  const rivals = {
    _plan: () => [{ type: 'house' }],
    _eligible: () => 1,
    clanDoctrine: () => doctrine,
    clans: () => [clan],
  };
  return { siege: Object.assign(Object.create(Siege.prototype), { game: { rivals } }), town };
}

test('builder doctrine discounts a player ruler building and age costs', () => {
  const { siege, town } = rulerSiege(clanDoctrine({ i: 1 }));
  assert.equal(siege.nextBuild(town).cost, 41);
  assert.equal(siege.ageCost(town), 170);
});

test('ruler income and clan briefing include the active doctrine', () => {
  const doctrine = clanDoctrine({ i: 0 });
  const { siege, town } = rulerSiege(doctrine);
  assert.equal(siege.townIncome(town), 65);
  assert.deepEqual(siege.clanState(town), {
    name: 'Торговая лига',
    bonus: 'Богатство деревень растёт на 20% быстрее.',
    goal: { text: 'Общая цель', progress: 42 },
  });
});
