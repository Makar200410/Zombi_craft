import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePartyRoster, partyReadiness, partyRoleLabel, syncClanCouncilDay } from './snapState.js';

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

test('party roster carries bounded clan identity', () => {
  const roster = normalizePartyRoster([{ id: 1, name: 'Ратник', role: 'rival', clan: 'Союз', doctrine: 'Зодчие', goal: 'Развить деревни', goalProgress: 140 }]);
  assert.equal(roster[0].clan, 'Союз');
  assert.equal(roster[0].goal, 'Развить деревни');
  assert.equal(roster[0].goalProgress, 100);
  assert.equal(partyRoleLabel('rival'), 'собственная деревня');
});

test('party readiness counts only connected members and exposes a safe lobby state', () => {
  assert.deepEqual(partyReadiness([
    { id: 0, name: 'Хозяин', role: 'hero' },
    { id: 1, name: 'Гость', role: 'rival', connected: false },
  ]), { connected: 1, total: 2, ready: false });
  assert.deepEqual(partyReadiness([{ id: 0, name: 'Хозяин', role: 'hero' }]), { connected: 1, total: 1, ready: true });
});
