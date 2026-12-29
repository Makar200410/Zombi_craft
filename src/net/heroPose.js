import { ITEMS } from '../core/items.js';

export const TICK = 0.1;
const CROUCH = 1, AIM = 2, MINE = 4;
const actions = new Set(['attack', 'chop', 'mine', 'hoe', 'cast', 'shoot', 'hurt', 'hammer', 'harvest']);
const round = n => Math.round(n * 100) / 100;

// Older peers omit sequence numbers. Once this connection has supplied one,
// an older packet must never restore a previous position or undo a respawn.
export function newer(seq, previous) {
  return seq === undefined ? previous === undefined
    : Number.isSafeInteger(seq) && seq >= 0 && (previous === undefined || seq > previous);
}

export function localPose(player) {
  const { position, model } = player;
  return {
    p: [round(position.x), round(position.y), round(position.z)], yaw: round(player.yaw),
    item: player.itemId || null, dead: player.dead ? 1 : 0, a: model?.action || '',
    pitch: round(model?.lookPitch || 0),
    stance: (player.crouching ? CROUCH : 0) | (player.mining ? MINE : player.charge > 0 ? AIM : 0),
    phase: model?.action ? round(model.actionT) : 0,
  };
}

// Preserve the original nine snapshot columns for older guests. The host
// forwards a guest's last accepted pose, not its own interpolated display.
export function heroRow(id, name, pose) {
  const { p, yaw, item, dead, a, pitch, stance, phase, seq } = pose;
  return [id, name, ...p, yaw, item, dead, a, pitch, stance, phase, seq];
}

export function heroPose([, , x, y, z, yaw, item, dead, a, pitch, stance, phase, seq]) {
  return { p: [x, y, z], yaw, item, dead, a, pitch, stance, phase, seq: seq ?? undefined };
}

// Both directions use the same validation before the position can drive chunk
// generation or animation. Allow jumping from the topmost buildable layer.
export function applyHero(figure, data, world) {
  const { p, yaw, seq } = data, old = figure.pose;
  if (!newer(seq, old?.seq) || !Array.isArray(p) || p.length !== 3 ||
      !p.every(Number.isFinite) || !Number.isFinite(yaw)) return false;
  const [x, y, z] = p;
  if (x < 0 || x >= world.size || z < 0 || z >= world.size || y < -10 || y > world.height + 16) return false;

  const dead = data.dead ? 1 : 0;
  const item = typeof data.item === 'string' && Object.hasOwn(ITEMS, data.item) ? data.item : null;
  const a = !dead && actions.has(data.a) ? data.a : '';
  const pitch = Number.isFinite(data.pitch) ? Math.max(-1.3, Math.min(1.3, data.pitch)) : 0;
  const stance = !dead && Number.isInteger(data.stance) ? data.stance & 7 : 0;
  const phase = Number.isFinite(data.phase) ? Math.min(1, Math.max(0, data.phase)) : 0;
  const angle = yaw % (2 * Math.PI);
  figure.pose = { p, yaw: angle, item, dead, a, pitch, stance, phase, seq };
  const reset = !old || old.dead !== dead;
  if (reset) {
    figure.hidden = !!dead;
    figure.object3d.visible = !dead;
    figure.model.action = null;
  }
  setTarget(figure, x, y, z, angle, pitch, reset);
  figure.crouching = !!(stance & CROUCH);
  figure.model.setLoop(stance & MINE ? 'mine' : stance & AIM ? 'aim' : null);
  if (item !== old?.item) figure.model.setHeld(item);
  if (a && (a !== old?.a || phase < old.phase)) {
    // Consecutive attacks can restart without an idle tick between them.
    figure.model.play(a);
    figure.model.actionT = phase;
  }
  return true;
}

export function setTarget(f, x, y, z, yaw, pitch = 0, reset = false) {
  f.netPos.set(x, y, z);
  f.netYaw = yaw;
  f.netPitch = pitch;
  if (reset || f._first || f.position.distanceToSquared(f.netPos) > 64) {
    f._first = false;
    f.position.copy(f.netPos);
    f.yaw = yaw;
    f.model.lookPitch = pitch;
    f.speedNow = f.remaining = 0;
    f.object3d.position.copy(f.position);
    f.object3d.rotation.y = yaw;
  } else f.remaining = TICK;
}

// Travel from the current rendered location to the newest sample in one tick.
// There is no extrapolation into walls if a connection stalls.
export function advanceTarget(f, dt) {
  if (!(f.remaining > 0)) return;
  const k = dt + 1e-9 >= f.remaining ? 1 : dt / f.remaining;
  f.remaining = k === 1 ? 0 : f.remaining - dt;
  f.position.lerp(f.netPos, k);
  const d = f.netYaw - f.yaw;
  f.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * k;
  f.model.lookPitch += (f.netPitch - f.model.lookPitch) * k;
}
