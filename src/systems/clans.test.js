import test from 'node:test';
import assert from 'node:assert/strict';
import { allianceComponents, clanCouncilBoon, clanDoctrine, clanGoal, HOME_SIDE } from './clans.js';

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

test('the strongest town gives its clan a stable doctrine', () => {
  assert.equal(clanDoctrine(null).id, 'builders');
  assert.equal(clanDoctrine({ i: 0 }).id, 'merchants');
  assert.equal(clanDoctrine({ i: 1 }).id, 'builders');
  assert.equal(clanDoctrine({ i: 2 }).id, 'warriors');
  assert.equal(clanDoctrine({ i: 5 }).id, 'warriors');
});

test('clan goals report useful bounded progress for every doctrine', () => {
  assert.deepEqual(clanGoal('merchants', { wealth: 125, size: 2 }), {
    text: 'Собрать казну 1000', progress: 13,
  });
  assert.deepEqual(clanGoal('builders', { tiers: [3, 5] }), {
    text: 'Развить все деревни до X эпохи', progress: 40,
  });
  assert.deepEqual(clanGoal('warriors', { power: 75, strongestEnemy: 50 }), {
    text: 'Стать сильнейшим кланом', progress: 100,
  });
  assert.equal(clanGoal('warriors', { power: 10, strongestEnemy: 1000 }).progress, 1);
});

test('clan council supplies match the doctrine and cap large alliances', () => {
  assert.deepEqual(clanCouncilBoon('merchants', 1), {
    label: 'торговый караван', resources: { gold: 20 },
  });
  assert.deepEqual(clanCouncilBoon('builders', 2), {
    label: 'строительные обозы', resources: { wood: 50, stone: 50 },
  });
  assert.deepEqual(clanCouncilBoon('warriors', 9), {
    label: 'военные припасы', resources: { food: 60, iron: 30 },
  });
  assert.deepEqual(clanCouncilBoon('builders', 2, true), {
    label: 'усиленные строительные обозы', resources: { wood: 100, stone: 100 },
  });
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

function growthWorld(doctrine, town = {}) {
  const queued = [];
  return {
    rivals: Object.assign(Object.create(null), {
      game: { state: { age: 0 }, bus: { emit() {} } },
      list: [],
      clanDoctrine: () => doctrine,
      _eligible: () => 1,
      _plan: () => [{ type: 'house' }],
      _recount() {},
      _queue: (...args) => queued.push(args),
      atWarWithPlayer: () => false,
      _near: () => false,
    }),
    town: {
      i: 0, pop: 10, tier: 1, drive: 1, hall: 1, commander: null, pvData: null,
      owner: null, built: 1, wealth: 0, army: 0, armyCap: 10, tierT: 0, aggro: 0,
      ...town,
    },
    queued,
  };
}

test('merchant doctrine increases town income', async () => {
  const { Rivals } = await import('./rivals.js');
  const normal = growthWorld({ income: 1, buildCost: 1, training: 1 });
  const merchant = growthWorld(clanDoctrine({ i: 0 }));
  Rivals.prototype._grow.call(normal.rivals, normal.town, 10);
  Rivals.prototype._grow.call(merchant.rivals, merchant.town, 10);
  assert.equal(merchant.town.wealth, normal.town.wealth * 1.2);
});

test('builder doctrine can begin affordable construction sooner', async () => {
  const { Rivals } = await import('./rivals.js');
  const { rivals, town, queued } = growthWorld(clanDoctrine({ i: 1 }), { built: 0, wealth: 35 });
  Rivals.prototype._grow.call(rivals, town, 0);
  assert.equal(town.built, 1);
  assert.equal(town.wealth, 1);
  assert.equal(queued.length, 1);
});

test('warrior doctrine recruits soldiers faster', async () => {
  const { Rivals } = await import('./rivals.js');
  const normal = growthWorld({ income: 1, buildCost: 1, training: 1 });
  const warrior = growthWorld(clanDoctrine({ i: 2 }));
  Rivals.prototype._grow.call(normal.rivals, normal.town, 10);
  Rivals.prototype._grow.call(warrior.rivals, warrior.town, 10);
  assert.equal(warrior.town.army, normal.town.army * 1.25);
});

function clanSupportWorld({ allied = true, resources = { food: 30, wood: 20 }, day = 4 } = {}) {
  const messages = [];
  const state = {
    day,
    resources: { ...resources },
    spend(cost) {
      if (Object.entries(cost).some(([key, amount]) => (this.resources[key] || 0) < amount)) return false;
      for (const [key, amount] of Object.entries(cost)) this.resources[key] -= amount;
      return true;
    },
  };
  const town = { i: 0, name: 'Берёзовка', wealth: 25, owner: null, commander: null, pvData: null };
  const rivals = Object.assign(Object.create(null), {
    game: { state, bus: { emit(type, data) { if (type === 'toast') messages.push(data); } } },
    clans: () => allied ? [{ player: true, members: ['P', town.i], towns: [town] }] : [{ player: true, members: ['P'], towns: [] }, { player: false, members: [town.i], towns: [town] }],
  });
  return { rivals, town, state, messages };
}

test('the shared village can support an AI ally once per day', async () => {
  const { Rivals } = await import('./rivals.js');
  const { rivals, town, state, messages } = clanSupportWorld();
  assert.equal(Rivals.prototype.supportAlly.call(rivals, town), true);
  assert.deepEqual(state.resources, { food: 0, wood: 0 });
  assert.equal(town.wealth, 100);
  assert.equal(town.clanSupportDay, 4);
  assert.match(messages.at(-1).text, /Берёзовка.*\+75/);
  assert.equal(Rivals.prototype.supportAlly.call(rivals, town), false);
  assert.equal(town.wealth, 100);
});

test('the player clan can raise a daily defensive rally for its villages', async () => {
  const { Rivals } = await import('./rivals.js');
  const world = clanSupportWorld({ resources: { food: 40, wood: 30 }, day: 5 });
  world.state.clanRallyDay = 0;
  world.state.resources.iron = 0;
  world.town.army = 3;
  world.town.armyCap = 10;
  assert.equal(Rivals.prototype.rallyClan.call(world.rivals), true);
  assert.deepEqual(world.state.resources, { food: 0, wood: 0, iron: 0 });
  assert.equal(world.state.clanRallyDay, 5);
  assert.equal(world.town.army, 5);
  assert.equal(Rivals.prototype.rallyClan.call(world.rivals), false);
  assert.equal(world.town.army, 5);
});

test('clan rally needs an ally and enough supplies', async () => {
  const { Rivals } = await import('./rivals.js');
  const solo = clanSupportWorld({ resources: { food: 40, wood: 30 } });
  solo.rivals.clans = () => [{ player: true, members: ['P'] }];
  solo.state.clanRallyDay = 0;
  assert.equal(Rivals.prototype.rallyClan.call(solo.rivals), false);
  const poor = clanSupportWorld({ resources: { food: 39, wood: 30 } });
  poor.state.clanRallyDay = 0;
  assert.equal(Rivals.prototype.rallyClan.call(poor.rivals), false);
  assert.deepEqual(poor.state.resources, { food: 39, wood: 30 });
});

test('clan support rejects enemies, shortages and player-run towns', async () => {
  const { Rivals } = await import('./rivals.js');
  const enemy = clanSupportWorld({ allied: false });
  assert.equal(Rivals.prototype.supportAlly.call(enemy.rivals, enemy.town), false);
  const poor = clanSupportWorld({ resources: { food: 29, wood: 20 } });
  assert.equal(Rivals.prototype.supportAlly.call(poor.rivals, poor.town), false);
  const playerTown = clanSupportWorld();
  playerTown.town.commander = 7;
  assert.equal(Rivals.prototype.supportAlly.call(playerTown.rivals, playerTown.town), false);
  assert.deepEqual(playerTown.state.resources, { food: 30, wood: 20 });
  const vassal = clanSupportWorld();
  vassal.town.owner = 'player';
  assert.equal(Rivals.prototype.supportAlly.call(vassal.rivals, vassal.town), false);
  assert.deepEqual(vassal.state.resources, { food: 30, wood: 20 });
});

function councilWorld({ doctrine = 'merchants', members = ['P', 0], day = 6, claimedDay = 0, resources, caps = {} } = {}) {
  const messages = [];
  const observedClaimDays = [];
  const state = {
    day,
    clanBoonDay: claimedDay,
    clanGoalsClaimed: new Set(),
    resources: { gold: 0, wood: 0, stone: 0, food: 0, iron: 0, ...resources },
    getCap(key) { return caps[key] ?? Infinity; },
    addAll(resources) {
      observedClaimDays.push(this.clanBoonDay);
      for (const [key, amount] of Object.entries(resources)) this.resources[key] = Math.min(this.getCap(key), this.resources[key] + amount);
    },
  };
  const rivals = Object.assign(Object.create(null), {
    game: { state, bus: { emit(type, data) { if (type === 'toast') messages.push(data); } } },
    clans: () => [{ player: true, members, doctrine: { id: doctrine } }],
  });
  return { rivals, state, messages, observedClaimDays };
}

test('a completed clan goal can be claimed once and permanently upgrades council supplies', async () => {
  const { Rivals } = await import('./rivals.js');
  const { rivals, state, messages } = councilWorld({ doctrine: 'merchants' });
  rivals.clans = () => [{
    player: true,
    members: ['P', 0],
    doctrine: { id: 'merchants', name: 'Торговая лига' },
    goal: { text: 'Собрать казну 1000', progress: 100 },
  }];

  assert.equal(Rivals.prototype.claimClanGoal.call(rivals), true);
  assert.deepEqual([...state.clanGoalsClaimed], ['merchants']);
  assert.match(messages.at(-1).text, /цель.*выполнена.*усилен/i);
  assert.equal(Rivals.prototype.claimClanGoal.call(rivals), false);
  assert.deepEqual([...state.clanGoalsClaimed], ['merchants']);
});

test('an unfinished clan goal cannot be claimed', async () => {
  const { Rivals } = await import('./rivals.js');
  const { rivals, state, messages } = councilWorld();
  rivals.clans = () => [{
    player: true,
    members: ['P', 0],
    doctrine: { id: 'merchants', name: 'Торговая лига' },
    goal: { text: 'Собрать казну 1000', progress: 99 },
  }];

  assert.equal(Rivals.prototype.claimClanGoal.call(rivals), false);
  assert.equal(state.clanGoalsClaimed.size, 0);
  assert.match(messages.at(-1).text, /ещё не выполнена/i);
});

test('the player clan can call one doctrine supply per day', async () => {
  const { Rivals } = await import('./rivals.js');
  const { rivals, state, messages, observedClaimDays } = councilWorld();
  assert.equal(Rivals.prototype.callClanCouncil.call(rivals), true);
  assert.deepEqual(observedClaimDays, [6], 'claim day must be visible before addAll emits an autosave event');
  assert.deepEqual(state.resources, { gold: 20, wood: 0, stone: 0, food: 0, iron: 0 });
  assert.equal(state.clanBoonDay, 6);
  assert.match(messages.at(-1).text, /торговый караван.*золото \+20/i);
  assert.equal(Rivals.prototype.callClanCouncil.call(rivals), false);
  assert.equal(state.resources.gold, 20);
});

test('the clan council needs an ally and becomes available on the next day', async () => {
  const { Rivals } = await import('./rivals.js');
  const solo = councilWorld({ members: ['P'] });
  assert.equal(Rivals.prototype.callClanCouncil.call(solo.rivals), false);
  assert.match(solo.messages.at(-1).text, /союзная деревня/i);

  const nextDay = councilWorld({ doctrine: 'builders', day: 7, claimedDay: 6 });
  assert.equal(Rivals.prototype.callClanCouncil.call(nextDay.rivals), true);
  assert.deepEqual(nextDay.state.resources, { gold: 0, wood: 25, stone: 25, food: 0, iron: 0 });
});

test('the council reports the supplies that actually fit in storage', async () => {
  const { Rivals } = await import('./rivals.js');
  const partial = councilWorld({ resources: { gold: 95 }, caps: { gold: 100 } });
  assert.equal(Rivals.prototype.callClanCouncil.call(partial.rivals), true);
  assert.equal(partial.state.resources.gold, 100);
  assert.match(partial.messages.at(-1).text, /золото \+5/i);

  const full = councilWorld({ resources: { gold: 100 }, caps: { gold: 100 } });
  assert.equal(Rivals.prototype.callClanCouncil.call(full.rivals), false);
  assert.equal(full.state.clanBoonDay, 0);
  assert.match(full.messages.at(-1).text, /склад/i);
});
