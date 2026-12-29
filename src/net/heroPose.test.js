import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { EntityManager } from '../entities/EntityManager.js';
import { TICK, advanceTarget, applyHero, heroPose, heroRow, localPose, newer } from './heroPose.js';

const world = { size: 16384, height: 384 };
const packet = { p: [8000, 321, 8000], yaw: 0, seq: 1 };
const feed = (f, change = {}) => applyHero(f, { ...packet, ...change }, world);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b);
function hero() {
  return {
    kind: 'netplayer', position: new Vector3(), netPos: new Vector3(), object3d: new Group(),
    model: {
      play(a) { this.action = a; },
      setLoop(a) { this.loop = a; },
      setHeld(id) { this.item = id; },
    },
  };
}

test('host relays a player’s latest target, pose and action phase without adding visual lag', () => {
  const host = hero(), guest = hero();
  feed(host);
  const player = {
    position: new Vector3(8001, 321.5, 8000), yaw: -.37, crouching: true, itemId: 'pickaxe_stone',
    model: { lookPitch: .58, action: 'mine', actionT: .24 }, mining: true,
  };
  assert.ok(applyHero(host, { seq: 2, ...localPose(player) }, world));
  advanceTarget(host, TICK / 2);
  near(host.position.x, 8000.5);
  const row = JSON.parse(JSON.stringify(heroRow(1, 'Guest', host.pose)));
  assert.deepEqual(row.slice(0, 9), [1, 'Guest', 8001, 321.5, 8000, -.37, 'pickaxe_stone', 0, 'mine']);
  assert.ok(applyHero(guest, heroPose(row), world));
  assert.deepEqual(guest.position, player.position);
  assert.equal(guest.model.lookPitch, player.model.lookPitch);
  assert.equal(guest.model.loop, 'mine');
  assert.equal(guest.model.item, player.itemId);
  assert.equal(guest.model.actionT, .24);
  assert.ok(guest.crouching);
  player.model.actionT = .03;
  player.mining = player.crouching = false;
  player.charge = .4;
  assert.ok(applyHero(guest, { seq: 3, ...localPose(player) }, world));
  assert.equal(guest.model.actionT, .03);
  assert.equal(guest.model.loop, 'aim');
  assert.equal(guest.crouching, false);
});

test('one tick interpolation takes the short turn at ±π, independent of FPS and without extrapolation', () => {
  for (const dt of [1 / 20, 1 / 60, 1 / 120]) {
    const f = hero();
    feed(f, { yaw: Math.PI - .1 });
    feed(f, { seq: 2, p: [8001, 322, 7999], yaw: .1 - Math.PI, pitch: -.6 });
    for (let i = 0; i < Math.round(TICK / dt); i++) {
      advanceTarget(f, dt);
      const t = (i + 1) * dt / TICK;
      near(f.position.x, 8000 + t);
      near(f.position.y, 321 + t);
      near(f.position.z, 8000 - t);
      near(f.yaw, Math.PI - .1 + .2 * t);
      near(f.model.lookPitch, -.6 * t);
    }
    advanceTarget(f, 2);
    assert.deepEqual(f.position, f.netPos);
    feed(f, { seq: 3, p: [12000, 340, 4000] });
    assert.deepEqual(f.position.toArray(), [12000, 340, 4000]);
    assert.equal(f.speedNow, 0);
  }
});

test('dead heroes stay hidden through culling and snap to the respawn point', () => {
  const f = hero();
  const entities = new EntityManager({ camera: { position: new Vector3(...packet.p) }, scene: {} });
  entities.list.push(f);
  feed(f);
  feed(f, { seq: 2, dead: true });
  entities.cullDistant();
  assert.ok(f.hidden);
  assert.equal(f.object3d.visible, false);
  feed(f, { seq: 3, p: [8002, 320, 8000] });
  assert.equal(f.hidden, false);
  assert.ok(f.object3d.visible);
  assert.equal(f.object3d.position.x, 8002);
  assert.equal(feed(f, { seq: 2, dead: true }), false);
  assert.equal(f.hidden, false);
});

test('legacy peers remain compatible and stale or malformed samples cannot corrupt later movement', () => {
  const f = hero();
  assert.ok(applyHero(f, heroPose([2, 'Friend', 5, 8, 9, 0, null, 0, '']), world));
  assert.ok(feed(f, { seq: undefined }));
  assert.ok(feed(f));
  for (const patch of [
    { p: null }, { p: [0, 0] }, { p: [3, 2, 16384] }, { p: [4, 1, NaN] }, { yaw: Infinity },
    { seq: 0 }, { seq: 1 }, { seq: NaN }, { seq: null }, { seq: undefined },
  ]) assert.equal(feed(f, { seq: 2, ...patch }), false);
  assert.deepEqual(f.netPos.toArray(), packet.p);
  assert.ok(feed(f, { seq: 2, item: 'constructor', a: 'die' }));
  assert.equal(f.model.item, null);
  assert.equal(f.pose.a, '');
  assert.equal(newer(4, 5), false);
});
