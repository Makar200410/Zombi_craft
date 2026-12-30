// Network games on the local network. One player hosts: their game runs the world, the village and the undead as
// usual and shares them; friends join it and play in the same world as heroes (exploring, mining, building, fighting).
//
// Transport: the LAN server (electron/lan.cjs — started by the Windows app, or `node tools/lan-server.cjs`) relays
// WebSocket messages between the host and the players and also serves the game to phones' browsers.
//   host → player: welcome (world seed + edits + state), blocks (edits), snap (time, resources, nearby undead /
//                  villagers / other players, 10 times a second), vil (the village: buildings, people, research —
//                  once a second), hurt, item, toast
//   player → host: lobby (which towns are free, before joining), hello, pos (own hero), set (block edit), hit (damage
//                  dealt to an undead), craft, loot (what a player's chest or hunt gave their side), cmd (siege orders),
//                  vcmd (a village order: place / upgrade / demolish a building, jobs, research, a new age, a wave)
// A hero runs the village together with the host: their computer keeps a mirror of it (Village.applyMirror), the
// command mode works on that mirror and every order is carried out by the host. A ruler of another town runs a real
// village of their own on their computer (see ownVillage.js): its block edits (vedits), saves (pvsave) and people
// (pvv) come to the host, who shows those people to everyone else.
// A joining player picks a side (see siege.js): a hero of the village, the commander of a rival town, or the lord
// of the dead.
import * as THREE from 'three';
import { WORLD_FORMAT, WORLD_FORMATS } from '../world/World.js';
import { Entity } from '../entities/Entity.js';
import { HumanoidModel } from '../entities/HumanoidModel.js';
import { Zombie } from '../enemies/Zombie.js';
import { villagerSkin, playerSkin } from '../art/skins.js';
import { JOBS } from '../village/names.js';
import { B, BLOCKS } from '../core/blocks.js';
import { encodeChanges, decodeChanges } from '../systems/save.js';
import { RECIPES } from '../systems/crafting.js';
import { ITEMS, HORDE_HOTBAR, DEFAULT_HOTBAR } from '../core/items.js';
import { applyInvitedAlliance, Siege, ROLES } from './siege.js';
import { decodeBlueprint } from '../systems/blueprints.js';
import { advanceAge } from '../systems/ages.js';
import { OwnVillage } from './ownVillage.js';

import { browserRelay } from './browserPeer.js';
import { hostBridge, joinEndpoint, LAN_PORT, openSocket } from './transport.js';
import { diplomacyActionLabel, normalizePartyRoster, syncClanCouncilDay } from './snapState.js';
import { TICK, advanceTarget, applyHero, heroPose, heroRow, localPose, newer, setTarget } from './heroPose.js';

export { LAN_PORT };
const unavailable = {
  version: 'Нужна новая версия игры для этого мира',
  nohost: 'На этом устройстве мир ещё не открыт для сети',
  full: 'Сетевой мир заполнен',
};
const hashId = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const VIEW = 110;            // undead & villagers sent within this distance of a player
const PLAYER_COLORS = ['#e8c040', '#40c0ff', '#ff6a5a', '#7aff60', '#d080ff', '#ffa040'];

// ------------------------------------------------------------------ a figure moved by the network
/** A person shown from network data (another player, or a villager on a joined game). */
export class NetFigure extends Entity {
  constructor(game, { kind = 'netfigure', faction = 'neutral', skin, height = 1.8, hat, hatColor, name = null, color = '#ffffff' } = {}) {
    super(game, { kind, faction, radius: 0.3, height, maxHp: 100 });
    this.model = new HumanoidModel({ skin, height, hat, hatColor });
    this.object3d.add(this.model.group);
    this.netPos = new THREE.Vector3(); this.netYaw = 0; this._first = true;
    this.speedNow = 0;
    if (name) this._label(name, color);
  }
  _label(text, color) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 48;
    const g = c.getContext('2d');
    g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,0.55)'; const w = Math.min(250, g.measureText(text).width + 24); g.fillRect(128 - w / 2, 6, w, 36);
    g.fillStyle = color; g.fillText(text, 128, 25);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    s.scale.set(2.2, 0.42, 1); s.position.y = this.height + 0.45; s.renderOrder = 8;
    this.object3d.add(s);
  }
  // A guest's copy of a hero cannot be killed by a local explosion. Only
  // the network pose can hide it. The host forwards damage via RemotePlayer.
  damage(amount, source, opts) {
    if (this.kind === 'netplayer') return false;
    return super.damage(amount, source, opts);
  }
  setNet(x, y, z, yaw) { setTarget(this, x, y, z, yaw); }
  update(dt) {
    const ox = this.position.x, oz = this.position.z;
    advanceTarget(this, dt);
    const sp = Math.hypot(this.position.x - ox, this.position.z - oz) / Math.max(dt, 1e-3);
    this.speedNow += (sp - this.speedNow) * Math.min(1, dt * 8);
    this.tickStatus?.(0);
    this.model.update(dt, this.speedNow);
    if (this.crouching) { this.model.body.rotation.x = 0.4; this.model.root.position.y = -0.12; }
    this.syncObject(dt);
  }
}

/** On the host: a joined player's hero. The undead hunt it; their blows are sent to that player. */
class RemotePlayer extends NetFigure {
  constructor(game, net, id, name, color) {
    super(game, { kind: 'netplayer', faction: 'village', skin: playerSkin(), name, color });
    this.net = net; this.cid = id; this.playerName = name;
  }
  damage(amount, source, opts = {}) {
    if (this.dead || this.hidden || amount <= 0) return false;
    this.net._sendTo(this.cid, { t: 'hurt', amount: Math.round(amount * 10) / 10, kind: opts.kind || 'phys' });
    this.model.flash(0xff3030);
    this.game.bus.emit('damage:number', { pos: this.eye.clone(), amount: Math.round(amount), kind: opts.kind || 'phys', target: this });
    return false;
  }
}

// ------------------------------------------------------------------ the network game
export class Net {
  constructor(game) {
    this.game = game;
    this.role = null;           // null | 'host' | 'client'
    this.ws = null;
    this._t = 0; this._seq = 0;
    this.siege = new Siege(this);
    this.siegeRole = 'hero';    // a joined player's side
    this.siegeState = null;
    this.own = new OwnVillage(this);
    this._pvFig = new Map();    // host: figures of the joined rulers' villagers ('cid:id' -> NetFigure)
  }
  /** A joined ruler running their own village here. */
  get ownVillage() { return this.isClient && this.own.active; }
  get isHost() { return this.role === 'host'; }
  get isClient() { return this.role === 'client'; }
  get active() { return !!this.role; }

  /** Current party membership for the host or the latest host snapshot for a guest. */
  partyRoster() {
    return this.isHost ? this._partyRoster() : (this.party || []);
  }

  _partyRoster() {
    const rows = [{ id: 0, name: 'Хозяин', role: 'hero', town: null, connected: true }];
    for (const p of this.players?.values() || []) rows.push({ id: p.cid, name: p.playerName, role: p.role, town: p.town ?? null, connected: true });
    return normalizePartyRoster(rows);
  }

  init() {
    const g = this.game;
    g.bus.on('block:changed', ({ x, y, z, id }) => { if (this.isHost) this._edits.push(x, y, z, id); });
    g.bus.on('toast', (t) => {
      if (!this.isHost) return;
      if (t.share) this._sendAll({ t: 'toast', text: t.text, kind: t.kind });
      else if (this._toastTo != null) this._sendTo(this._toastTo, { t: 'toast', text: t.text, kind: t.kind });     // the answer to a joined player's order
    });
    // the village changed: the heroes' mirrors are brought up to date soon
    for (const ev of ['building:placed', 'building:completed', 'building:destroyed', 'building:removed', 'building:upgrading', 'villager:spawned', 'villager:job', 'research:done', 'research:started', 'age:changed']) {
      g.bus.on(ev, () => { if (this.isHost) this._vilDirty = true; });
    }
    g.bus.on('rivals:changed', () => {
      if (!this.isHost || this._rivT) return;
      this._rivT = setTimeout(() => { this._rivT = null; if (this.isHost) this._sendAll({ t: 'rivals', s: g.rivals?.serialize?.({ net: true }) }); }, 1500);
    });
  }

  // ================================================================ hosting
  /** Opens the current world to the network. Returns {ok, addresses|reason}. */
  async host() {
    if (this.isHost) return { ok: true, addresses: this.addresses };
    if (this._hosting || this.isClient) return { ok: false, reason: 'Сетевое подключение уже открывается или активно' };
    this._hosting = true;
    try { return await this._startHost(); }
    finally { this._hosting = false; }
  }
  async _startHost() {
    const g = this.game;
    const world = g.world;
    let port = LAN_PORT, ips = [];
    const bridge = hostBridge();
    if (bridge?.startLan) {
      try {
        const server = await bridge.startLan(LAN_PORT);
        port = server.port;
        ips = server.ips || [];
      } catch (error) {
        return { ok: false, reason: 'Не удалось открыть мир: ' + error.message };
      }
    }
    // Pages has no relay. Keep the bundled browser LAN server when it serves the game.
    const lanPage = !bridge?.startLan && location.protocol === 'http:' && location.port === String(LAN_PORT);
    const direct = !bridge?.startLan && !lanPage;
    if (direct && !window.RTCPeerConnection) return { ok: false, reason: 'Браузер не поддерживает WebRTC' };
    if (direct) this.ws = browserRelay();
    if (lanPage && !['localhost', '127.0.0.1'].includes(location.hostname)) ips.push(location.hostname);
    const serverHost = lanPage ? location.host : '127.0.0.1:' + port;
    const ok = direct || await this._connect(`ws://${serverHost}/zc?role=host`);
    if (!ok) {
      this._stopRelay();
      return { ok: false, reason: bridge ? 'Локальный сервер не отвечает' : 'Для открытия мира используйте Android, Windows или запустите node tools/lan-server.cjs на этом компьютере.' };
    }
    if (!g.running || g.world !== world) {
      this.ws.close();
      this.ws = null;
      this._stopRelay();
      return { ok: false, reason: 'Сначала откройте свой мир' };
    }
    this.role = 'host';
    this.players = new Map();   // id -> RemotePlayer
    this._edits = [];
    this.addresses = ips.map(ip => ip + ':' + port);
    this.ws.onmessage = (ev) => this._hostMsg(ev.data);
    this.ws.onerror = this.ws.onclose = () => { if (this.isHost) { this._stopHost(); g.bus.emit('toast', { text: 'Сетевая игра закрыта', kind: 'warn' }); } };
    const name = g.save?.worlds?.().find(saved => saved.id === g.save.worldId)?.name || 'Мир Zombi Craft';
    bridge?.advertise?.(port, name).catch(error => console.warn('LAN discovery:', error));
    g.bus.emit('net:changed', {});
    return { ok: true, addresses: this.addresses };
  }
  _stopHost() {
    for (const player of this.players?.values() || []) {
      this.siege.release(player);
      this.game.entities.remove(player);
      this._pvClear(player.cid);
    }
    this.players = null;
    this.role = null;
    try { this.ws?.close(); } catch (e) { /* ignore */ }
    this.ws = null;
    this._stopRelay();
    this.game.bus.emit('net:changed', {});
  }
  _stopRelay() {
    hostBridge()?.stopLan?.()?.catch(error => console.warn('LAN server:', error));
  }
  stop() {
    if (this.isHost) this._stopHost();
    else if (this.isClient) this._leave('Вы вышли из сетевой игры');
  }
  _sendTo(id, msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ to: id, d: JSON.stringify(msg) })); }
  _sendAll(msg) { if (this.ws?.readyState === 1 && this.players?.size) this.ws.send(JSON.stringify({ to: '*', d: JSON.stringify(msg) })); }

  _hostMsg(raw) {
    const g = this.game;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.sys === 'join') return;                   // waits for the player's hello (or a lobby question)
    if (m.sys === 'leave') {
      const p = this.players.get(m.id);
      if (p) { this.siege.release(p); this.players.delete(m.id); g.entities.remove(p); this._pvClear(m.id); g.bus.emit('toast', { text: `${p.playerName} покинул(а) игру`, kind: 'info' }); g.bus.emit('net:changed', {}); }
      return;
    }
    const id = m.from;
    let d; try { d = JSON.parse(m.d); } catch (e) { return; }
    const p = this.players.get(id);
    if (!d || typeof d !== 'object' || (!p && d.t !== 'lobby' && d.t !== 'hello')) return;
    switch (d.t) {
      case 'lobby': this._sendTo(id, { t: 'lobby', towns: this.siege.lobbyTowns(), players: [...this.players.values()].map(q => q.playerName) }); break;
      case 'hello': {
        if (p) return;
        if (g.world.format > (d.maxFormat ?? 6)) {
          this._sendTo(id, { t: 'version' });
          return;
        }
        const name = String(d.name || 'Игрок').slice(0, 20);
        const rp = new RemotePlayer(g, this, id, name, PLAYER_COLORS[id % PLAYER_COLORS.length]);
        const side = this.siege.assign(rp, ROLES[d.role] ? d.role : 'hero', d.town ?? null);
        const directInvite = this.ws?.peers?.get(id)?.inviteMode;
        applyInvitedAlliance(g.rivals, side, directInvite ? (directInvite === 'ally' ? 'ally' : 'neutral') : d.relation);
        const sp0 = this._spawnPoint(), sp = side.spawn ? { x: side.spawn[0], y: side.spawn[1], z: side.spawn[2] } : sp0;
        rp.setNet(sp.x, sp.y, sp.z, 0);
        g.entities.add(rp);
        this.players.set(id, rp);
        this._sendTo(id, {
          t: 'welcome', you: id, seed: g.world.seed, size: g.world.size, format: g.world.format, role: side.role, town: side.town ?? null,
          changes: encodeChanges(g.world.changes || new Map()), state: g.state.serialize(), spawn: [sp.x, sp.y, sp.z],
          owned: [...(g.crafting?.owned || [])], wave: g.waves?.currentWave | 0, rivals: g.rivals?.serialize?.({ net: true }),
          party: this._partyRoster(),
          pv: side.role === 'rival' ? g.rivals?.get(side.town)?.pvData || null : null,
          vil: side.role === 'hero' ? this._villageSnap() : null,
        });
        g.bus.emit('toast', { text: `${name} присоединился(ась) к игре!`, kind: 'good' });
        g.audio?.play('quest_done', { volume: 0.6 });
        g.bus.emit('net:changed', {});
        break;
      }
      case 'pos':
        if (p && applyHero(p, d, g.world) && Number.isFinite(d.hp)) p.hp = Math.max(0, d.hp);
        break;
      case 'set': this._remoteSet(id, d.x, d.y, d.z, d.id); break;
      case 'hit': {
        if (typeof d.id === 'string' && d.id[0] === 'q') { this._forwardHit(d.id, d.dmg, d.kind); break; }
        const z = g.entities.list.find(e => e.id === d.id && e.kind === 'zombie');
        if (z && !z.dead && p) {
          const dir = new THREE.Vector3(z.position.x - p.position.x, 0, z.position.z - p.position.z).normalize();
          z.damage(Math.min(500, +d.dmg || 0), p, { kind: d.kind || 'phys', knockback: dir.multiplyScalar(3) });
        }
        break;
      }
      case 'craft': this._remoteCraft(id, d.id); break;
      case 'loot': if (p) this._remoteLoot(p, d.res); break;
      case 'vedits': if (p?.role === 'rival') this._ruledEdits(d.b); break;
      case 'pvsave': if (p?.role === 'rival') this._ruledSave(p, d.data); break;
      case 'pvv': if (p?.role === 'rival') { p.pvv = Array.isArray(d.v) ? d.v.slice(0, 60) : []; p.pvz = Array.isArray(d.z) ? d.z.slice(0, 80) : []; p.pvvT = g.time; } break;
      case 'cmd': if (p) this.siege.command(p, d); break;
      case 'vcmd': if (p && p.role === 'hero') this._villageCmd(id, p, d); break;
      case 'bp': if (p) { this._takeBlueprint(d.code, p.playerName); this._sendAll({ t: 'bp', code: d.code, from: p.playerName }); } break;
    }
  }
  _spawnPoint() {
    const g = this.game, th = g.village?.townHall;
    const p = g.player?.findSpawn?.() || new THREE.Vector3(g.world.size / 2, g.world.surfaceY(g.world.size / 2, g.world.size / 2) + 1, g.world.size / 2);
    void th;
    return p;
  }
  /** A joined player's block edit: breaking gives the village its drop, placing costs village resources. */
  _remoteSet(id, x, y, z, bid) {
    const g = this.game, w = g.world;
    if (![x, y, z, bid].every(Number.isInteger) || !w.inBounds(x, y, z)) return;
    // A travelling hero can mine before the host's terrain worker catches up.
    // Read the actual block (and any previous edits) before checking cost and drops.
    if (!w.isGenerated(x, z)) {
      const at = this.players.get(id)?.netPos;
      if (!at || Math.hypot(at.x - x, at.z - z) > 72) return;
      w.ensureChunk(x >> 4, z >> 4);
    }
    const prev = w.getBlock(x, y, z);
    if (prev === bid) return;
    const rp = this.players.get(id);
    // the lord of the dead can't touch the world; a town's commander builds with his town's wealth
    if (rp?.role === 'horde') { this._sendTo(id, { t: 'blocks', b: [x, y, z, prev] }); return; }
    const town = rp?.role === 'rival' ? g.rivals?.get(rp.town) : null;
    if (town && rp.role === 'rival') {
      // a ruler's own village pays for its blocks on their computer
      if (bid === B.AIR) { if (!isFinite(BLOCKS[prev]?.hardness)) { this._sendTo(id, { t: 'blocks', b: [x, y, z, prev] }); return; } w.breakBlock(x, y, z, 'remote'); return; }
      if (!BLOCKS[bid]) { this._sendTo(id, { t: 'blocks', b: [x, y, z, prev] }); return; }
      w.setBlock(x, y, z, bid);
      return;
    }
    if (town) {
      const sum = (o) => Object.values(o || {}).reduce((a, n) => a + n, 0);
      if (bid === B.AIR) {
        if (!isFinite(BLOCKS[prev]?.hardness)) { this._sendTo(id, { t: 'blocks', b: [x, y, z, prev] }); return; }
        w.breakBlock(x, y, z, null); town.wealth += sum(BLOCKS[prev]?.drop);
        return;
      }
      const cost = sum(BLOCKS[bid]?.cost);
      if (!BLOCKS[bid] || town.wealth < cost) { this._sendTo(id, { t: 'blocks', b: [x, y, z, prev] }); this._sendTo(id, { t: 'toast', text: `Казне «${town.name}» не хватает богатства`, kind: 'bad' }); return; }
      town.wealth -= cost; w.setBlock(x, y, z, bid);
      return;
    }
    if (bid === B.AIR) {
      if (!isFinite(BLOCKS[prev]?.hardness)) { this._sendTo(id, { t: 'blocks', b: [x, y, z, prev] }); return; }
      // a chest is opened on the joined player's own computer: its weapon is theirs and its goods come as 'loot'
      w.breakBlock(x, y, z, prev === B.CHEST ? 'remote' : 'player');
      return;
    }
    const b = BLOCKS[bid];
    if (!b || !g.state.spend(b.cost || {})) { this._sendTo(id, { t: 'blocks', b: [x, y, z, prev] }); return; }
    w.setBlock(x, y, z, bid);
  }
  /** A ruler's village rebuilt many blocks at once (stamped buildings, a new age's restyle). */
  _ruledEdits(b) {
    const w = this.game.world;
    if (!Array.isArray(b)) return;
    for (let i = 0; i + 3 < b.length && i < 240000; i += 4) {
      const x = b[i] | 0, y = b[i + 1] | 0, z = b[i + 2] | 0, id = b[i + 3] | 0;
      if (!BLOCKS[id] || !w.inBounds(x, y, z)) continue;
      // A distant ruler's village may not exist on the host yet. Unloaded
      // edits do not emit block:changed, so include them in the next broadcast.
      if (!w.isGenerated(x, z)) this._edits.push(x, y, z, id);
      w.applyRemoteBlock(x, y, z, id);
    }
  }
  /** What a ruler's computer keeps of their village: saved with the host's world, in the town's record. */
  _ruledSave(p, data) {
    const r = this.game.rivals?.get(p.town);
    if (!r || r.commander !== p.cid || !data) return;
    r.pvData = data;
    const age = data.state?.age | 0;
    if (age + 1 > r.tier) { r.tier = Math.min(10, age + 1); this.game.rivals._recount(r); }
    r.techs = Array.isArray(data.state?.researchDone) ? data.state.researchDone.slice(0, 64) : r.techs;
    if (data.pop) r.pop = Math.max(4, data.pop * 2);
  }
  /** Host: the joined rulers' villagers, shown as figures near the host's hero. */
  _pvFigures() {
    const g = this.game, me = g.player?.position, seen = new Set();
    for (const p of this.players.values()) {
      if (!p.pvv || g.time - (p.pvvT || 0) > 3) continue;
      for (const e of p.pvv) {
        if (!me || Math.abs(e[4] - me.x) > VIEW || Math.abs(e[6] - me.z) > VIEW) continue;
        const key = p.cid + ':' + e[0];
        seen.add(key);
        let f = this._pvFig.get(key);
        if (!f) {
          const J = JOBS[e[1]] || JOBS.idle;
          let skin = null; try { skin = villagerSkin(e[1], e[2]); } catch (er) { skin = null; }
          if (!skin) { skin = document.createElement('canvas'); skin.width = skin.height = 64; }
          f = new NetFigure(g, { kind: 'netvillager', faction: 'neutral', skin, height: e[3] ? 1.74 : 1.8, hat: J.hat, hatColor: J.hatColor });
          try { f.model.setHeld(J.tool && J.tool !== 'build_hammer' ? J.tool : null); } catch (er) { /* ignore */ }
          g.entities.add(f);
          this._pvFig.set(key, f);
        }
        f.setNet(e[4], e[5], e[6], e[7]);
      }
    }
    for (const [k, f] of this._pvFig) if (k[0] !== 'q' && !seen.has(k)) { this._pvFig.delete(k); g.entities.remove(f); }
    this._pvUndead();
  }
  /** Host: the undead attacking the rulers' villages (they live on the rulers' computers), as figures here. */
  _pvUndead() {
    const g = this.game, seen = new Set();
    for (const p of this.players.values()) {
      if (!p.pvz || g.time - (p.pvvT || 0) > 3) continue;
      for (const e of p.pvz) {
        const key = 'q' + p.cid + '_' + e[0];
        seen.add(key);
        let z = this._pvFig.get(key);
        if (!z) {
          z = new Zombie(g, e[1], { emerge: false, seed: hashId(key), cave: true, sunproof: true });
          z.netRemote = true; z.netId = key; z.flying = true;
          z.position.set(e[2], e[3], e[4]);
          g.entities.add(z);
          this._pvFig.set(key, z);
        }
        z.netPos = z.netPos || new THREE.Vector3();
        z.netPos.set(e[2], e[3], e[4]); z.netYaw = e[5];
        z.hp = e[6]; z.maxHp = e[7];
        if (e[8] & 2 && !z.model.action) z.model.play('attack');
      }
    }
    for (const [k, z] of this._pvFig) if (k[0] === 'q' && !seen.has(k)) { this._pvFig.delete(k); if (z.hp <= 0) z.netDie?.(); else g.entities.remove(z); }
  }
  _pvClear(cid) { for (const [k, f] of this._pvFig) if (k.startsWith(cid + ':') || k.startsWith('q' + cid + '_')) { this._pvFig.delete(k); this.game.entities.remove(f); } }
  /** Goods a joined player found (a chest, a hunt): into their side's stores — the host's village or their town. */
  _remoteLoot(p, res) {
    const g = this.game, got = {};
    for (const k in res || {}) { const n = Math.max(0, Math.min(60, res[k] | 0)); if (n) got[k] = n; }
    if (!Object.keys(got).length) return;
    if (p.role === 'hero') g.state.addAll(got);
    else if (p.role === 'rival') { const r = g.rivals?.get(p.town); if (r) r.wealth += Object.values(got).reduce((a, n) => a + n, 0); }
  }
  _remoteCraft(id, rid) {
    const g = this.game, r = RECIPES.find(x => x.id === rid);
    if (!r) return;
    const rp = this.players.get(id);
    if (rp?.role === 'horde') return;
    if (rp?.role === 'rival') {
      // a town's ruler: its own research, paid from its treasury
      const town = g.rivals?.get(rp.town);
      if (!town || r.kind !== 'item') { this._sendTo(id, { t: 'toast', text: 'Плавильные печи есть только в деревне хозяина', kind: 'bad' }); return; }
      const need = ITEMS[r.item]?.research;
      if (need && !town.techs?.includes(need)) { this._sendTo(id, { t: 'toast', text: 'Нужно исследование вашей деревни', kind: 'bad' }); return; }
      const cost = Object.values(r.in || {}).reduce((a, n) => a + n, 0);
      if (town.wealth < cost) { this._sendTo(id, { t: 'toast', text: `В казне не хватает богатства (${cost})`, kind: 'bad' }); return; }
      town.wealth -= cost;
      this._sendTo(id, { t: 'item', item: r.item });
      return;
    }
    if (!g.state.canAfford(r.in)) { this._sendTo(id, { t: 'toast', text: 'В деревне не хватает ресурсов', kind: 'bad' }); return; }
    if (r.kind === 'item' && !g.crafting.researched(r.item)) { this._sendTo(id, { t: 'toast', text: 'Нужно исследование', kind: 'bad' }); return; }
    g.state.spend(r.in);
    if (r.kind === 'item') this._sendTo(id, { t: 'item', item: r.item });
    else { g.crafting.queue.push({ id: r.id, left: r.time, total: r.time }); this._sendTo(id, { t: 'toast', text: 'Печь деревни взялась за работу', kind: 'info' }); }
  }

  /** The village as a hero's mirror needs it. */
  _villageSnap() {
    const g = this.game, R = g.research;
    return { t: 'vil', vil: g.village?.mirrorState?.() || null, r: R?.serialize?.() || null, rate: R?.rate || 0, done: [...g.state.researchDone], items: [...(g.state.unlockedItems || [])], age: g.state.age | 0 };
  }
  _sendVillage() {
    this._vilDirty = false; this._vilT = 0;
    const heroes = [...this.players.values()].filter(p => p.role === 'hero');
    if (!heroes.length) return;
    const msg = this._villageSnap();
    for (const p of heroes) this._sendTo(p.cid, msg);
  }
  /** A hero's village order, carried out here as if the host gave it (the answers go back to that player). */
  _villageCmd(id, p, d) {
    const g = this.game, V = g.village;
    if (!V) return;
    const vil = (vid) => V.villagers.find(v => v.id === vid && !v.dead) || null;
    this._toastTo = id;
    try {
      switch (d.op) {
        case 'place': if (V.placeBuilding(String(d.type), +d.x, +d.z, (d.rot | 0) & 3)) g.bus.emit('toast', { text: `${p.playerName} заложил(а): ${V.buildings[V.buildings.length - 1]?.def?.name || 'здание'}`, kind: 'info' }); break;
        case 'demolish': { const b = V.byId.get(d.id); if (b) V.demolish(b); break; }
        case 'upgrade': { const b = V.byId.get(d.id); if (b) V.startUpgrade(b); break; }
        case 'assign': { const v = vil(d.v); if (v) V.assign(v, d.b != null ? V.byId.get(d.b) || null : null, d.job || null); break; }
        case 'setjob': { const v = vil(d.v); if (v) V.setJob(v, d.job); break; }
        case 'builders': V.setBuilderCount(d.n | 0); break;
        case 'trade': V.exchange(String(d.give), String(d.get), d.n | 0); break;
        case 'auto': V.autoAssign(d.only != null ? V.byId.get(d.only) || null : null); break;
        case 'research': if (!g.research?.start(d.id)) g.bus.emit('toast', { text: g.research?.blockReason?.(d.id) || 'Исследование недоступно', kind: 'bad' }); else g.bus.emit('toast', { text: `${p.playerName} начал(а) исследование`, kind: 'info' }); break;
        case 'rcancel': g.research?.cancel(); break;
        case 'dip': {
          // a hero speaks for the host's village too
          const R = g.rivals, r = R?.get(d.town);
          const before = R?.serialize?.({ net: true });
          const say = (t) => { if (t) g.bus.emit('toast', { text: t, kind: t.includes('отказ') ? 'bad' : 'info' }); };
          if (d.act === 'war' && r) R.declareWar(r, `${p.playerName} объявил(а) войну «${r.name}»!`, { byHost: true });
          else if (d.act === 'ally' && r) say(R.propose('P', r.i, 'ally'));
          else if (d.act === 'peace' && r) say(R.propose('P', r.i, 'peace'));
          else if (d.act === 'unally' && r) R.breakPact(r.i, 'P');
          else if (d.act === 'support' && r) R.supportAlly(r);
          else if (d.act === 'council') R?.callClanCouncil();
          else if (d.act === 'goal') R?.claimClanGoal();
          else if (d.act === 'buy' && r) R.offerPeace(r);
          else if (d.act === 'answer') R?.answer(d.id | 0, !!d.yes, 'host');
          const after = R?.serialize?.({ net: true });
          if (before && after && JSON.stringify(before) !== JSON.stringify(after)) {
            // Send the changed diplomacy immediately. The normal debounced rivals snapshot
            // remains as a recovery path, while this packet makes two-player decisions feel live.
            this._sendAll({ t: 'rivals', s: after });
            this._sendAll({ t: 'dip', by: p.playerName, text: diplomacyActionLabel(d.act) });
          }
          break;
        }
        case 'age': advanceAge(g); break;
        case 'wave': if (!g.waves?.startWaveNow()) g.bus.emit('toast', { text: 'Сейчас волну не вызвать', kind: 'bad' }); break;
      }
    } catch (e) { console.error('village order failed', d.op, e); }
    finally { this._toastTo = null; }
    this._sendVillage();
  }

  _hostTick() {
    const g = this.game;
    if (this._edits.length) {
      // block edits for everyone (big bursts are sent in pieces)
      for (let i = 0; i < this._edits.length; i += 4000) this._sendAll({ t: 'blocks', b: this._edits.slice(i, i + 4000) });
      this._edits = [];
    }
    if (!this.players.size) return;
    this._vilT = (this._vilT || 0) + 1;
    if (this._vilT >= 10 || (this._vilDirty && this._vilT >= 3)) this._sendVillage();
    this._pvFigures();
    const st = g.state;
    this._resT = (this._resT || 0) + 1;
    const base = { t: 'snap', seq: ++this._seq, tod: +st.timeOfDay.toFixed(4), day: st.day, age: st.age | 0, wave: g.waves?.currentWave | 0, weather: g.weather?.type, clanBoonDay: st.clanBoonDay | 0, clanGoalsClaimed: [...(st.clanGoalsClaimed || [])], party: this._partyRoster() };
    if (this._resT % 5 === 0) base.res = st.resources;
    // everybody: host + joined players
    const heroes = [];
    const hp = g.player;
    if (hp) heroes.push(heroRow(0, 'Хозяин', localPose(hp)));
    for (const p of this.players.values()) heroes.push(heroRow(p.cid, p.playerName, p.pose || localPose(p)));
    const zs = g.waves?.zombies || [], vs = g.village?.villagers || [];
    for (const p of this.players.values()) {
      const at = p.netPos, ents = [];
      for (const z of zs) {
        if (z.dead || z.emergeT > 0 || Math.abs(z.position.x - at.x) > VIEW || Math.abs(z.position.z - at.z) > VIEW) continue;
        ents.push([z.id, 'z', z.type, +z.position.x.toFixed(2), +z.position.y.toFixed(2), +z.position.z.toFixed(2), +z.yaw.toFixed(2), Math.round(z.hp), Math.round(z.maxHp), (z.diving ? 1 : 0) | (z.model?.action === 'attack' ? 2 : 0), z.rivalId ?? -1]);
      }
      for (const v of vs) {
        if (v.dead || v.hidden || Math.abs(v.position.x - at.x) > VIEW || Math.abs(v.position.z - at.z) > VIEW) continue;
        ents.push([v.id, 'v', v.job, v.seed | 0, v.female ? 1 : 0, +v.position.x.toFixed(2), +v.position.y.toFixed(2), +v.position.z.toFixed(2), +v.yaw.toFixed(2)]);
      }
      // the other rulers' villagers, and the dead that come for their villages
      for (const q of this.players.values()) {
        if (q === p || !q.pvv || g.time - (q.pvvT || 0) > 3) continue;
        for (const e of q.pvv) if (Math.abs(e[4] - at.x) <= VIEW && Math.abs(e[6] - at.z) <= VIEW) ents.push(['p' + q.cid + '_' + e[0], 'v', e[1], e[2], e[3], e[4], e[5], e[6], e[7]]);
        for (const e of q.pvz || []) if (Math.abs(e[2] - at.x) <= VIEW && Math.abs(e[4] - at.z) <= VIEW) ents.push(['q' + q.cid + '_' + e[0], 'z', e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], -1]);
      }
      this._sendTo(p.cid, { ...base, ents, heroes: heroes.filter(h => h[0] !== p.cid) });
    }
  }

  // ================================================================ joining
  /** Joins a friend's game at "ip[:port]". progress(p, text) shows loading. Returns {ok, reason}. */
  /** Asks the host at addr which towns can be led (before joining). Returns {ok, towns, players} or {ok:false, reason}. */
  async lobby(addr) {
    let endpoint, ws;
    const peer = typeof addr === 'object' && addr?.readyState === 1;
    try { endpoint = peer ? { host: 'другу' } : joinEndpoint(addr); } catch (error) { return { ok: false, reason: error.message }; }
    const failed = { ok: false, reason: 'Не удалось подключиться к ' + endpoint.host + '. Проверьте адрес и подключение к одной сети Wi-Fi.' };
    try { ws = peer ? addr : openSocket(endpoint.url); } catch { return failed; }
    return new Promise((resolve) => {
      const done = (result) => { clearTimeout(timer); if (!peer || !result.ok) ws.close(); resolve(result); };
      const timer = setTimeout(() => done(failed), 8000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'lobby' }));
      ws.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.t === 'lobby') done({ ok: true, towns: message.towns || [], players: message.players || [] });
        else if (unavailable[message.t]) done({ ok: false, reason: unavailable[message.t] });
      };
      ws.onerror = ws.onclose = () => done(failed);
      if (peer) ws.onopen();
    });
  }

  async join(addr, name, progress = () => {}, role = 'hero', town = null, relation = 'neutral') {
    const g = this.game;
    let endpoint;
    const peer = typeof addr === 'object' && addr?.readyState === 1;
    try { endpoint = peer ? { host: 'другу' } : joinEndpoint(addr); } catch (error) { return { ok: false, reason: error.message }; }
    if (this.active) this.stop();
    progress(0.05, 'Подключение к ' + endpoint.host + '…');
    if (peer) this.ws = addr;
    const ok = peer || await this._connect(endpoint.url);
    if (!ok) return { ok: false, reason: 'Не удалось подключиться к ' + endpoint.host + '. Проверьте адрес и подключение к одной сети Wi-Fi.' };
    const ws = this.ws;
    let disconnected = false;
    let snapshot;
    const queued = [];
    const welcome = await new Promise((resolve) => {
      let receivedWelcome = false;
      const timer = setTimeout(() => resolve(null), 15000);
      ws.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (receivedWelcome) {
          if (message.t === 'snap') snapshot = event.data;
          else if (queued.length < 2048) queued.push(event.data);
          else { disconnected = true; ws.close(); }
        } else if (message.t === 'welcome' || unavailable[message.t]) {
          receivedWelcome = message.t === 'welcome';
          clearTimeout(timer);
          resolve(message);
        }
      };
      ws.onclose = () => { disconnected = true; clearTimeout(timer); resolve(null); };
      ws.onerror = ws.onclose;
      this.myName = name || 'Игрок';
      ws.send(JSON.stringify({ t: 'hello', maxFormat: WORLD_FORMAT, name: this.myName, role, town, relation }));
    });
    const abort = (reason) => {
      ws.close();
      if (this.ws === ws) this.ws = null;
      return { ok: false, reason };
    };
    if (!welcome || welcome.t !== 'welcome') return abort(unavailable[welcome?.t] || 'Хозяин не ответил');
    if (!Object.hasOwn(WORLD_FORMATS, welcome.format)) return abort(unavailable.version);
    // the host's world: same seed, plus every edit made in it
    g.running = false;
    try {
      await g.setup({ seed: welcome.seed, size: welcome.size, format: welcome.format }, (p, t) => progress(0.1 + p * 0.8, t || 'Загрузка мира друга…'));
    } catch (error) {
      console.error('LAN world setup:', error);
      return abort('Не удалось загрузить мир. Проверьте, что у игроков одна версия игры.');
    }
    if (disconnected || ws.readyState !== 1) return abort('Связь с хозяином потеряна при загрузке мира');
    try {
      this._loadJoinedWorld(welcome, ws, queued, snapshot);
    } catch (error) {
      console.error('LAN world state:', error);
      const reason = 'Не удалось загрузить мир. Проверьте, что у игроков одна версия игры.';
      if (this.isClient) this._leave(reason);
      return abort(reason);
    }
    progress(1, '');
    return { ok: true };
  }

  _loadJoinedWorld(welcome, ws, queued, snapshot) {
    const g = this.game;
    const w = g.world;
    const changes = decodeChanges(welcome.changes);
    w.applyChanges(changes);
    w.computeAllLight();
    g.chunkRenderer?.buildAll?.();
    w.changes = changes;
    g.state.deserialize(welcome.state || {});
    // weapons: everyone starts with the starting ones (nothing carried over from their own games); the host's
    // village shares what it has with its heroes, a ruler of another town gets back what they had found and made
    const isRuler = (welcome.role || 'hero') === 'rival';
    if (g.crafting) {
      g.crafting.onNewGame();
      const keep = isRuler ? welcome.pv?.owned : welcome.owned;
      for (const id of keep || []) g.crafting.owned.add(id);
    }
    if (g.player) {
      const pl = welcome.pv?.player;
      if (isRuler && pl) { const pos = g.player.position.clone(); g.player.deserialize(pl); g.player.position.copy(pos); }
      else { g.player.hotbar = [...DEFAULT_HOTBAR]; g.player.armor = {}; g.player._armorLook?.(); g.player.selected = 0; }
    }
    if (g.waves) g.waves.currentWave = welcome.wave | 0;
    if (welcome.rivals) g.rivals?.deserialize(welcome.rivals);        // the towns are drawn into the chunks as they appear
    g.village?.reset?.();
    if (g.village) g.village.mirror = (welcome.role || 'hero') === 'hero';
    if (g.village) g.village.netSpawn = new THREE.Vector3(...welcome.spawn);
    this.role = 'client';
    this.me = welcome.you;
    this.party = normalizePartyRoster(welcome.party);
    this._lastSnap = undefined;
    this.siegeRole = welcome.role || 'hero'; this.siegeTown = welcome.town; this.siegeState = null;
    this.proxies = new Map();
    this.heroes = new Map();
    // the friend's computer runs the village, the undead, research and saving
    this._systems = g.systems;
    const ruler = (welcome.role || 'hero') === 'rival';
    g.systems = ruler ? g.systems.filter(s => s !== g.save)          // a ruler's village lives here (saved on the host)
      : g.systems.filter(s => s !== g.village && s !== g.waves && s !== g.research && s !== g.quests && s !== g.save);
    // a hero's copy of the village: placement, ghosts and labels (its life runs on the host)
    if (g.village?.mirror) g.systems.push({ update: (dt) => g.village.mirrorUpdate(dt) });
    ws.onmessage = (ev) => this._clientMsg(ev.data);
    ws.onerror = ws.onclose = () => { if (this.ws === ws && this.isClient) this._leave('Связь с хозяином потеряна'); };
    g.begin({ loaded: true });
    if (welcome.vil) this._applyVillage(welcome.vil);
    if (ruler && this.own.start(welcome.town, welcome.pv)) { g.village.netSpawn = null; g.systems.push({ update: (dt) => this.own.update(dt) }); }
    const p = g.player;
    if (p) { p.revive?.(); p.position.set(...welcome.spawn); p.velocity.set(0, 0, 0); }
    for (const data of queued) this._clientMsg(data);
    if (snapshot) this._clientMsg(snapshot);
    const hello = {
      hero: 'Вы в мире друга! Деревня у вас общая: стройте, улучшайте, назначайте жителей и ведите исследования в «Командовании» (Tab), исследуйте мир и сражайтесь.',
      rival: 'Вы правите своей деревней! «Командование» (G): стройте, улучшайте ратушу, изучайте технологии, ведите деревню в новые эпохи, нанимайте войско, объявляйте войны и заключайте союзы. Ночью мёртвые придут и к вам.',
      horde: 'Вы — Повелитель нежити! Ваша панель внизу — это мертвецы: выберите цифрой 1–9 и кликните ЛКМ по земле, чтобы поднять его там. Тёмная сила копится сама (ночью втрое быстрее). G — командование: призыв ночи и группы по 5.',
    };
    g.bus.emit('toast', { text: hello[this.siegeRole] || hello.hero, kind: 'good' });
    // the lord of the dead holds the dead he can call instead of weapons (his own hotbar comes back when he leaves)
    if (this.siegeRole === 'horde' && p) { this._ownHotbar = [...p.hotbar]; p.hotbar = [...HORDE_HOTBAR]; p.selected = 0; p._emitHotbar?.(); g.bus.emit('hotbar:changed', {}); }
    g.bus.emit('siege:role', { role: this.siegeRole });
    g.bus.emit('net:changed', {});
  }
  _leave(why) {
    const g = this.game;
    this.own.stop();
    if (this._ownHotbar && g.player) { g.player.hotbar = this._ownHotbar; this._ownHotbar = null; g.bus.emit('hotbar:changed', {}); }
    this.siegeRole = 'hero'; this.siegeState = null; g.bus.emit('siege:role', { role: 'hero' });
    for (const e of this.proxies?.values() || []) g.entities.remove(e);
    for (const e of this.heroes?.values() || []) g.entities.remove(e);
    this.proxies = null; this.heroes = null;
    if (this._systems) { g.systems = this._systems; this._systems = null; }
    this.role = null;
    try { this.ws?.close(); } catch (e) { /* ignore */ }
    this.ws = null;
    if (g.village) { g.village.netSpawn = null; if (g.village.mirror) { g.village.mirror = false; g.village._netV = null; g.village.reset(); } }
    g.bus.emit('net:changed', {});
    if (g.running) { g.ui?.quitToMenu?.(true); g.bus.emit('toast', { text: why, kind: 'warn' }); }
  }
  send(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  /** Workshop: send a blueprint code to everyone in the game (through the host). */
  shareBlueprint(code) {
    if (this.isHost) this._sendAll({ t: 'bp', code, from: 'Хозяин' });
    else this.send({ t: 'bp', code });
  }
  _takeBlueprint(code, from) {
    const bp = decodeBlueprint(code); if (!bp) return;
    this.game.blueprints?.add(bp);
    this.game.bus.emit('toast', { text: `${from || 'Игрок'} поделился(ась) чертежом «${bp.name}»: Строительство → Чертежи`, kind: 'good' });
  }
  /** A siege order from a joined commander / lord of the dead (see siege.js). */
  command(c, extra = {}) { this.send({ t: 'cmd', c, ...extra }); }
  /** A joined player's block edit (applied locally right away, made real by the host). */
  sendSet(x, y, z, id) { this.send({ t: 'set', x, y, z, id }); }
  /** Damage dealt to an undead shown here (the host applies it). */
  sendHit(z, amount, kind) {
    if (!z.netId) return;
    if (this.isHost) { this._forwardHit(z.netId, amount, kind); return; }      // the host hit a ruler's undead
    this.send({ t: 'hit', id: z.netId, dmg: Math.round(amount * 10) / 10, kind });
  }
  /** Host: a blow on one of a ruler's own undead ('q<cid>_<id>') goes to that ruler's computer. */
  _forwardHit(netId, dmg, kind) {
    const m = /^q(\d+)_(\d+)$/.exec(String(netId));
    if (m) this._sendTo(+m[1], { t: 'rhit', id: +m[2], dmg: Math.min(500, +dmg || 0), kind: kind || 'phys' });
  }

  _clientMsg(raw) {
    const g = this.game;
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    switch (m.t) {
      case 'blocks': {
        const b = m.b, w = g.world;
        if (!Array.isArray(b)) break;
        for (let i = 0; i + 3 < b.length; i += 4) w.applyRemoteBlock(b[i], b[i + 1], b[i + 2], b[i + 3]);
        break;
      }
      case 'snap': this._applySnap(m); break;
      case 'rhit': {
        // another player hit one of our village's undead
        const z = g.waves?.zombies?.find(q => q.id === m.id && !q.dead);
        if (z) z.damage(m.dmg, null, { kind: m.kind });
        break;
      }
      case 'vil': this._applyVillage(m); break;
      case 'hurt': g.player?.damage?.(m.amount, null, { kind: m.kind, fromNet: true }); break;
      case 'item':
        g.crafting?.owned.add(m.item); g.crafting?._equip?.(m.item);
        g.bus.emit('toast', { text: 'Создано: ' + (ITEMS[m.item]?.name || m.item), kind: 'good' });
        g.audio?.play('quest_done', { volume: 0.7 });
        break;
      case 'toast': g.bus.emit('toast', { text: m.text, kind: m.kind }); break;
      case 'rivals': g.rivals?.deserialize(m.s); g.rivals?._restampLoaded(); break;
      case 'dip':
        if (m.by && m.text) g.bus.emit('toast', { text: `${m.by} ${m.text}`, kind: 'info' });
        break;
      case 'techs': if (this.siegeRole === 'rival') g.state.researchDone = new Set(m.techs || []); break;
      case 'siege':
        this.siegeState = m;
        if (m.role === 'rival' && m.town && !this.ownVillage) {
          // a ruler's own town: its research opens their recipes, its treasury is what they have
          g.state.researchDone = new Set(m.town.techs || []);
          for (const k in g.state.resources) g.state.resources[k] = 0;
          g.state.resources.gold = m.town.wealth;
          g.bus.emit('resources:changed', { resources: g.state.resources });
        }
        if (m.spawn && g.village) g.village.netSpawn = new THREE.Vector3(...m.spawn);      // the lord rises near the host (by day in a cave)
        g.bus.emit('siege:state', m);
        break;
      case 'bp': if (m.from !== this.myName) this._takeBlueprint(m.code, m.from); break;
    }
  }
  /** The host's village, research and age, into this hero's mirror. */
  _applyVillage(m) {
    const g = this.game, st = g.state;
    if (m.vil && g.village?.mirror) g.village.applyMirror(m.vil);
    if (m.r && g.research) { g.research.deserialize(m.r); g.research.rate = m.rate || 0; }
    if (m.items) st.unlockedItems = new Set(m.items);
    if (m.done) {
      const fresh = m.done.filter(id => !st.researchDone.has(id));
      st.researchDone = new Set(m.done);
      for (const id of fresh) { g.bus.emit('research:done', { id }); g.bus.emit('toast', { text: 'Исследование завершено: ' + (g.research?.techs?.[id]?.name || id), kind: 'good' }); }
      if (fresh.length) g.audio?.play?.('research_done');
    }
    if (typeof m.age === 'number' && m.age !== (st.age | 0)) { st.age = m.age; g.bus.emit('age:changed', { age: m.age }); }
  }
  _applySnap(m) {
    if (!newer(m.seq, this._lastSnap)) return;
    this._lastSnap = m.seq;
    const g = this.game, st = g.state;
    if (m.party) {
      const nextParty = normalizePartyRoster(m.party);
      if (JSON.stringify(nextParty) !== JSON.stringify(this.party || [])) {
        this.party = nextParty;
        g.bus.emit('net:changed', {});
      }
    }
    // a ruler's village keeps its own clock (its nights start its waves), set right only when it drifts
    if (!this.ownVillage || Math.abs(st.timeOfDay - m.tod) > 0.01) {
      if (this.ownVillage && st.timeOfDay < 0.78 && m.tod >= 0.78 && m.tod - st.timeOfDay < 0.3) { st.timeOfDay = m.tod; g.bus.emit('time:dusk', { day: st.day }); }
      st.timeOfDay = m.tod;
    }
    st.day = m.day;
    const own = this.siegeRole === 'hero';          // a ruler of another town keeps their own age and treasury
    if (own) st.age = m.age;
    if (own) syncClanCouncilDay(st, m.clanBoonDay, m.clanGoalsClaimed, (...args) => g.bus.emit(...args));
    if (m.res && own) { for (const k in st.resources) st.resources[k] = 0; Object.assign(st.resources, m.res); g.bus.emit('resources:changed', { resources: st.resources }); }
    if (g.waves && !this.ownVillage) g.waves.currentWave = m.wave;
    if (m.weather && g.weather && g.weather.type !== m.weather) g.weather.set(m.weather);
    // undead and villagers near us
    const seen = new Set();
    for (const e of m.ents || []) {
      const id = e[0];
      seen.add(id);
      let px = this.proxies.get(id);
      if (e[1] === 'z') {
        if (!px) {
          px = new Zombie(g, e[2], { emerge: false, seed: typeof id === 'number' ? id : hashId(id), cave: true, sunproof: true, rivalId: e[10] >= 0 ? e[10] : null });
          px.netRemote = true; px.netId = id; px.flying = true;
          px.position.set(e[3], e[4], e[5]); px.yaw = e[6];
          g.entities.add(px);
          this.proxies.set(id, px);
        }
        px.netPos = px.netPos || new THREE.Vector3();
        px.netPos.set(e[3], e[4], e[5]); px.netYaw = e[6];
        px.hp = e[7]; px.maxHp = e[8];
        px.diving = !!(e[9] & 1);
        if (e[9] & 2 && !px.model.action) px.model.play('attack');
      } else {
        if (g.village?.mirror && g.village.mirrorMove(id, e[5], e[6], e[7], e[8])) { seen.delete(id); continue; }
        if (!px) {
          const J = JOBS[e[2]] || JOBS.idle;
          let skin = null; try { skin = villagerSkin(e[2], e[3]); } catch (er) { skin = null; }
          if (!skin) { skin = document.createElement('canvas'); skin.width = skin.height = 64; }
          px = new NetFigure(g, { kind: 'netvillager', faction: 'village', skin, height: e[4] ? 1.74 : 1.8, hat: J.hat, hatColor: J.hatColor });
          try { px.model.setHeld(J.tool || null); } catch (er) { /* ignore */ }
          g.entities.add(px);
          this.proxies.set(id, px);
        }
        px.setNet(e[5], e[6], e[7], e[8]);
      }
    }
    for (const [id, px] of this.proxies) if (!seen.has(id)) {
      this.proxies.delete(id);
      if (px.kind === 'zombie' && px.hp <= 0) px.netDie?.(); else g.entities.remove(px);
    }
    // other heroes
    const seenH = new Set();
    for (const h of m.heroes || []) {
      if (!Array.isArray(h) || h.length < 9 || h[0] === this.me) continue;
      const id = h[0], pose = heroPose(h);
      seenH.add(id);
      const current = this.heroes.get(id);
      if (current) { applyHero(current, pose, g.world); continue; }
      const f = new NetFigure(g, { kind: 'netplayer', faction: 'village', skin: playerSkin(), name: h[1], color: id === 0 ? '#ffd860' : PLAYER_COLORS[id % PLAYER_COLORS.length] });
      if (!applyHero(f, pose, g.world)) { f.dispose(); continue; }
      g.entities.add(f);
      this.heroes.set(id, f);
    }
    for (const [id, f] of this.heroes) if (!seenH.has(id)) { this.heroes.delete(id); g.entities.remove(f); }
  }

  _connect(url) {
    return new Promise((resolve) => {
      let ws;
      try { ws = openSocket(url); } catch (e) { resolve(false); return; }
      const tm = setTimeout(() => { try { ws.close(); } catch (e) { /* ignore */ } resolve(false); }, 5000);
      ws.onopen = () => { clearTimeout(tm); this.ws = ws; resolve(true); };
      ws.onerror = ws.onclose = () => { clearTimeout(tm); ws.close(); resolve(false); };
    });
  }

  update(dt) {
    if (!this.active) return;
    if (this.isHost && this.players?.size) this.siege.update(dt);
    this._t += dt;
    if (this._t + 1e-9 < TICK) return;
    this._t = Math.max(0, this._t - TICK);
    if (this.isHost) { this._hostTick(); return; }
    const p = this.game.player;
    if (p) this.send({ t: 'pos', seq: ++this._seq, ...localPose(p), hp: Math.round(p.hp) });
  }
}
