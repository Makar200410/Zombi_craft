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
