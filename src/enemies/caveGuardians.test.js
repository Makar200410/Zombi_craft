import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { PROJECTILES } from '../combat/projectiles.js';
import { HumanoidModel } from '../entities/HumanoidModel.js';
import { CreatureModel } from './CreatureModel.js';
import { equipGuardian } from './caveGuardians.js';
import { INTRO } from './waveSchedule.js';
import { ZOMBIE_TYPES } from './zombieTypes.js';

test('cave sentries fit the chamber, spare its walls and stay out of the wave roster', () => {
  for (const kind of ['draugr', 'ember_sentinel', 'rime_wisp']) {
    const type = ZOMBIE_TYPES[kind];
    assert.ok(type.cave && !(kind in INTRO) && type.height <= 2);
    assert.equal(type.blockDps, 0);
    if (type.proj) {
      assert.equal(PROJECTILES[type.proj].kind, type.immune);
      assert.ok(!type.spell.breakBlocks);
    }
    const model = type.model ? new CreatureModel(type.model) : new HumanoidModel({ ...type, skin: {} });
    if (!type.model) equipGuardian(model, kind === 'ember_sentinel');
    model.update(.1);
    const bounds = new Box3().setFromObject(model.group);
    assert.ok(bounds.max.y <= 2 && bounds.min.y > -.01 && !bounds.isEmpty(), kind);
    if (kind === 'draugr') {
      assert.ok(type.hitSlow && model.hand.children.length);
      model.play('attack');
      model.update(.1);
      assert.ok(model.rarm.rotation.x < -1);
    }
    model.dispose();
  }
});

test('ice shards orbit while casting and settle on death', () => {
  const model = new CreatureModel(ZOMBIE_TYPES.rime_wisp.model);
  const shard = model.body.children.at(-1);
  const start = shard.position.clone();
  model.play('cast');
  model.update(.25);
  assert.ok(start.distanceTo(shard.position) > .1);
  model.play('die');
  model.update(.5);
  assert.ok(model.body.position.y < .25);
  model.dispose();
});
