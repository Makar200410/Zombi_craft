import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EventBus } from '../core/events.js';
import { ChunkRenderer } from './ChunkRenderer.js';

function terrain() {
  const world = {
    height: 384, sea: 320, sections: 12, size: 1024,
    dirty: new Set(), isGenerated: () => true, heightAt: () => 325,
  };
  const game = {
    world, camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene(),
    bus: new EventBus(), atlas: { texture: new THREE.Texture() },
    renderer: { viewFar: 320 }, quality: 'high',
  };
  game.camera.position.set(8, 327, 8);
  return new ChunkRenderer(game);
}

test('20-chunk view defers remote and underground sections until the camera approaches', () => {
  const r = terrain(), built = [];
  r.rebuild = key => built.push(key);
  // A surface and the cave directly below, plus the surface near a remote player.
  r.world.dirty = new Set(['19,0,8', '19,0,10', '43,0,10', '0,0,3']);
  r.update();
  assert.deepEqual(built, ['19,0,10']);
  let scheduled = 0;
  const schedule = r._schedule.bind(r);
  r._schedule = (...args) => { scheduled++; schedule(...args); };
  for (let frame = 0; frame < 20; ++frame) r.update();
  assert.equal(scheduled, 0);
  r.game.camera.position.y = 100;
  r.update();
  assert.deepEqual(built, ['19,0,10', '0,0,3']);
  r.game.camera.position.set(19 * 16 + 8, 327, 8);
  r.update();
  assert.equal(built.at(-1), '19,0,8');
  r.game.camera.position.x = 43 * 16 + 8;
  r.update();
  assert.equal(built.at(-1), '43,0,10');
});

test('local edits take priority, edits in flight rebuild once, unloaded work is forgotten', () => {
  const r = terrain(), sent = [], built = [];
  r.mesher = { terminate() {} };
  r._post = key => { sent.push(key); r.inflight.set(key, true); };
  r.rebuild = key => built.push(key);
  for (let i = 12; i >= 0; --i) r.world.dirty.add(i + ',0,10');
  r.update();
  assert.deepEqual(built.sort(), ['0,0,10', '1,0,10']);
  assert.deepEqual(sent, ['2,0,10', '3,0,10', '4,0,10', '5,0,10', '6,0,10', '7,0,10']);
  for (let repeat = 0; repeat < 2; repeat++) {
    r.world.dirty.add('2,0,10');
    r.update();
  }
  assert.equal(sent.length, 6);
  r.game.bus.emit('chunk:unloaded', { cx: 8, cz: 0 });
  r.ready.push({ key: '2,0,10', data: {} });
  r.update();
  assert.equal(sent[6], '2,0,10');
  r.ready.push({ key: '2,0,10', data: {} });
  r.update();
  assert.equal(sent[7], '9,0,10');
});

test('cached terrain coverage shrinks with travel and invalidates when chunks unload', () => {
  const r = terrain();
  for (let cx = 0; cx < 7; ++cx) for (let cz = 0; cz < 7; ++cz) {
    r.meshes.set(cx + ',' + cz + ',10', { cx, cz, solid: new THREE.Mesh(), sky: true });
  }
  const reach = r.surfaceReach(56, 56, 320);
  assert.equal(reach, 52);
  assert.equal(r.surfaceReach(57, 56, 320), reach - 1);
  r.game.bus.emit('chunk:unloaded', { cx: 5, cz: 3 });
  assert.equal(r.surfaceReach(56, 56, 320), 20);
});

test('changing worlds releases geometry, materials, worker and listeners, keeping the shared atlas', () => {
  const r = terrain(), mesh = new THREE.Mesh(new THREE.BoxGeometry(), r.materials.solid);
  const released = [];
  for (const [label, object] of [['mesh', mesh.geometry], ['material', mesh.material], ['atlas', r.game.atlas.texture]]) {
    object.addEventListener('dispose', () => released.push(label));
  }
  r.mesher = { terminate: () => released.push('worker') };
  r.group.add(mesh);
  r.dispose();
  assert.deepEqual(released.sort(), ['material', 'mesh', 'worker']);
  assert.equal(r.group.parent, null);
  assert.equal(r.game.bus.map.get('chunk:generated').size, 0);
  assert.equal(r.game.bus.map.get('chunk:unloaded').size, 0);
});

test('empty sky does not go to the worker but a single high block is enough to draw', () => {
  const r = terrain(), sent = [];
  const col = new Uint8Array(384 * 256);
  r.world.chunksX = 64;
  r.world.cols = [col];
  r.world.lcols = [col.slice()];
  r.mesher = { postMessage: m => sent.push(m.key) };
  r.meshes.set('0,0,11', { solid: new THREE.Mesh() });
  r._post('0,0,11');
  assert.ok(!r.meshes.has('0,0,11'));
  assert.deepEqual(sent, []);
  col[col.length - 1] = 1;
  r._post('0,0,11');
  assert.deepEqual(sent, ['0,0,11']);
});

test('deep cave geometry is released and rebuilt on return without unloading the world', () => {
  const r = terrain(), built = [];
  r.rebuild = key => built.push(key);
  r.meshes.set('0,0,8', { cx: 0, cz: 0, deep: true, solid: new THREE.Mesh() });
  r.game.camera.position.x = 200;
  r.cullDistant();
  r.update();
  assert.ok(!r.meshes.has('0,0,8'));
  assert.deepEqual(built, []);
  r.game.camera.position.x = 8;
  r.update();
  assert.deepEqual(built, ['0,0,8']);
});
