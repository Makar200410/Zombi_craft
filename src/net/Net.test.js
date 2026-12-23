import test from 'node:test';
import assert from 'node:assert/strict';
import { syncClanCouncilDay } from './snapState.js';

test('host snapshots synchronize clan council availability to a joined hero', () => {
  const events = [];
  const state = {
    day: 4,
    age: 0,
    timeOfDay: 0.3,
    clanBoonDay: 0,
    resources: { gold: 0 },
  };
  syncClanCouncilDay(state, 4, type => events.push(type));

  assert.equal(state.clanBoonDay, 4);
  assert.ok(events.includes('rivals:changed'), 'open clan panels need to rerender after the host claims');
});
