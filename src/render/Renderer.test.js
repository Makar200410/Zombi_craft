import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from './Renderer.js';

test('the ultra lamp catches dark cave entrances before the sky fades', () => {
  let light = 0x0e; // lantern nearby, no daylight
  const view = Object.create(Renderer.prototype);
  view.game = { mode: 'player', world: { size: 128, heightAt: () => 50, getLight: () => light } };
  view.keyLight = { visible: true };
  view.camera = { position: { x: 32, y: 46, z: 32 } };
  assert.equal(view._caveFactor(1), 0);
  assert.ok(view._lamp > .5 && view._lamp < 1);
  light = 0xf0; // open to the sky at the same depth
  view._caveFactor(1);
  assert.equal(view._lamp, 0);
  view.camera.position.y = 20;
  assert.equal(view._caveFactor(1), 1);
  assert.equal(view._lamp, 1);
  view.game.mode = 'command';
  assert.equal(view._caveFactor(1), 0);
  assert.equal(view._lamp, 0);
});
