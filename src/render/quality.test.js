import test from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY, QUALITY_LEVELS, isUltra, viewChunks, pixelRatioFor, nextRenderScale } from './quality.js';
import { HORIZON_LEVELS, HAZE, colorByte } from './farDetail.js';

test('two ultra presets share advanced graphics and have bounded real chunks', () => {
  assert.equal(QUALITY_LEVELS.at(-1), 'ultraHigh');
  assert.ok(isUltra('ultra') && isUltra('ultraHigh') && !isUltra('high'));
  assert.ok(QUALITY.ultraHigh.chunks > QUALITY.ultra.chunks);
  assert.equal(viewChunks('ultraHigh', 0, true), 10);
  assert.equal(viewChunks('ultraHigh', 100, false), 20);
});
test('extended horizon has enough coverage even before moving to a new grid centre', () => {
  assert.equal(HAZE.ultra, 3 * 2048);
  for (const q of ['ultra', 'ultraHigh']) {
    const outer = HORIZON_LEVELS[q].at(-1);
    assert.equal(HORIZON_LEVELS[q].length, 4);
    assert.ok(outer.step * outer.n / 2 * .78 > HAZE[q] + 100);
  }
});
test('automatic resolution caps pixel count and can recover without changing presets', () => {
  const pr = pixelRatioFor('ultraHigh', 2, 3840, 2160, false);
  assert.ok(pr * pr * 3840 * 2160 <= 11000000.1);
  assert.ok(pixelRatioFor('ultraHigh', 1, 1920, 1080, false) > pixelRatioFor('ultra', 1, 1920, 1080, false));
  const lower = nextRenderScale(1, 30, 60);
  assert.equal(lower, .9);
  assert.ok(pixelRatioFor('ultraHigh', 2, 3840, 2160, false, lower) < pr);
  assert.equal(nextRenderScale(lower, 60, 60, 1), lower);
  assert.equal(nextRenderScale(lower, 60, 60, 2), .95);
  assert.equal(pixelRatioFor('ultraHigh', 1, 1920, 1080, false), 1.4);
  assert.equal(nextRenderScale(.55, 10, 60), .55);
  assert.equal(nextRenderScale(1, 30, 30), 1);
});
test('bright snow and dark tones are saturated, never wrapped by Uint8 storage', () => {
  assert.equal(colorByte(269), 255);
  assert.equal(colorByte(-8), 0);
  assert.equal(colorByte(128.6), 129);
});
