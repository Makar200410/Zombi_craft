import test from 'node:test';
import assert from 'node:assert/strict';
import { applyInvitedAlliance, Siege } from './siege.js';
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

test('an allied-village invitation creates a clan only after a rival town is assigned', () => {
  const alliances = [];
  const rivals = { makeAlliance: (...sides) => alliances.push(sides) };

  assert.equal(applyInvitedAlliance(rivals, { role: 'rival', town: 2 }, 'ally'), true);
  assert.deepEqual(alliances, [['P', 2]]);
  assert.equal(applyInvitedAlliance(rivals, { role: 'rival', town: 3 }, 'neutral'), false);
  assert.equal(applyInvitedAlliance(rivals, { role: 'hero' }, 'ally'), false);
  assert.deepEqual(alliances, [['P', 2]]);
});

test('player rulers can send one daily clan grant to the host', () => {
  const town = { i: 1, name: 'Сосновая', owner: null, wealth: 100 };
  const rivals = {
    get: i => i === 1 ? town : null,
    clans: () => [{ members: ['P', 1] }],
  };
  const state = {
    day: 3,
    resources: { gold: 0 },
    canAfford: cost => (state.resources.gold || 0) >= (cost.gold || 0),
    spend: cost => { state.resources.gold -= cost.gold || 0; },
    add: (key, amount) => { state.resources[key] = (state.resources[key] || 0) + amount; },
  };
  const messages = [];
  const siege = Object.assign(Object.create(Siege.prototype), {
    game: { rivals, state, bus: { emit: (...args) => messages.push(args) } },
  });
  assert.equal(siege.clanAid(1, 'P'), null);
  assert.equal(town.wealth, 40);
  assert.equal(state.resources.gold, 60);
  assert.equal(messages.at(-1)[0], 'rivals:changed');
  assert.match(siege.clanAid(1, 'P'), /Сегодня/);
});
