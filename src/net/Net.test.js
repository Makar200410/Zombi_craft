import test from 'node:test';
import assert from 'node:assert/strict';
import { diplomacyActionLabel, normalizePartyRoster, partyRoleLabel, syncClanCouncilDay } from './snapState.js';

test('host snapshots synchronize clan council availability to a joined hero', () => {
  const events = [];
  const state = {
    day: 4,
    age: 0,
    timeOfDay: 0.3,
    clanBoonDay: 0,
    clanGoalsClaimed: new Set(),
    resources: { gold: 0 },
  };
  syncClanCouncilDay(state, 4, ['merchants'], type => events.push(type));

  assert.equal(state.clanBoonDay, 4);
  assert.deepEqual([...state.clanGoalsClaimed], ['merchants']);
  assert.ok(events.includes('rivals:changed'), 'open clan panels need to rerender after the host claims');
});

test('diplomacy orders have stable Russian labels for the shared party feed', () => {
  assert.equal(diplomacyActionLabel('war'), 'объявил(а) войну');
  assert.equal(diplomacyActionLabel('support'), 'отправил(а) припасы союзнику');
  assert.equal(diplomacyActionLabel('unknown'), 'изменил(а) дипломатические отношения');
});

test('party roster keeps roles and removes unsafe entries', () => {
  const roster = normalizePartyRoster([
    { id: 0, name: 'Хозяин', role: 'hero' },
    { id: 2, name: '<друг>', role: 'rival', town: 'Речная застава' },
    { id: 3, name: 'лишний', role: 'horde' },
    { id: 4, name: 42 },
  ]);
  assert.deepEqual(roster, [
    { id: 0, name: 'Хозяин', role: 'hero', town: null, connected: true },
    { id: 2, name: '<друг>', role: 'rival', town: 'Речная застава', connected: true },
    { id: 3, name: 'лишний', role: 'horde', town: null, connected: true },
  ]);
  assert.equal(partyRoleLabel('rival'), 'собственная деревня');
  assert.equal(partyRoleLabel('unknown'), 'участник');
});
