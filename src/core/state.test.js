import test from 'node:test';
import assert from 'node:assert/strict';
import { GameState } from './state.js';

test('completed clan goals survive saving and loading', () => {
  const bus = { emit() {} };
  const state = new GameState(bus);
  state.clanGoalsClaimed.add('builders');

  const restored = new GameState(bus);
  restored.deserialize(state.serialize());

  assert.deepEqual([...restored.clanGoalsClaimed], ['builders']);
});
