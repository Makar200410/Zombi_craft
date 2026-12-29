import test from 'node:test';
import assert from 'node:assert/strict';
import { isUltra, nextScale, pixelRatio, viewChunks } from './quality.js';
import { HAZE } from './FarTerrain.js';

test('both Ultra modes use HD graphics with separate desktop horizons and mobile bounds', () => {
  for (const [q, radius, horizon] of [['ultra',16,6144], ['ultra_plus',20,8192]]) {
    assert.ok(isUltra(q));
    assert.equal(viewChunks(q, 0, false), radius);
    assert.equal(viewChunks(q, 0, true), 10);
    assert.equal(HAZE[q], horizon);
    assert.ok(pixelRatio(q, 2560, 1440, 2, true) ** 2 * 2560 * 1440 <= 2600001);
  }
  assert.equal(isUltra('high'), false);
  assert.equal(pixelRatio('ultra_plus', 1920, 1080, 1, false), 1.25);
  assert.equal(pixelRatio('ultra', 1920, 1080, 1, false), 1);
});

test('dynamic resolution respects an FPS cap and waits before restoring clarity', () => {
  assert.equal(nextScale(1, 29, 30, 1), 1);
  assert.equal(nextScale(1, 24, 60, 0), .9);
  assert.equal(nextScale(.65, 15, 60, 0), .65);
  assert.equal(nextScale(.8, 60, 60, 1), .8);
  assert.ok(nextScale(.8, 60, 60, 2) > .8);
  const native = pixelRatio('ultra_plus', 3840, 2160, 2, false, 1);
  assert.equal(pixelRatio('ultra_plus', 3840, 2160, 2, false, .8), native * .8);
});
