// Minimap: cached low-res terrain (top blocks) + live markers (buildings, villagers, zombies, player).
import { mountainName } from '../world/mountains.js';
import { BIOME_NAMES } from '../world/terrain.js';
import { CAVES } from '../world/treasureCaves.js';
import { B, BLOCKS, BIOME_BLOCKS, WATER_IDS } from '../core/blocks.js';
import { h } from './dom.js';

const NAME_COLORS = {
  meadow_chalk: 0xcebc8b, moss_agate: 0x53785d, blue_granite: 0x687a91, shell_limestone: 0xe3d6aa, ember_basalt: 0x623826,
  honey_amber: 0xb77a2d, banded_sandstone: 0xcf9157, red_laterite: 0xa05235, peat: 0x503c2c, frost_quartz: 0xb4dfed,
  grass: 0x8c9a68, dirt: 0x7a5a3a, stone: 0x89918a, cobblestone: 0x7c7c7c, sand: 0xdfc897, gravel: 0x8a8280, water: 0x529e9f,
  log: 0x6a4a2a, leaves: 0x38634a, planks: 0xb08850, stone_bricks: 0x9a9a9a, coal_ore: 0x6a6a6a, iron_ore: 0x9a8a7a, gold_ore: 0xb0a060,
  crystal_ore: 0x9a70d0, glass: 0xbfe0ee, thatch: 0xc8a848, roof_tiles: 0xa44a3a, farmland: 0x5a3a20, wheat_0: 0x6a8a30, wheat_1: 0x7a9a30,
  wheat_2: 0xa0a038, wheat_3: 0xd0b040, torch: 0xffcc44, bedrock: 0x333333, tall_grass: 0x8c9a68, flower_red: 0x8c9a68, flower_yellow: 0x8c9a68,
  spruce_log: 0x4a3420, spruce_leaves: 0x244e45, lantern: 0xffd070, iron_block: 0xd0d0d0, workbench: 0xa07040, furnace: 0x707070,
  bookshelf: 0x8a6030, arcane_table: 0x7050b0, hay_bale: 0xd8b840, plaster: 0xe8e0d0, timber_frame: 0xb09070, mossy_cobble: 0x6a7a5a,
  dark_stone: 0x484852, path: 0xd9b478, snow: 0xf2f4f8, palisade: 0x7a5a32, reinforced_wall: 0x6a6a7a, banner: 0xc03030,
  mushroom: 0x8c9a68, dead_bush: 0xb09a60, birch_log: 0xd8d0c0, birch_leaves: 0x53794a,
  lava: 0xf06818, chest: 0xa07040, glow_moss: 0x2ab0a8, cactus: 0x2e7a30, ice: 0xa8d0f0, packed_ice: 0x90b4dc, mud: 0x4a3a28,
  dry_grass: 0xba9c5d, obsidian: 0x22183a, amethyst: 0x9a5cd0, red_sand: 0xc8743a, acacia_leaves: 0x707f44, sandstone: 0xd8b878,
  ash: 0x45403f, magma: 0xd0501a, jungle_grass: 0x59784a, spawner: 0x3a2a40, cracked_bricks: 0x7a7a7a, skull_block: 0x8a8a80, gold_block: 0xf0d060, iron_bars: 0x9a9aa4,
};
const INK = '#12282b', BRASS = '#f5cf84', CREAM = '#fff5d7', MINT = '#7ff4d5';
const TAU = 2 * Math.PI;
const COL = new Uint32Array(256);
const SKIP = new Uint8Array(256);   // look through (air, plants)
for (const b of BLOCKS) if (b) {
  COL[b.id] = NAME_COLORS[b.name] ?? (WATER_IDS[b.id] ? NAME_COLORS.water : 0x958a72);
  if (b.id === 0 || (b.shape === 'cross' && !/wheat/.test(b.name))) SKIP[b.id] = 1;
}

export class Minimap {
  constructor(ui) {
    this.ui = ui; this.game = ui.game;
    this.canvas = h('canvas.zc-minimap-cv');
    this.region = h('span.zc-map-region');
    this.root = h('div.zc-minimap.ui-i', { title: 'Карта (нажмите, чтобы изменить масштаб)' },
      this.canvas, h('div.zc-minimap-frame'), h('span.zc-minimap-n', 'С'), this.region);
    this.root.addEventListener('pointerdown', (e) => this.onTap(e));
    this.terrain = document.createElement('canvas');
    this.world = null;
    this.dirtyCols = new Set();
    this.zoomed = true;
    this._t = 0; this._imgDirty = false;
    const bus = this.game.bus;
    bus.on('world:ready', () => this.rebuild());
    bus.on('world:loaded', () => this.rebuild());
    bus.on('block:changed', ({ x, z }) => { if (this.world) this.dirtyCols.add(x + z * this.world.size); });
    bus.on('chunk:generated', ({ cx, cz }) => { if (this.world && this.world === this.game.world) this._chunk(cx, cz); });
  }

  rebuild() {
    const w = this.game.world; if (!w) return;
    this.world = w;
    // the terrain image covers a window around the player (worlds can be far bigger than any canvas)
    const W = this.W = Math.min(512, w.size);
    this.terrain.width = this.terrain.height = W;
    this.tctx = this.terrain.getContext('2d');
    this.img = this.tctx.createImageData(W, W);
    this.heights = new Int16Array(W * W);
    this.ids = new Uint8Array(W * W);
    this.u32 = new Uint32Array(this.img.data.buffer);
    const f = this.game.player?.position;
    this._recenter(f ? f.x : w.size / 2, f ? f.z : w.size / 2);
    this.dirtyCols.clear();
  }
  /** Moves the terrain window so that (fx, fz) is in its middle and redraws the chunks that exist there. */
  _recenter(fx, fz) {
    const w = this.world, S = w.size, W = this.W;
    this.wx0 = Math.max(0, Math.min(S - W, Math.floor((fx - W / 2) / 16) * 16));
    this.wz0 = Math.max(0, Math.min(S - W, Math.floor((fz - W / 2) / 16) * 16));
    this.heights.fill(-1);
    this.u32.fill(0xff2d2516);            // unexplored land (the big world is generated as you go)
    const N = w.chunksX || Math.ceil(S / 16);
    const cx0 = this.wx0 >> 4, cz0 = this.wz0 >> 4, n = Math.ceil(W / 16);
    for (let cz = cz0; cz < cz0 + n; cz++) for (let cx = cx0; cx < cx0 + n; cx++) if (!w.generated || w.generated[cz * N + cx]) this._chunk(cx, cz, true);
    this.tctx.putImageData(this.img, 0, 0);
    this._rect = null; this._imgDirty = false;
  }
  /** (Re)draw one 16×16 chunk of the terrain image. */
  _chunk(cx, cz, noRect) {
    const W = this.W, wx0 = this.wx0, wz0 = this.wz0;
    const x0 = Math.max(cx * 16, wx0), z0 = Math.max(cz * 16, wz0), x1 = Math.min(wx0 + W, cx * 16 + 16), z1 = Math.min(wz0 + W, cz * 16 + 16);
    if (x1 <= x0 || z1 <= z0) return;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) this._readColumn(x, z);
    // Central differences need both sides of each seam, also for out-of-order workers.
    const left = Math.max(wx0, x0 - 1), top = Math.max(wz0, z0 - 1);
    const right = Math.min(wx0 + W - 1, x1), bottom = Math.min(wz0 + W - 1, z1);
    for (let z = top; z <= bottom; z++) for (let x = left; x <= right; x++) this._shade(x, z);
    if (!noRect) { this._grow(left - wx0, top - wz0); this._grow(right - wx0, bottom - wz0); this._imgDirty = true; }
  }
  _grow(x, z) {
    const r = this._rect || (this._rect = { x0: x, z0: z, x1: x, z1: z });
    if (x < r.x0) r.x0 = x; if (z < r.z0) r.z0 = z; if (x > r.x1) r.x1 = x; if (z > r.z1) r.z1 = z;
  }
  _readColumn(x, z) {
    const w = this.world, c = w.colAt(x, z);
    if (!c) return;
    const i = x - this.wx0 + (z - this.wz0) * this.W;
    let y = w.height - 1, j = (x & 15) + 16 * (z & 15) + 256 * y;
    while (y > 0 && SKIP[c[j]]) { y--; j -= 256; }
    this.heights[i] = y;
    this.ids[i] = c[j];
  }
  _shade(x, z) {
    const w = this.world, W = this.W, lx = x - this.wx0, lz = z - this.wz0;
    if (lx < 0 || lz < 0 || lx >= W || lz >= W) return;
    const i = lx + lz * W, H = this.heights, y = H[i];
    if (y < 0) return;
    const id = this.ids[i], c = COL[id];
    let r = c >> 16, g = (c >> 8) & 255, b = c & 255;
    if (WATER_IDS[id]) {
      let depth = 0;
      while (depth < 9 && y > depth && WATER_IDS[w.rawGet(x, y - depth - 1, z)]) depth++;
      // Light turquoise shallows to deep blue fjords.
      r = 118 - depth * 10; g = 187 - depth * 12; b = 176 - depth * 9;
    } else {
      const west = lx && H[i-1] >= 0 ? H[i-1] : y, east = lx+1 < W && H[i+1] >= 0 ? H[i+1] : y;
      const north = lz && H[i-W] >= 0 ? H[i-W] : y, south = lz+1 < W && H[i+W] >= 0 ? H[i+W] : y;
      // Northwest sun, with ambient shade at the foot of a cliff or forest.
      const rise = .085 * (east - west) + .11 * (south - north);
      const hollow = Math.max(0, west + east + north + south - 4 * y);
      const altitude = Math.max(-.09, Math.min(.14, (y - w.sea - 4) * .005));
      let k = 1 + altitude + rise / (1 + 2 * Math.abs(rise)) - Math.min(.16, hollow * .025);
      if (id === B.GRASS || id === B.DRY_GRASS) {
        // Large patches in world coordinates don't swim when the map recentres.
        k += .044 * Math.sin(x * .21 + z * .31) + .048 * Math.sin(x * .39 - z * .11);
      }
      k = Math.max(.52, Math.min(1.34, k));
      r *= k; g *= k; b *= .78 * k + .22;
    }
    this.u32[i] = (255 << 24) | (Math.min(255, b) << 16) | (Math.min(255, g) << 8) | Math.min(255, r);
  }

  onTap(e) {
    e.stopPropagation();
    const g = this.game;
    if (g.mode === 'command') {
      const rect = this.canvas.getBoundingClientRect();
      const v = this._view; if (!v) return;
      const wx = v.x0 + ((e.clientX - rect.left) / rect.width) * v.span;
      const wz = v.z0 + ((e.clientY - rect.top) / rect.height) * v.span;
      const rig = g.cameraRig;
      (rig?.focusOn || rig?.panTo || rig?.moveTo)?.call(rig, wx, wz);
      return;
    }
    this.zoomed = !this.zoomed;
    g.audio?.play?.('ui_click');
  }

  update(dt) {
    if (!this.world || this.world !== this.game.world) { if (this.game.world) this.rebuild(); else return; }
    this._t += dt;
    // keep the terrain window around the player / the strategy camera
    const f = this.game.mode === 'command' ? this.game.renderer?.shadowFocus : this.game.player?.position;
    if (f && this.W < this.world.size) {
      const m = 130, lx = f.x - this.wx0, lz = f.z - this.wz0;
      const canX = (lx < m && this.wx0 > 0) || (lx > this.W - m && this.wx0 < this.world.size - this.W);
      const canZ = (lz < m && this.wz0 > 0) || (lz > this.W - m && this.wz0 < this.world.size - this.W);
      if (canX || canZ) this._recenter(f.x, f.z);
    }
    if (this.dirtyCols.size) {
      const S = this.world.size, W = this.W;
      let n = 0;
      for (const i of this.dirtyCols) {
        this.dirtyCols.delete(i);
        const x = i % S, z = (i - x) / S, lx = x - this.wx0, lz = z - this.wz0;
        if (lx < 0 || lz < 0 || lx >= W || lz >= W) continue;
        this._readColumn(x, z);
        this._shade(x, z); this._shade(x + 1, z); this._shade(x, z + 1);
        this._shade(x - 1, z); this._shade(x, z - 1);
        this._grow(Math.max(0, lx - 1), Math.max(0, lz - 1)); this._grow(Math.min(W - 1, lx + 1), Math.min(W - 1, lz + 1));
        if (++n > 400) break;
      }
      this._imgDirty = true;
    }
    if (this._t < 0.1) return;
    this._t = 0;
    if (this._imgDirty) {
      const r = this._rect;
      if (r) this.tctx.putImageData(this.img, 0, 0, r.x0, r.z0, r.x1 - r.x0 + 1, r.z1 - r.z0 + 1);
      else this.tctx.putImageData(this.img, 0, 0);
      this._rect = null; this._imgDirty = false;
    }
    this.draw();
  }

  draw() {
    const g = this.game, w = this.world, S = w.size;
    const cv = this.canvas;
    const css = cv.clientWidth || 160;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const px = Math.round(css * dpr);
    if (cv.width !== px) { cv.width = cv.height = px; }
    const x = cv.getContext('2d');
    x.imageSmoothingEnabled = true;
    x.lineJoin = 'round';
    const u = dpr * Math.max(.76, Math.min(1.08, css / 160));
    // view window
    const cmd = g.mode === 'command';
    const focus = cmd ? g.renderer.shadowFocus : g.player?.position;
    let span = Math.min(S, 200);        // big worlds: show the region around the village / player
    if (!cmd && this.zoomed) span = Math.min(S, 96);
    let x0 = 0, z0 = 0;
    if (span < S && focus) {
      x0 = Math.max(0, Math.min(S - span, focus.x - span / 2));
      z0 = Math.max(0, Math.min(S - span, focus.z - span / 2));
    }
    this._view = { x0, z0, span };
    const k = px / span;
    const mx = (wx) => (wx - x0) * k, mz = (wz) => (wz - z0) * k;
    x.fillStyle = INK; x.fillRect(0, 0, px, px);
    x.drawImage(this.terrain, x0 - this.wx0, z0 - this.wz0, span, span, 0, 0, px, px);
    const nf = g.state.nightFactor || 0;
    x.fillStyle = `rgba(5,25,37,${.08 + nf * .29})`;
    x.fillRect(0, 0, px, px);
    // Faint survey lines fixed to the terrain, at two-chunk intervals.
    x.beginPath();
    for (let i = Math.ceil(x0 / 32) * 32; i < x0 + span; i += 32) { x.moveTo(mx(i), 0); x.lineTo(mx(i), px); }
    for (let i = Math.ceil(z0 / 32) * 32; i < z0 + span; i += 32) { x.moveTo(0, mz(i)); x.lineTo(px, mz(i)); }
    x.strokeStyle = 'rgba(255,246,207,.14)'; x.lineWidth = .8 * dpr; x.stroke();

    this.region.hidden = w.format < 8 || cmd || !focus;
    if (!this.region.hidden) {
      const fx = Math.floor(focus.x), fz = Math.floor(focus.z);
      const biome = w.biomeAt(fx,fz);
      const cave = w._meta(fx,fz)?.grotto;
      const region = (w.format >= 9 && mountainName(biome, w.heightAt(fx,fz)-w.sea)) || BIOME_NAMES[biome];
      const label = cave && focus.y <= cave.y && focus.y > cave.y-22 ? CAVES[cave.tier].name : region;
      if (label !== this.region.textContent) {
        this.region.textContent = label;
        this.root.title = region + ' · ' + BLOCKS[BIOME_BLOCKS[biome]].label +
          (w.format >= 9 ? '\nКлетка сетки — 32 м. Один блок ≈ 1 м.' : '') +
          '\nЗолотая арка — вход в пещеру с сокровищами. Нажмите для смены масштаба.';
      }
    }
    const p = g.player;
    // A north-up map: the body uses +Z for yaw zero, the camera uses -Z.
    let angle = Math.PI / 2 - (p?.yaw || 0);
    if (cmd) {
      this._footprint(x, mx(focus.x), mz(focus.z), k, u);
    } else if (p && !p.dead) {
      const e = g.camera.matrixWorld.elements;
      if (Math.hypot(e[8], e[10]) > .001) angle = Math.atan2(-e[10], -e[8]);
      const ax = mx(p.position.x), az = mz(p.position.z), reach = px * .34;
      const half = Math.atan(Math.tan(g.camera.fov * Math.PI / 360) * g.camera.aspect);
      const fan = x.createRadialGradient(ax, az, 0, ax, az, reach);
      fan.addColorStop(0, 'rgba(255,246,200,.48)'); fan.addColorStop(1, 'rgba(255,246,200,0)');
      x.fillStyle = fan;
      x.beginPath(); x.moveTo(ax, az); x.arc(ax, az, reach, angle - half, angle + half); x.fill();
    }

    if (w.format >= 8) {
      // Mark the entrance, never the position of the treasure. Reading the live
      // chest block also handles a remote hero looting it and saved edits.
      for (let cz=z0>>4; cz<=Math.min(w.chunksX-1,(z0+span)>>4); cz++) {
        for (let cx=x0>>4; cx<=Math.min(w.chunksX-1,(x0+span)>>4); cx++) {
          const site = w.meta[cx + cz*w.chunksX]?.grotto;
          if (!site) continue;
          const { chest } = site;
          if (w.getBlock(chest.x,chest.y,chest.z) !== B.CHEST) continue;
          x.save();
          x.translate(mx(site.x+.5),mz(site.z+.5)); x.scale(u,u);
          x.beginPath(); x.arc(0,0,5,Math.PI,0); x.lineTo(5,3); x.lineTo(-5,3); x.closePath();
          x.fillStyle = INK; x.fill(); x.lineWidth = 1.7; x.strokeStyle = BRASS; x.stroke();
          x.rotate(Math.PI/4); x.fillStyle = CREAM; x.fillRect(-1.4,-1.4,2.8,2.8); x.restore();
        }
      }
    }

    for (const b of g.village?.buildings || []) {
      if (b.state === 'destroyed') continue;
      const c = this._bCenter(b), cx = mx(c.x), cz = mz(c.z);
      const hall = b.type === 'town_hall', complete = b.state === 'complete';
      const half = Math.max(hall ? 6 * u : 2.5 * u, (b.w || 3) * k * .45);
      const deep = Math.max(hall ? 6 * u : 2.5 * u, (b.d || 3) * k * .45);
      if (cx + half < 0 || cx - half > px || cz + deep < 0 || cz - deep > px) continue;
      x.lineWidth = 1.2 * u; x.strokeStyle = INK;
      x.fillStyle = hall ? INK : complete ? '#c39861' : '#84c8d5';
      x.fillRect(cx - half, cz - deep, half * 2, deep * 2);
      x.strokeRect(cx - half, cz - deep, half * 2, deep * 2);
      x.strokeStyle = complete ? BRASS : '#dcffff';
      if (hall) {
        // A crenellated keep, legible even at the wider zoom.
        x.strokeRect(cx - half, cz - deep, half * 2, deep * 2);
        x.fillStyle = BRASS; x.fillRect(cx - 3.6*u, cz - u, 7.2*u, 4.6*u);
        for (let j = -1; j <= 1; j++) x.fillRect(cx + (2.7*j - .9)*u, cz - 3.2*u, 1.8*u, 3*u);
        x.fillStyle = INK; x.fillRect(cx - u, cz + u, 2*u, 3*u);
      } else {
        x.beginPath(); x.moveTo(cx - half * .7, cz); x.lineTo(cx + half * .7, cz); x.stroke();
      }
      if (complete && b.maxHp && b.hp < b.maxHp * .5) {
        x.strokeStyle = `rgba(255,80,61,${.66 + .34 * Math.sin(g.time * 8)})`;
        x.lineWidth = 2*u;
        x.strokeRect(cx - half - 2*u, cz - deep - 2*u, half*2 + 4*u, deep*2 + 4*u);
      }
    }
    const dot = (span > 120 ? 1.8 : 2.2) * u;
    for (const e of g.entities?.list || []) {
      if (e.dead || e.hidden || e.kind === 'player' || e.kind === 'projectile') continue;
      const ex = mx(e.position.x), ez = mz(e.position.z);
      if (ex < -4 || ez < -4 || ex > px + 4 || ez > px + 4) continue;
      const hostile = e.kind === 'zombie' || e.faction === 'undead';
      if (e.kind === 'netplayer') {
        this._arrow(x, ex, ez, Math.PI / 2 - e.yaw, u * .74, hostile ? '#ff7559' : MINT);
        continue;
      }
      x.beginPath();
      if (hostile) {
        x.fillStyle = '#ff6752'; x.strokeStyle = '#4e1d19';
        const r = dot * 1.36;
        x.moveTo(ex, ez-r); x.lineTo(ex+r, ez); x.lineTo(ex, ez+r); x.lineTo(ex-r, ez); x.closePath();
      } else if (e.kind === 'villager' || e.kind === 'netvillager') {
        x.fillStyle = e.job === 'guard' ? '#8deaff' : CREAM; x.strokeStyle = INK;
        x.arc(ex, ez, dot, 0, TAU);
      } else continue;
      x.fill(); x.lineWidth = Math.max(1, u); x.stroke();
    }
    // wave spawn directions
    const dirs = g.waves?.spawnDirections;
    if (dirs && dirs.length) {
      const pulse = 0.55 + 0.45 * Math.sin(g.time * 6);
      for (const d of dirs) {
        const v = this._dirVec(d, S); if (!v) continue;
        this._edgeArrow(x, px, v, pulse, u);
      }
    }
    // rival villages: a banner in their colour (red ring = at war with you, gold = your vassal); off-map ones at the edge
    const R = g.rivals;
    if (R?.active) {
      const mid = px / 2;
      for (const m of R.markers()) {
        const vx = mx(m.x) - mid, vz = mz(m.z) - mid;
        const extent = Math.max(Math.abs(vx), Math.abs(vz), 1);
        const t = Math.min(1, (mid - 9*u) / extent);
        const ex = mid + vx*t, ez = mid + vz*t, rr = (t < 1 ? 4 : 5) * u;
        x.beginPath(); x.moveTo(ex-rr, ez-rr); x.lineTo(ex+rr, ez-rr);
        x.lineTo(ex+rr, ez+rr*.45); x.lineTo(ex, ez+rr); x.lineTo(ex-rr, ez+rr*.45); x.closePath();
        x.fillStyle = m.color; x.fill();
        x.strokeStyle = INK; x.lineWidth = 2.4*u; x.stroke();
        if (m.status === 'war' || m.status === 'vassal' || m.status === 'ally') {
          x.strokeStyle = m.status === 'war' ? `rgba(255,92,65,${.72 + .28 * Math.sin(g.time * 6)})`
            : m.status === 'ally' ? MINT : BRASS;
          x.lineWidth = 1.5*u; x.stroke();
        }
      }
    }
    // caravans on the road: a small square in their town's colour (only those inside the map)
    const CV = g.caravans;
    if (CV?.list?.length) {
      for (const c of CV.markers()) {
        const ex = mx(c.x), ez = mz(c.z), s = 2.6 * u;
        if (ex < 0 || ez < 0 || ex > px || ez > px) continue;
        x.fillStyle = c.color; x.fillRect(ex - s, ez - s, s * 2, s * 2);
        x.lineWidth = 1 * dpr; x.strokeStyle = c.home ? '#fff3c0' : '#1a1208'; x.strokeRect(ex - s, ez - s, s * 2, s * 2);
      }
    }
    if (p && !p.dead) this._arrow(x, mx(p.position.x), mz(p.position.z), angle, u, CREAM);
  }

  _arrow(x, ax, az, angle, u, color) {
    x.save(); x.translate(ax, az); x.rotate(angle); x.scale(u, u);
    x.beginPath(); x.moveTo(8.5, 0); x.lineTo(-5, 5.4); x.lineTo(-2.6, 0); x.lineTo(-5, -5.4); x.closePath();
    x.fillStyle = color; x.fill(); x.lineWidth = 1.7; x.strokeStyle = INK; x.stroke();
    x.beginPath(); x.moveTo(6, 0); x.lineTo(-3.6, 3.8); x.lineTo(-1.9, 0);
    x.fillStyle = color === CREAM ? '#d69f4c' : '#18323e66'; x.fill();
    x.restore();
  }

  // Intersect the command camera's top and bottom rays with its focus plane.
  _footprint(x, cx, cz, k, u) {
    const { cmdPitch, cmdYaw, cmdDist } = this.game.cameraRig;
    const camera = this.game.camera, f = Math.tan(camera.fov * Math.PI / 360);
    const s = Math.sin(cmdPitch), c = Math.cos(cmdPitch);
    const near = k * cmdDist * f / (s + c * f), far = k * cmdDist * f / Math.max(.05, s - c * f);
    const width = camera.aspect * s;
    x.save(); x.translate(cx, cz); x.rotate(-cmdYaw);
    x.beginPath(); x.moveTo(-near * width, near); x.lineTo(near * width, near);
    x.lineTo(far * width, -far); x.lineTo(-far * width, -far); x.closePath();
    x.fillStyle = 'rgba(255,246,200,.12)'; x.fill();
    x.strokeStyle = CREAM; x.lineWidth = 1.4*u; x.setLineDash([4*u, 3*u]); x.stroke(); x.restore();
  }

  _bCenter(b) {
    if (b.center) return b.center;
    if (b._mmC && b._mmN === (b.blocks?.length || 0)) return b._mmC;
    let c;
    if (b.blocks?.length) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const q of b.blocks) { const bx = q.x ?? (b.x + (q.dx || 0)), bz = q.z ?? (b.z + (q.dz || 0)); if (bx < x0) x0 = bx; if (bx > x1) x1 = bx; if (bz < z0) z0 = bz; if (bz > z1) z1 = bz; }
      c = { x: (x0 + x1 + 1) / 2, z: (z0 + z1 + 1) / 2 };
    } else c = { x: (b.x ?? 0) + 0.5, z: (b.z ?? 0) + 0.5 };
    b._mmC = c; b._mmN = b.blocks?.length || 0;
    return c;
  }
  _dirVec(d, S) {
    let dx, dz;
    if (typeof d === 'number') { dx = Math.cos(d); dz = Math.sin(d); }
    else if (d && typeof d === 'object') {
      const vx = d.x ?? d.dx ?? d[0], vz = d.z ?? d.dz ?? d[1];
      if (vx == null || vz == null) { if (typeof d.angle === 'number') { dx = Math.cos(d.angle); dz = Math.sin(d.angle); } else return null; }
      else if (Math.abs(vx) <= 1.01 && Math.abs(vz) <= 1.01) { dx = vx; dz = vz; }
      else { dx = vx - S / 2; dz = vz - S / 2; }
    } else return null;
    const l = Math.hypot(dx, dz); if (l < 1e-6) return null;
    return { x: dx / l, z: dz / l };
  }
  _edgeArrow(x, px, v, pulse, dpr) {
    const c = px / 2, m = 9 * dpr;
    const t = Math.min((c - m) / Math.max(1e-6, Math.abs(v.x)), (c - m) / Math.max(1e-6, Math.abs(v.z)));
    const ex = c + v.x * t, ez = c + v.z * t;
    const ang = Math.atan2(v.z, v.x), s = 7 * dpr;
    x.save(); x.translate(ex, ez); x.rotate(ang);
    x.globalAlpha = pulse;
    x.beginPath(); x.moveTo(s, 0); x.lineTo(-s * 0.6, s * 0.8); x.lineTo(-s * 0.2, 0); x.lineTo(-s * 0.6, -s * 0.8); x.closePath();
    x.fillStyle = '#ff6048'; x.fill(); x.lineWidth = dpr; x.strokeStyle = '#2a0000'; x.stroke();
    x.restore(); x.globalAlpha = 1;
  }
}
