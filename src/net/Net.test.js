import test from 'node:test';
import assert from 'node:assert/strict';
import { diplomacyActionLabel, syncClanCouncilDay } from './snapState.js';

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
