// The hero: first/third-person movement, hotbar, mining/placing, weapons & spells, death/respawn.
import * as THREE from 'three';
import { planInstallation, assemble } from '../systems/installations.js';
import { STATIONS } from '../systems/crafting.js';
import { B as _B, WATER_IDS } from '../core/blocks.js';
const STATION_OF_BLOCK = { [_B.WORKBENCH]: 'workbench', [_B.FURNACE]: 'furnace', [_B.IRON_BLOCK]: 'anvil', [_B.ARCANE_TABLE]: 'arcane' };
import { Entity } from '../entities/Entity.js';
import { HumanoidModel } from '../entities/HumanoidModel.js';
import { ITEMS, DEFAULT_HOTBAR, RESOURCE_LABELS, ARMOR_SLOTS } from '../core/items.js';
import { B, BLOCKS, PALETTE, LOG_BLOCKS, LEAF_BLOCKS } from '../core/blocks.js';
import { playerSkin } from '../art/skins.js';
import { Viewmodel } from './Viewmodel.js';
import { BlockCursor } from './BlockCursor.js';

const WALK = 4.4, SPRINT_MUL = 1.45, CROUCH_MUL = 0.33, SWIM_MUL = 0.6;
const JUMP_V = 8.7, COYOTE = 0.12, JUMP_BUFFER = 0.16;
const REACH = 6;
const STAMINA_MAX = 100, SPRINT_COST = 14, STAMINA_REGEN = 22;
const RESPAWN_TIME = 12;

export const RESEARCH_NAMES = {
  masonry: 'Каменная кладка', agriculture: 'Земледелие', mining: 'Горное дело', smithing: 'Кузнечное дело',
  archery: 'Стрельба из лука', mechanics: 'Механика', fortification: 'Фортификация', gunpowder: 'Порох',
  ballistics: 'Баллистика', alchemy: 'Алхимия', arcana: 'Тайные искусства', frost_magic: 'Магия льда',
  storm_magic: 'Магия бури', restoration: 'Магия исцеления', crystal_forging: 'Кристальная ковка', meteor: 'Звездопад',
};

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _dir = new THREE.Vector3();

export class Player extends Entity {
  constructor(game) {
    super(game, { kind: 'player', faction: 'village', maxHp: 100, radius: 0.3, height: 1.8, autoStep: false });
    this.name = 'Герой';
    this.mana = 100; this.maxMana = 100; this.manaRegen = 4;
    this.stamina = STAMINA_MAX; this.maxStamina = STAMINA_MAX;
    this.hotbar = [...DEFAULT_HOTBAR];
    this.selected = 0;
    this.buildBlock = B.PLANKS;
    this.cooldowns = {};
    this.firstPerson = true;
    this.sprinting = false; this.crouching = false;
    this.charge = 0;              // bow draw 0..1
    this.recoil = 0;              // consumed by CameraRig (pitch kick)
    this.bobPhase = 0; this.bobAmount = 0; this.landDip = 0;
    this.deadT = 0;
    this.target = { block: null, entity: null, place: null };
    this._coyote = 0; this._jumpBuf = 0; this._fallStart = null; this._stepDist = 0; this._staminaDelay = 0;
    this._mineKey = ''; this._mineSoundT = 0; this._mineFxT = 0; this.mining = false;
    this._placeT = 0; this._wheelAcc = 0; this._hintT = 0; this._lastFrame = -1;
    this._prevPrimary = false; this._prevSecondary = false;
    this._wasInWater = false;
    this._lightCache = { s: 1, b: 0 }; this._lightT = 0;
    this.lookPitch = 0;
  }

  init() {
    const g = this.game;
    // third-person / command-mode body
    try {
      this.skin = playerSkin();
      this.model = new HumanoidModel({ skin: this.skin, height: 1.8 });
      this.object3d.add(this.model.group);
    } catch (e) { console.warn('[player] model unavailable', e); this.model = null; }
    // first-person viewmodel (camera must be in the scene for its children to render)
    this.viewmodel = new Viewmodel(g, this);
    if (!g.camera.parent) g.scene.add(g.camera);
    let armGeo = null, skinTex = null;
    if (this.model) {
      const armMesh = this.model.rarm.children.find(c => c.isMesh);
      armGeo = armMesh?.geometry || null;
      skinTex = this.model.material.map;
    }
    this.viewmodel.attach(g.camera, armGeo, skinTex);
    this.viewmodel.setVisible(false);
    this.cursor = new BlockCursor(g);
    g.bus.on('world:ready', () => { this.cursor?.hide(); });
    g.bus.on('mode:changed', ({ mode }) => {
      this.charge = 0; this.mining = false;
      this.model?.setLoop(null);
      if (mode === 'command') this.cursor?.hide();
    });
    g.bus.on('research:done', () => this._emitHotbar());
    g.bus.on('item:unlocked', () => this._emitHotbar());
  }

  // ------------------------------------------------------------------ API
  /** Seconds until respawn while dead (for the death screen). */
  get respawnIn() { return this.dead ? Math.max(0, RESPAWN_TIME - this.deadT) : 0; }
  get item() { return ITEMS[this.hotbar[this.selected]] || null; }
  get itemId() { return this.hotbar[this.selected] || null; }

  selectSlot(i) {
    this.installation = null;
    const n = this.hotbar.length;
    if (!n) return;
    i = ((i % n) + n) % n;
    if (i === this.selected) return;
    this.selected = i;
    this.charge = 0; this.mining = false;
    const id = this.hotbar[i];
    this.game.bus.emit('hotbar:select', { index: i, itemId: id });
    this.game.audio?.play('ui_click', { volume: 0.35, pitch: 1.3 });
    if (id && !this.isUnlocked(id)) this._lockedToast(id, true);
  }
  _emitHotbar() { this.game.bus.emit('hotbar:select', { index: this.selected, itemId: this.itemId }); }

  isUnlocked(itemId) {
    const it = ITEMS[itemId];
    if (!it) return false;
    const cr = this.game.crafting;
    if (cr) return cr.owns(itemId);
    if (!it.research) return true;
    const st = this.game.state;
    if (st.unlockedItems?.has(itemId) || st.researchDone?.has(it.research)) return true;
    try { if (this.game.research?.isDone?.(it.research)) return true; } catch (e) { /* ignore */ }
    return false;
  }
  researchName(id) {
    const r = this.game.research;
    try {
      return r?.getName?.(id) || r?.techs?.[id]?.name || r?.tree?.[id]?.name || r?.TECHS?.[id]?.name || RESEARCH_NAMES[id] || id;
    } catch (e) { return RESEARCH_NAMES[id] || id; }
  }
  _lockedToast(itemId, force = false) {
    if (!force && this.game.time < this._hintT) return;
    this._hintT = this.game.time + 1.5;
    const it = ITEMS[itemId];
    const cr = this.game.crafting;
    if (cr && cr.researched(itemId)) {
      const r = cr.recipeForItem(itemId);
      this.game.bus.emit('toast', { text: `«${it.name}» нужно создать: кнопка «Крафт»${r ? ' → ' + (STATIONS[r.station]?.name || '') : ''}`, kind: 'info' });
      return;
    }
    this.game.bus.emit('toast', { text: `Требуется исследование: ${this.researchName(it.research)}, затем крафт`, kind: 'bad' });
  }
  _hint(text, kind = 'info') {
    if (this.game.time < this._hintT) return;
    this._hintT = this.game.time + 2;
    this.game.bus.emit('toast', { text, kind });
  }

  setBuildBlock(id) {
    if (!BLOCKS[id]) return;
    this.buildBlock = id;
    this.game.bus.emit('build:block', { id });
  }
  cycleBuildBlock(dir = 1) {
    const i = PALETTE.indexOf(this.buildBlock);
    const n = PALETTE.length;
    this.setBuildBlock(PALETTE[(((i < 0 ? 0 : i) + dir) % n + n) % n]);
    const b = BLOCKS[this.buildBlock];
    this._hintT = 0;
    this._hint(`Блок: ${b.label}${costText(b.cost)}`);
  }
  toggleView() { this.game.cameraRig?.toggleView?.(); }

  cooldownFrac() { const id = this.itemId; return id && this.game.combat?.cooldownFrac ? this.game.combat.cooldownFrac(this, id) : 0; }

  /** Aim ray from the eye towards the crosshair (handles third-person parallax). */
  getAim() {
    const g = this.game, rig = g.cameraRig, cam = g.camera;
    const fwd = rig?.forward || _dir.set(0, 0, 1);
    const eye = new THREE.Vector3(this.position.x, (rig?.eyeY ?? this.position.y + 1.62), this.position.z);
    if (this.firstPerson) return { origin: cam.position.clone(), dir: fwd.clone() };
    const hb = g.world.raycast(cam.position, fwd, 120, { solidOnly: true });
    const he = g.entities.raycast(cam.position, fwd, hb ? hb.dist : 120, e => e !== this && !e.dead && e.kind !== 'projectile');
    const pt = he ? cam.position.clone().addScaledVector(fwd, he.dist) : hb ? hb.point.clone() : cam.position.clone().addScaledVector(fwd, 120);
    const dir = pt.sub(eye);
    if (dir.dot(fwd) < 0.2 || dir.lengthSq() < 0.5) return { origin: eye, dir: fwd.clone() };
    return { origin: eye, dir: dir.normalize() };
  }
  /** Where visual projectiles leave from (viewmodel tip in FP, right hand in TP). */
  muzzle(aim) {
    if (this.firstPerson && this.viewmodel?.root.visible) {
      const p = this.viewmodel.tipWorld(new THREE.Vector3());
      // never spawn behind a wall the eye can see past
      const d = p.clone().sub(aim.origin); const len = d.length();
      if (len > 0.01 && this.game.world.raycast(aim.origin, d.divideScalar(len), len, { solidOnly: true })) return aim.origin.clone().addScaledVector(aim.dir, 0.2);
      return p;
    }
    if (this.model) { const p = new THREE.Vector3(); this.model.hand.getWorldPosition(p); return p.addScaledVector(aim.dir, 0.4); }
    return aim.origin.clone().addScaledVector(aim.dir, 0.5);
  }

  // ------------------------------------------------------------------ lifecycle
  onNewGame() {
    this.installation = null; this._rigClick = false;
    this.hotbar = [...DEFAULT_HOTBAR];
    this.armor = {}; this._armorLook?.();
    this.selected = 0;
    this.buildBlock = B.PLANKS;
    this.cooldowns = {}; this._cdUntil = {};
    this.revive();
    const sp = this.findSpawn(true);
    this.position.copy(sp);
    this.velocity.set(0, 0, 0);
    // face the village center
    const w = this.game.world;
    const th = this.game.village?.townHall;
    const tx = th ? (th.center?.x ?? th.x) : w.homeX, tz = th ? (th.center?.z ?? th.z) : w.homeZ;
    const yaw = Math.atan2(tx - sp.x, tz - sp.z);
    if (Number.isFinite(yaw)) { this.yaw = yaw; if (this.game.cameraRig) this.game.cameraRig.yaw = yaw; }
    if (!this.game.entities.list.includes(this)) this.game.entities.add(this);
    this._emitHotbar();
  }

  revive() {
    this.dead = false; this.removeAt = 0; this.deadT = 0;
    this.hp = this.maxHp; this.mana = this.maxMana; this.stamina = STAMINA_MAX;
    this.burnTimer = 0; this.slowTimer = 0; this.stunTimer = 0;
    this.charge = 0; this.recoil = 0; this.mining = false; this._fallStart = null;
    this.invuln = 2.5;
    if (this.model) { this.model.play('none'); this.model.root.rotation.x = 0; this.model.root.position.y = 0; }
  }

  /** Walkable spot next to the town hall (or the map center). */
  findSpawn(initial = false) {
    const g = this.game, w = g.world, v = g.village;
    if (v?.netSpawn) return v.netSpawn.clone();          // a joined network game: where the host put us
    const th = v?.townHall;
    // Start on the village road with a clear view of the hall and the skyline.
    if (initial && th?.door && !v.mirror) {
      const x = Math.floor(th.door.x), z = Math.floor(th.door.z) + 9;
      if (w.getBlock(x, th.y, z) === B.PATH && w.isWalkable(x, th.y + 1, z))
        return new THREE.Vector3(x + .5, th.y + 1, z + .5);
    }
    let cx = w.homeX ?? w.size / 2, cz = w.homeZ ?? w.size / 2;
    if (th) {
      cx = th.center?.x ?? th.x ?? cx; cz = th.center?.z ?? th.z ?? cz;
      const sz = th.def?.size || th.typeDef?.size || th.size;
      if (Array.isArray(sz) && th.center === undefined) { cx += sz[0] / 2; cz += sz[1] / 2; }
      // prefer the doorstep: in front of the hall (+z side for rot 0)
    }
    const bAt = (x, y, z) => { try { return v?.buildingAt?.(x, y, z) || null; } catch (e) { return null; } };
    for (let r = th ? 2 : 0; r < 40; r++) {
      const steps = Math.max(1, Math.round(r * 6));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2 + r * 0.7;
        const x = Math.floor(cx + Math.cos(a) * r), z = Math.floor(cz + Math.sin(a) * r);
        if (x < 2 || z < 2 || x >= w.size - 2 || z >= w.size - 2) continue;
        const y = w.surfaceY(x, z) + 1;
        const below = w.getBlock(x, y - 1, z);
        if (WATER_IDS[below] || BLOCKS[below]?.render === 'cutout') continue;
        if (bAt(x, y - 1, z) || bAt(x, y, z) || bAt(x, y + 1, z)) continue;
        if (!w.isWalkable(x, y, z)) continue;
        if (WATER_IDS[w.getBlock(x, y, z)]) continue;
        return new THREE.Vector3(x + 0.5, y, z + 0.5);
      }
    }
    return new THREE.Vector3(cx, w.surfaceY(cx, cz) + 1, cz);
  }

  respawn() {
    this.installation = null; this._rigClick = false;
    this.revive();
    this.position.copy(this.findSpawn());
    this.velocity.set(0, 0, 0);
    if (this.game.cameraRig) this.game.cameraRig.eyeY = null;
    this.game.bus.emit('player:respawn', { amount: 0, source: null });
    this.game.bus.emit('toast', { text: 'Вы очнулись у ратуши', kind: 'info' });
  }

  /** Magic Recall Mirror: teleports the hero back to the village Town Hall from anywhere (caves, mines, battle). */
  useRecallMirror() {
    const g = this.game;
    const combat = g.combat;
    if (combat && combat.cooldownLeft(this, 'recall_mirror') > 0) {
      this._hint('Зеркало перезаряжается…');
      return;
    }
    if (combat?.startCooldown) combat.startCooldown(this, 'recall_mirror', ITEMS.recall_mirror?.cooldown || 2.0);
    else this.cooldowns.recall_mirror = (ITEMS.recall_mirror?.cooldown || 2.0);

    // Departure particles
    g.particles?.emit({
      pos: { x: this.position.x, y: this.position.y + 1.0, z: this.position.z },
      count: 28,
      colors: [0x5ad0f0, 0xa8f4ff, 0xfad650, 0xffffff],
      additive: true,
      speed: 4,
      gravity: -1,
      life: 0.9,
      size: 0.22,
    });

    this.viewmodel?.play?.('cast');
    this.model?.play?.('cast');

    const dest = this.findSpawn();
    this.position.copy(dest);
    this.velocity.set(0, 0, 0);
    if (g.cameraRig) g.cameraRig.eyeY = null;

    // Arrival particles at the village Town Hall
    g.particles?.emit({
      pos: { x: this.position.x, y: this.position.y + 1.0, z: this.position.z },
      count: 34,
      colors: [0x5ad0f0, 0xa8f4ff, 0xfad650, 0xffffff],
      additive: true,
      speed: 4.5,
      gravity: -1.2,
      life: 1.1,
      size: 0.24,
    });

    g.audio?.play?.('level_up', { volume: 0.75, pitch: 1.3 });
    navigator.vibrate?.(18);
    g.bus.emit('toast', { text: '✨ Зеркало возврата перенесло вас в деревню!', kind: 'good' });
  }

  /** Armour: equipped pieces per slot (item ids) and their total defence. */
  get armorDefense() { let d = 0; for (const s of ARMOR_SLOTS) d += ITEMS[this.armor?.[s]]?.def || 0; return d; }
  equipArmor(id) {
    const it = ITEMS[id];
    if (!it || it.kind !== 'armor') return;
    this.armor = this.armor || {};
    this.armor[it.slot] = this.armor[it.slot] === id ? null : id;
    this._armorLook();
    this.game.bus.emit('armor:changed', { armor: this.armor });
  }
  /** Third-person look: a helmet in the colour of the head piece. */
  _armorLook() {
    const m = this.model; if (!m) return;
    if (m.hat) { m.hat.parent?.remove(m.hat); m.hat = null; }
    const head = ITEMS[this.armor?.head];
    if (head) m.addHat(head.tier === 'crystal' ? 'crown' : 'helmet', head.color);
  }

  damage(amount, source, opts = {}) {
    if (this.dead || amount <= 0) return false;
    if (this.invuln > 0 && opts.kind !== 'fall' && opts.kind !== 'void') return false;
    // armour softens blows, fire and acid (not falls or the void)
    if (opts.kind !== 'fall' && opts.kind !== 'void') amount *= 1 - Math.min(0.7, this.armorDefense * 0.03);
    const died = super.damage(amount, source, opts);
    this.game.bus.emit('player:damaged', { amount, source, kind: opts.kind });
    if (!died) this.game.audio?.play('player_hurt', { volume: 0.8, pitch: 0.95 + Math.random() * 0.1 });
    if (this.model && !died) this.model.play('hurt');
    this._knockT = opts.knockback ? 0.25 : 0;
    return died;
  }

  onDeath(source) {
    this.deadT = 0;
    this.charge = 0; this.mining = false;
    this.game.state.stats.deaths = (this.game.state.stats.deaths || 0) + 1;
    this.game.audio?.play('death', { volume: 1 });
    this.game.bus.emit('player:died', { amount: 0, source });
    this.cursor?.hide();
  }

  serialize() {
    return {
      pos: [this.position.x, this.position.y, this.position.z], yaw: this.game.cameraRig?.yaw ?? this.yaw, pitch: this.game.cameraRig?.pitch ?? 0,
      hp: this.hp, mana: this.mana, stamina: this.stamina, hotbar: [...this.hotbar], selected: this.selected,
      buildBlock: this.buildBlock, view: this.game.cameraRig?.view || 'fp', armor: { ...(this.armor || {}) },
    };
  }
  deserialize(o = {}) {
    this.installation = null; this._rigClick = false;
    this.revive();
    this.invuln = 1;
    if (Array.isArray(o.pos)) this.position.set(o.pos[0], o.pos[1], o.pos[2]);
    this.velocity.set(0, 0, 0);
    if (Array.isArray(o.hotbar) && o.hotbar.length) this.hotbar = o.hotbar.filter(id => ITEMS[id]);
    // older saves carried the builder's hammer: blocks from the inventory took its place
    const hi = this.hotbar.indexOf('build_hammer');
    if (hi >= 0) this.hotbar[hi] = this.hotbar.includes('blk_10') ? null : 'blk_10';
    if (!this.hotbar.length) this.hotbar = [...DEFAULT_HOTBAR];
    // Ensure every player (including existing saves) has the Recall Mirror in their hotbar
    if (!this.hotbar.includes('recall_mirror')) {
      const emptyIdx = this.hotbar.findIndex(id => !id || id === 'staff_frost');
      if (emptyIdx >= 0) this.hotbar[emptyIdx] = 'recall_mirror';
      else if (this.hotbar.length < 9) this.hotbar.push('recall_mirror');
      else this.hotbar[4] = 'recall_mirror';
    }
    this.selected = Math.min(this.hotbar.length - 1, Math.max(0, o.selected | 0));
    if (typeof o.hp === 'number' && o.hp > 0) this.hp = Math.min(this.maxHp, o.hp);
    if (typeof o.mana === 'number') this.mana = Math.min(this.maxMana, o.mana);
    if (typeof o.stamina === 'number') this.stamina = o.stamina;
    if (BLOCKS[o.buildBlock]) this.buildBlock = o.buildBlock;
    this.armor = {};
    for (const sl of ARMOR_SLOTS) if (ITEMS[o.armor?.[sl]]) this.armor[sl] = o.armor[sl];
    this._armorLook();
    const rig = this.game.cameraRig;
    if (rig) { rig.yaw = o.yaw ?? 0; rig.pitch = o.pitch ?? 0; rig.view = o.view === 'tp' ? 'tp' : 'fp'; rig.eyeY = null; rig.trans = null; }
    this.yaw = o.yaw ?? 0;
    // make sure we're not stuck inside blocks after load
    const w = this.game.world;
    if (w && (w.isSolid(this.position.x, this.position.y + 0.1, this.position.z) || w.isSolid(this.position.x, this.position.y + 1.5, this.position.z))) this.position.copy(this.findSpawn());
    if (!this.game.entities.list.includes(this)) this.game.entities.add(this);
    this._emitHotbar();
  }

  // ------------------------------------------------------------------ frame
  update(dt) {
    const g = this.game;
    // called both by the system loop and EntityManager — run once per frame
    if (this._lastFrame === g.time) return;
    this._lastFrame = g.time;
    if (!g.world || !g.running) return;
    const input = g.input, cmd = g.mode === 'command';
    this.tickStatus(dt);
    this.landDip = Math.max(0, this.landDip - dt * 1.2);

    if (this.dead) {
      this.deadT += dt;
      this.velocity.x *= 0.9; this.velocity.z *= 0.9;
      this.physics(dt);
      if (this.deadT >= RESPAWN_TIME) this.respawn();
      this._visuals(dt, false);
      return;
    }

    if (!cmd) this._handleKeys(input);
    this._move(dt, input, cmd);
    this._regen(dt);
    if (!cmd) this._interact(dt, input);
    else { this.mining = false; this.charge = 0; this.target.block = this.target.entity = this.target.place = null; }
    this._visuals(dt, !cmd);
  }

  _handleKeys(input) {
    for (let i = 0; i < 9; i++) if (input.consumePressed('Digit' + (i + 1)) || input.consumePressed('Numpad' + (i + 1))) this.selectSlot(i);
    if (input.consumePressed('Digit0')) this.selectSlot(9);
    if (input.wheel) {
      // exactly one slot per wheel notch (a notch is ~100 px; touchpads send many small deltas)
      this._wheelAcc += input.wheel;
      const now = this.game.time;
      if (Math.abs(this._wheelAcc) >= 40 && now - (this._wheelAt || 0) > 0.07) {
        const dir = this._wheelAcc > 0 ? 1 : -1;
        this._wheelAcc = 0; this._wheelAt = now;
        this.selectSlot(this.selected + dir);
      } else if (Math.abs(this._wheelAcc) >= 40) this._wheelAcc = 0;
    } else this._wheelAcc *= 0.8;
    if (input.consumePressed('KeyV') || input.consumePressed('F5')) this.toggleView();
  }

  _move(dt, input, cmd) {
    const g = this.game, a = input.actions;
    const yaw = g.cameraRig ? g.cameraRig.yaw : this.yaw;
    let mx = cmd ? 0 : input.move.x, my = cmd ? 0 : input.move.y;
    if (this.stunTimer > 0) { mx = my = 0; }
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
    let wx = fx * my + rx * mx, wz = fz * my + rz * mx;
    const wl = Math.hypot(wx, wz);
    if (wl > 1) { wx /= wl; wz /= wl; }
    // crouch / sprint
    this.crouching = !cmd && a.crouch && !this.inWater;
    const wantSprint = !cmd && a.sprint && my > 0.3 && !this.crouching && this.charge === 0;
    if (wantSprint && (this.sprinting ? this.stamina > 0 : this.stamina > 12)) this.sprinting = true;
    else if (!wantSprint || this.stamina <= 0) this.sprinting = false;
    if (this.sprinting && wl > 0.1) { this.stamina = Math.max(0, this.stamina - SPRINT_COST * dt); this._staminaDelay = 0.9; }
    let speed = WALK * (this.sprinting ? SPRINT_MUL : 1) * (this.crouching ? CROUCH_MUL : 1) * (this.inWater ? SWIM_MUL : 1) * this.speedMul;
    if (this.charge > 0) speed *= 0.5;
    if (this.mining) speed *= 0.85;
    const tx = wx * speed, tz = wz * speed;
    const v = this.velocity;
    this._knockT = Math.max(0, (this._knockT || 0) - dt);
    const k = this._knockT > 0 ? 2 : this.onGround ? (wl > 0.05 ? 16 : 20) : this.inWater ? 5 : (wl > 0.05 ? 5 : 1.2);
    const f = 1 - Math.exp(-k * dt);
    v.x += (tx - v.x) * f; v.z += (tz - v.z) * f;

    // crouch edge safety: don't walk off ledges while sneaking
    if (this.crouching && this.onGround) {
      const w = g.world, p = this.position;
      const ground = (x, z) => { const r = this.radius - 0.05; for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) if (w.isSolid(x + ox, p.y - 0.5, z + oz)) return true; return false; };
      if (!ground(p.x + v.x * dt * 2, p.z)) v.x = 0;
      if (!ground(p.x, p.z + v.z * dt * 2)) v.z = 0;
    }

    // jump: buffered press + coyote time; swimming
    if (this.onGround) this._coyote = COYOTE; else this._coyote -= dt;
    if (!cmd && input.consumePressed('Space')) this._jumpBuf = JUMP_BUFFER; else this._jumpBuf -= dt;
    if (!cmd && this.inWater) {
      if (a.jump) { v.y = Math.min(v.y + 26 * dt, 3.4); if (this.hitWall) v.y = Math.max(v.y, 5.5); }
      this._jumpBuf = 0;
    } else if (!cmd && (this._jumpBuf > 0 || (a.jump && this.onGround)) && this._coyote > 0 && this.stunTimer <= 0) {
      v.y = JUMP_V;
      this._jumpBuf = 0; this._coyote = 0;
      if (this.sprinting) { v.x += fx * 1.2; v.z += fz * 1.2; this.stamina = Math.max(0, this.stamina - 3); }
    }

    // ladders: push forward or hold jump to climb, crouch to hold on
    this.climb = !cmd && this.onLadder && (my > 0.2 || a.jump);
    this.sneak = this.crouching;
    if (this.climb) this._fallStart = null;
    // physics (touch players get auto-step up single blocks)
    this.autoStep = !!g.isTouch && !this.crouching;
    const wasGround = this.onGround, wasWater = this.inWater;
    const vyBefore = v.y;
    this.physics(dt);
    // falling / landing
    if (!this.onGround && !this.inWater) { if (this._fallStart === null || this.position.y > this._fallStart) this._fallStart = this.position.y; }
    if (this.inWater) this._fallStart = null;
    if (this.onGround && !wasGround) {
      const fall = this._fallStart !== null ? this._fallStart - this.position.y : 0;
      this._fallStart = null;
      if (fall > 1.2) {
        this.landDip = Math.min(0.28, 0.05 + fall * 0.03);
        this._footstep(0.6, 0.8);
      }
      if (fall > 4) {
        const dmg = Math.round((fall - 3.5) * 6);
        this.damage(dmg, null, { kind: 'fall' });
        g.cameraRig?.shake?.(Math.min(0.5, fall * 0.04));
      }
    }
    void vyBefore;
    if (this.inWater && !wasWater && this.velocity.y < -3) {
      g.audio?.play('splash', { pos: this.position, volume: 0.7 });
      g.particles.emit({ pos: _v.copy(this.position).setY(Math.floor(this.position.y) + 0.9), count: 18, colors: [0xcfe8ff, 0x8ab8e8, 0xffffff], speed: 2.5, dir: { x: 0, y: 3, z: 0 }, gravity: 14, life: 0.7, size: 0.12 });
    }
    // footsteps & head bob
    const hs = Math.hypot(v.x, v.z);
    if (this.onGround && hs > 0.6) {
      this._stepDist += hs * dt;
      const stride = this.sprinting ? 2.5 : this.crouching ? 1.4 : 2.1;
      if (this._stepDist > stride) { this._stepDist = 0; this._footstep(this.crouching ? 0.15 : 0.32, 1); }
      this.bobPhase += dt * hs * 2.05;
      this.bobAmount += (Math.min(1.3, hs / WALK) - this.bobAmount) * Math.min(1, dt * 8);
    } else {
      this.bobAmount += (0 - this.bobAmount) * Math.min(1, dt * 6);
      if (this.inWater && hs > 0.5) this.bobPhase += dt * hs * 1.2;
    }
  }

  _footstep(volume, pitchMul) {
    const w = this.game.world, p = this.position;
    const id = w.getBlock(p.x, p.y - 0.2, p.z);
    const b = BLOCKS[id];
    if (!b || id === B.AIR) return;
    const snd = b.tool === 'pick' ? 'step_stone' : (b.tool === 'axe' || id === B.PLANKS) ? 'step_wood' : 'step_grass';
    this.game.audio?.play(snd, { pos: p, volume, pitch: (0.85 + Math.random() * 0.3) * pitchMul });
  }

  _regen(dt) {
    const alch = this.game.state.researchDone?.has('alchemy');
    this.mana = Math.min(this.maxMana, this.mana + this.manaRegen * (alch ? 1.5 : 1) * dt);
    this._staminaDelay -= dt;
    if (this._staminaDelay <= 0) this.stamina = Math.min(STAMINA_MAX, this.stamina + STAMINA_REGEN * dt);
    // slow natural healing when not hurt recently
    if (this.hp < this.maxHp && this.game.time - (this._lastHurt || -99) > 6) this.hp = Math.min(this.maxHp, this.hp + 0.6 * dt);
  }
  onHurt() { this._lastHurt = this.game.time; }

  // ------------------------------------------------------------------ interaction
  _interact(dt, input) {
    const g = this.game, w = g.world, combat = g.combat, a = input.actions;
    const id = this.itemId, it = this.item;
    const unlocked = id ? this.isUnlocked(id) : true;
    // a block in hand (Minecraft-style hotbar) places that block
    if (it?.kind === 'block') this.buildBlock = it.blockId;
    const building = it?.kind === 'block';
    const pressP = a.primary && !this._prevPrimary, releaseP = !a.primary && this._prevPrimary;
    const pressS = a.secondary && !this._prevSecondary;
    this._prevPrimary = a.primary; this._prevSecondary = a.secondary;

    // targets
    const rig = g.cameraRig, cam = g.camera;
    const fwd = rig.forward;
    const eyeY = rig.eyeY ?? this.position.y + 1.62;
    const eye = _v2.set(this.position.x, eyeY, this.position.z);
    const t0 = Math.max(0, _v.subVectors(eye, cam.position).dot(fwd));
    const rayO = _v.copy(cam.position).addScaledVector(fwd, t0);
    const hit = w.raycast(rayO, fwd, REACH);
    const ent = g.entities.raycast(rayO, fwd, hit ? hit.dist : REACH, e => e !== this && !e.dead && e.kind !== 'projectile');
    this.target.block = hit && !ent ? hit : (hit && ent && hit.dist < ent.dist ? hit : null);
    this.target.entity = ent ? ent.entity : null;

    // A rig is previewed as one assembly. Consume the click until release so
    // the held tool cannot also mine, fire or place a block underneath it.
    if (this.installation || (this._rigClick && (a.primary || a.secondary))) {
      this.mining = false; this.charge = 0; this.target.place = null;
      const design = this.installation;
      this.cursor.update(dt, this.target.block, null);
      if (!design) return;
      if (pressP || pressS) {
        const error = pressS ? assemble(g, design, this.target.block) : '';
        if (!error) { this.installation = null; this._rigClick = true; }
        g.bus.emit('toast', { text: error || (pressP ? 'Сборка отменена' : 'Готово! ' + design.name + ' · ПКМ для проверки привода'), kind: error ? 'bad' : 'info' });
      }
      if (this.installation) this.cursor.showRig(planInstallation(g, design, this.target.block));
      return;
    }
    this._rigClick = false;

    // placement preview for a block in hand
    let ghost = null;
    if (building && this.target.block) ghost = this._placeCell(this.target.block);
    this.target.place = ghost;

    let mining = false;
    // a caravan's merchant: trade with him
    if (pressS && this.target.entity?.trader) {
      g.bus.emit('ui:trade', { town: this.target.entity.rivalId });
      this._prevSecondary = true;
      this.cursor.update(dt, this.target.block, null);
      return;
    }
    // interact with crafting stations (workbench, furnace, anvil, arcane table)
    if (pressS && !building && this.target.block && STATION_OF_BLOCK[this.target.block.id]) {
      g.bus.emit('ui:craft', { station: STATION_OF_BLOCK[this.target.block.id] });
      this._prevSecondary = true;
      this.cursor.update(dt, this.target.block, null);
      return;
    }
    if (!it) { this.mining = false; this.cursor.update(dt, this.target.block, null); return; }
    if (!unlocked) {
      if (pressP || pressS) { this._lockedToast(id); g.audio?.play('mana_empty', { volume: 0.4, pitch: 0.7 }); }
      this.charge = 0;
    } else {
      const aim = () => this.getAim();
      switch (it.kind) {
        case 'melee': case 'tool': case 'build': case 'block': {
          if (id === 'blueprint_frame') { if (pressP) g.blueprints?.click(this.target.block); break; }
          if (id === 'recall_mirror') { if (pressP || pressS) this.useRecallMirror(); break; }
          if (a.primary) {
            const reach = it.range || 3;
            const aimv = aim();
            const foes = combat.meleeTargets ? combat.meleeTargets(this, aimv.origin, aimv.dir, reach) : [];
            if (foes.length) {
              if (combat.cooldownLeft(this, id) <= 0) this._swing(aimv, it);
            } else if (this.target.block && this.target.block.dist <= REACH) {
              mining = true;
              this._mine(dt, this.target.block, it);
            } else if (pressP && combat.cooldownLeft(this, id) <= 0) this._swing(aimv, it);
          }
          break;
        }
        case 'ranged': {
          if (it.charge) {
            if (a.primary && combat.cooldownLeft(this, id) <= 0) {
              this.charge = Math.min(1, this.charge + dt / 0.85);
              if (this.charge >= 1 && !this._fullCharge) { this._fullCharge = true; g.audio?.play('ui_click', { volume: 0.3, pitch: 1.8 }); }
            } else if (releaseP && this.charge > 0) {
              if (this.charge > 0.12) this._fire(aim(), it, { charge: this.charge });
              this.charge = 0; this._fullCharge = false;
            } else if (!a.primary) { this.charge = 0; this._fullCharge = false; }
          } else if (a.primary && combat.cooldownLeft(this, id) <= 0) this._fire(aim(), it);
          break;
        }
        case 'summon': {
          // the lord of the dead: raise the chosen dead where he points (the host decides if it can rise there)
          if (pressP && (this._summonT || 0) <= g.time) {
            this._summonT = g.time + 0.25;
            const far = w.raycast(rayO, fwd, 48);
            if (!far) { this._hint('Наведите на землю, где поднять мертвеца', 'bad'); break; }
            g.net?.command?.('raise', { type: it.summon, x: far.px, y: far.py, z: far.pz });
            this.viewmodel.play('cast'); this.model?.play('cast');
          }
          break;
        }
        case 'gun': case 'spell':
          if (a.primary && combat.cooldownLeft(this, id) <= 0 && (it.kind === 'gun' ? true : (pressP || true))) this._fire(aim(), it);
          break;
      }
      // secondary: place (hammer) / interact
      if (a.secondary) {
        this._placeT -= dt;
        if (building) {
          if (pressS || this._placeT <= 0) { this._place(ghost); this._placeT = pressS ? 0.3 : 0.2; }
        } else if (pressS) {
          if (id === 'blueprint_frame') g.blueprints?.cancel();
          else if (this.target.entity && this.target.entity.faction === 'village') g.bus.emit('select:entity', { entity: this.target.entity });
          else if (this.target.block && BLOCKS[this.target.block.id]?.electric && g.electric) {
            const tb = this.target.block;
            g.bus.emit('toast', { text: g.electric.interact(tb.x, tb.y, tb.z), kind: 'info' });
          }
          else if (this.target.block && BLOCKS[this.target.block.id]?.kinetic && g.kinetics) {
            const tb = this.target.block;
            g.bus.emit('toast', { text: g.kinetics.interact(tb.x, tb.y, tb.z), kind: 'info' });
          }
          else if (this.target.block) this._hint('Чтобы строить, положите блок в ячейку через инвентарь (E). Верстак, печь, железный блок и магический стол открывают крафт');
        }
      } else this._placeT = 0;
    }
    if (!mining && this.mining) { this._mineKey = ''; }
    this.mining = mining;
    this.cursor.update(dt, this.target.block, ghost);
  }

  /**
   * The player is the village's hero: stronger than any guard. Damage grows with the age (+20% each) and with
   * the gear the blacksmith forges for the garrison (+15% per armory level); ranged weapons get half the bonus.
   */
  get heroMul() {
    const v = this.game.village;
    let m = 1.8 + 0.2 * (this.game.state.age | 0) + 0.15 * (v?.armory?.level || 0);
    if (v?.hasWonder?.('colossus')) m *= 1.25;
    return m;
  }
  _swing(aim, it) {
    const res = this.game.combat.useItem(this, it.id, aim.origin, aim.dir, { damageMul: this.heroMul });
    if (!res) return;
    this.viewmodel.play('swing');
    this.model?.play(it.kind === 'tool' && it.toolType === 'axe' ? 'chop' : 'attack');
    if (res.hits) navigator.vibrate?.(10);
  }

  _fire(aim, it, opts = {}) {
    const g = this.game;
    const muzzle = this.muzzle(aim);
    const res = g.combat.useItem(this, it.id, aim.origin, aim.dir, { damageMul: 1 + (this.heroMul - 1) * 0.5, ...opts, muzzle });
    if (!res) return;
    const vm = this.viewmodel;
    if (it.kind === 'gun') { vm.play('recoil', it.pellets ? 1.3 : 1); this.model?.play('shoot'); navigator.vibrate?.(25); }
    else if (it.kind === 'spell') { vm.play('cast'); this.model?.play('cast'); }
    else if (it.id === 'grenade') { vm.play('throw'); this.model?.play('attack'); }
    else if (it.id === 'crossbow') { vm.play('recoil', 0.6); this.model?.play('shoot'); }
    else { vm.play('recoil', 0.35); this.model?.play('shoot'); }
  }

  _mine(dt, hit, it) {
    const g = this.game, w = g.world;
    const b = BLOCKS[hit.id];
    if (!b || !isFinite(b.hardness)) return;
    const key = hit.x + ',' + hit.y + ',' + hit.z;
    // an axe fells a whole natural tree with one blow
    if (it.toolType === 'axe' && LOG_BLOCKS.has(hit.id)) {
      if (this.game.time < (this._fellUntil || 0)) return;          // one tree per swing
      if (this._fellTree(hit)) { this._fellUntil = this.game.time + 0.45; return; }
    }
    if (key !== this._mineKey) { this._mineKey = key; this._mineSoundT = 0; this._mineFxT = 0; }
    let mul = 1;
    if (it.kind === 'tool' && it.toolType === b.tool) mul = it.speed || 1;
    else if (it.kind === 'build' || it.kind === 'block') mul = 1.6;
    else if (b.tool === 'pick') mul = 0.35;
    if (it.kind === 'melee' && b.tool === 'axe' && hit.id !== B.LOG) mul = Math.max(mul, 1.2);
    const res = w.hitBlock(hit.x, hit.y, hit.z, 2 * mul * dt, 'player');
    this._mineSoundT -= dt; this._mineFxT -= dt;
    if (res.broken) {
      g.audio?.play('break_block', { pos: { x: hit.x + 0.5, y: hit.y + 0.5, z: hit.z + 0.5 }, volume: 0.8, pitch: 0.9 + Math.random() * 0.2 });
      this._mineKey = '';
      g.cameraRig?.shake?.(0.03);
      navigator.vibrate?.(12);
      return;
    }
    if (this._mineSoundT <= 0) {
      this._mineSoundT = 0.27;
      const snd = b.tool === 'pick' ? 'dig_stone' : b.tool === 'axe' ? 'dig_wood' : 'dig_dirt';
      g.audio?.play(snd, { pos: hit.point, volume: 0.55, pitch: 0.9 + Math.random() * 0.2 });
      this.model?.play('mine');
    }
    if (this._mineFxT <= 0) { this._mineFxT = 0.12; g.particles.blockHit(hit.x, hit.y, hit.z, hit.id, hit.point); }
  }

  /** Removes the connected natural tree (logs + its leaves). Returns false for logs in buildings / placed by hand. */
  _fellTree(hit) {
    const g = this.game, w = g.world, v = g.village;
    const natural = (x, y, z) => !(v?.buildingAt?.(x, y, z)) && !(w.changes && w.changes.has(w.index(x, y, z)));
    if (!natural(hit.x, hit.y, hit.z)) return false;
    const seen = new Set(), logs = [], leaves = [];
    const k = (x, y, z) => x + ',' + y + ',' + z;
    const q = [[hit.x, hit.y, hit.z]]; seen.add(k(hit.x, hit.y, hit.z));
    while (q.length && logs.length < 80) {
      const [x, y, z] = q.pop();
      logs.push([x, y, z]);
      for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, nz = z + dz, key = k(nx, ny, nz);
        if (seen.has(key)) continue;
        if (LOG_BLOCKS.has(w.getBlock(nx, ny, nz)) && natural(nx, ny, nz)) { seen.add(key); q.push([nx, ny, nz]); }
      }
    }
    // leaves hanging off the tree (up to 4 steps from a log)
    const lq = logs.map(([x, y, z]) => [x, y, z, 0]);
    while (lq.length && leaves.length < 320) {
      const [x, y, z, d] = lq.shift();
      if (d >= 4) continue;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const nx = x + dx, ny = y + dy, nz = z + dz, key = k(nx, ny, nz);
        if (seen.has(key)) continue;
        seen.add(key);
        if (LEAF_BLOCKS.has(w.getBlock(nx, ny, nz)) && natural(nx, ny, nz)) { leaves.push([nx, ny, nz]); lq.push([nx, ny, nz, d + 1]); }
      }
    }
    const drop = {};
    const edits = [];
    for (const [x, y, z] of logs) {
      const b = BLOCKS[w.getBlock(x, y, z)];
      for (const r in b.drop) drop[r] = (drop[r] || 0) + b.drop[r];
      edits.push([x, y, z, B.AIR]);
    }
    for (const [x, y, z] of leaves) edits.push([x, y, z, B.AIR]);
    if (v?.bulkEdit) v.bulkEdit(edits); else for (const [x, y, z] of edits) w.setBlock(x, y, z, B.AIR);
    for (const [x, y, z] of edits) w.changes?.set(w.index(x, y, z), B.AIR);
    // the village's woodcutters replant trees felled near the village
    let base = logs[0];
    for (const l of logs) if (l[1] < base[1]) base = l;
    v?.onTreeFelled?.({ x: base[0], y: base[1], z: base[2], id: hit.id }, { byPlayer: true });
    g.state.addAll(drop);
    g.state.stats.blocksMined += logs.length;
    g.state.stats.treesFelled = (g.state.stats.treesFelled || 0) + 1;
    for (let i = 0; i < logs.length; i += Math.max(1, Math.floor(logs.length / 6))) g.particles?.blockBreak(logs[i][0], logs[i][1], logs[i][2], B.LOG);
    for (let i = 0; i < leaves.length; i += 8) g.particles?.blockBreak(leaves[i][0], leaves[i][1], leaves[i][2], B.LEAVES);
    g.audio?.play('dig_wood', { pos: { x: hit.x + 0.5, y: hit.y + 0.5, z: hit.z + 0.5 }, volume: 0.9, pitch: 0.8 });
    g.audio?.play('break_block', { pos: { x: hit.x + 0.5, y: hit.y + 1.5, z: hit.z + 0.5 }, volume: 1, pitch: 0.7 });
    g.bus.emit('block:broken', { x: hit.x, y: hit.y, z: hit.z, id: hit.id, by: 'player', tree: true });
    const woodGot = +((drop.wood || 0).toFixed(1));
    this._hint('Дерево срублено: +' + woodGot + ' дерева');
    this.model?.play('mine'); this.viewmodel?.play?.('swing');
    g.cameraRig?.shake?.(0.05);
    this._mineKey = '';
    return true;
  }

  /** Cell where the build block would go for a given block hit (+ whether it's allowed). */
  _placeCell(hit) {
    const w = this.game.world;
    const hb = BLOCKS[hit.id];
    let x = hit.px, y = hit.py, z = hit.pz;
    if (hb && hb.replaceable && !WATER_IDS[hit.id]) { x = hit.x; y = hit.y; z = hit.z; }
    if (!w.inBounds(x, y, z)) return null;
    const cur = BLOCKS[w.getBlock(x, y, z)];
    const id = this.buildBlock, b = BLOCKS[id];
    let ok = !!cur?.replaceable && !!b;
    if (ok && b.solid) ok = !this._entityInCell(x, y, z);
    if (ok && !this.game.state.canAfford(b.cost)) ok = false;
    return { x, y, z, id, ok };
  }
  _entityInCell(x, y, z) {
    for (const e of this.game.entities.query({ x: x + 0.5, y: y + 0.5, z: z + 0.5 }, 3)) {
      if (e.kind === 'projectile') continue;
      const r = e.radius;
      if (e.position.x + r > x && e.position.x - r < x + 1 && e.position.z + r > z && e.position.z - r < z + 1 && e.position.y + e.height > y && e.position.y < y + 1) return true;
    }
    return false;
  }
  _place(cell) {
    const g = this.game, w = g.world;
    if (!cell) return;
    const b = BLOCKS[cell.id];
    const cur = BLOCKS[w.getBlock(cell.x, cell.y, cell.z)];
    if (!cur?.replaceable) return;
    if (b.solid && this._entityInCell(cell.x, cell.y, cell.z)) { this._hint('Мешает существо', 'bad'); return; }
    if (!g.state.spend(b.cost)) { this._hint(`Недостаточно ресурсов:${costText(b.cost, true)}`, 'bad'); g.audio?.play('mana_empty', { volume: 0.4, pitch: 0.8 }); return; }
    w.setBlock(cell.x, cell.y, cell.z, cell.id);
    g.state.stats.blocksPlaced = (g.state.stats.blocksPlaced || 0) + 1;
    g.bus.emit('block:placed', { x: cell.x, y: cell.y, z: cell.z, id: cell.id, by: 'player' });
    g.audio?.play('place_block', { pos: { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 }, volume: 0.8, pitch: 0.9 + Math.random() * 0.2 });
    g.particles.emit({ pos: { x: cell.x + 0.5, y: cell.y + 0.1, z: cell.z + 0.5 }, box: 0.5, count: 6, colors: g.particles.tileColors(b.tiles.side), speed: 1, gravity: 8, life: 0.4, size: 0.08 });
    this.viewmodel.play('place');
    this.model?.play('hammer');
  }

  // ------------------------------------------------------------------ visuals
  _visuals(dt, explore) {
    const g = this.game, vm = this.viewmodel, rig = g.cameraRig;
    const fp = this.firstPerson && g.mode === 'explore';
    // light at eye level for viewmodel shading
    this._lightT -= dt;
    if (this._lightT <= 0) {
      this._lightT = 0.2;
      const l = g.world.getLight(Math.floor(this.position.x), Math.floor(this.position.y + 1.6), Math.floor(this.position.z));
      const sky = (l >> 4) / 15, blk = (l & 15) / 15;
      this._lightCache = { s: 0.12 + 0.88 * sky * sky, b: Math.pow(blk, 1.6) };
    }
    if (vm) {
      const showVm = fp && explore && !this.dead && !rig?.trans;
      vm.setVisible(showVm);
      vm.setItem(this.itemId);
      if (showVm) vm.update(dt, {
        bobAmount: this.onGround ? this.bobAmount : this.bobAmount * 0.3, bobPhase: this.bobPhase, landDip: this.landDip,
        lookX: g.input.lookDelta.x, lookY: g.input.lookDelta.y, mining: this.mining, charge: this.charge,
        sprinting: this.sprinting && this.bobAmount > 0.3, light: this._lightCache,
      });
    }
    if (this.model) {
      this.model.group.visible = !fp || !!rig?.trans;
      this.model.setHeld(this.itemId);
      this.model.lookPitch = g.mode === 'explore' ? -(rig?.pitch || 0) * 0.8 : 0;
      this.model.setLoop(this.mining ? 'mine' : this.charge > 0 ? 'aim' : null);
      if (this.crouching) this.model.body.rotation.x = 0.35;
      this.model.update(dt, Math.hypot(this.velocity.x, this.velocity.z));
      if (this.crouching) { this.model.body.rotation.x = 0.4; this.model.root.position.y = -0.12; }
    }
    if (!explore || this.dead) this.cursor?.hide();
    this.syncObject(dt);
  }
}

function costText(cost, always = false) {
  const parts = [];
  for (const k in cost || {}) if (cost[k]) parts.push(`${cost[k]} ${(RESOURCE_LABELS[k] || k).toLowerCase()}`);
  if (!parts.length) return always ? ' —' : ' (бесплатно)';
  return (always ? ' ' : ' — ') + parts.join(', ');
}
