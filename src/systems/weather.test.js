import test from 'node:test';
import assert from 'node:assert/strict';
import { Weather, morningMist } from './weather.js';

function weather(timeOfDay) {
  const game = { state: { timeOfDay, day: 4 }, time: 1, running: true, world: { size: 0 },
    camera: { position: { x: 0, y: 0, z: 0 } }, bus: { emit() {} } };
  const w = new Weather(game);
  w.fx = { roofAt: () => -1, update() {} };
  return w;
}

test('mist peaks at sunrise, clears by the new game start and does not return at sunset', () => {
  const w = weather(.25);
  w.update(.1);
  assert.ok(w.fog > 0 && w.rangeMul === 1);
  assert.ok(morningMist(.24) < morningMist(.25));
  assert.ok(morningMist(.27) > morningMist(.29));
  for (const t of [.30, .50, .75, .779, .92]) assert.equal(morningMist(t),0);
});

test('daylight clears overnight storms, loaded fog and weather rolls until dusk', () => {
  const w = weather(.18);
  w.set('storm', 120, true);
  assert.equal(w.rain,1);
  for (const t of [.30, .50, .75, .779]) {
    w.game.state.timeOfDay = t;
    w.update(.1);
    w.set('fog', 60, true);
    assert.equal(w.type,'clear');
    assert.equal(w.rain + w.fog + w.snow + w.storm,0);
    assert.equal(w.rangeMul,1);
  }
  w.game.state.timeOfDay = .81;
  w.set('snow', 60, true);
  assert.equal(w.type,'snow');
});
