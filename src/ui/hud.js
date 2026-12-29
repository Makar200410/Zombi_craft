// Explore-mode HUD: vitals, resources, clock & wave status, hotbar, build palette, crosshair.
import { ageOf, AGES } from '../systems/ages.js';
import { ITEMS, RESOURCES, RESOURCE_LABELS } from '../core/items.js';
import { BLOCKS, PALETTE } from '../core/blocks.js';
import { TECHS } from '../systems/research.js';
import { h, img, glyph, glyphImg, resourceIcon, itemIcon, blockIcon, setText, setStyle, toggle, fmtNum, fmtTime, clamp, hscroll } from './dom.js';

class Bar {
  constructor(cls, icon, label) {
    this.el = h('div.zc-bar.' + cls, { title: label },
      h('div.zc-bar-ico', img(icon)),
      h('div.zc-bar-track',
        this.trail = h('div.zc-bar-trail'),
        this.fill = h('div.zc-bar-fill'),
        h('div.zc-bar-shine'),
        this.val = h('span.zc-bar-val'),
      ));
    this.ratio = 1; this.trailRatio = 1; this.hold = 0; this.last = -1;
  }
  set(v, max, dt) {
    max = Math.max(1, max || 1);
    const r = clamp((v || 0) / max, 0, 1);
    if (r < this.ratio - 0.001) this.hold = 0.45;
    this.ratio = r;
    if (this.trailRatio < r) this.trailRatio = r;
    else if (this.hold > 0) this.hold -= dt;
    else this.trailRatio = Math.max(r, this.trailRatio - dt * 0.6);
    setStyle(this.fill, 'transform', `scaleX(${r.toFixed(3)})`);
    setStyle(this.trail, 'transform', `scaleX(${this.trailRatio.toFixed(3)})`);
    const txt = Math.ceil(v || 0) + ' / ' + Math.round(max);
    setText(this.val, txt);
    toggle(this.el, 'low', r < 0.25);
  }
}

export class Hud {
  constructor(ui) {
    this.ui = ui; this.game = ui.game;
    const root = this.root = h('div.zc-hud');

    // --- top-left: pause + vitals
    this.pauseBtn = h('button.zc-iconbtn.zc-pause-btn.ui-i', { title: 'Пауза (Esc)', 'aria-label': 'Пауза', onclick: () => ui.requestPause() }, glyphImg('pause'));
    this.hp = new Bar('hp', resourceIcon('health'), 'Здоровье');
    this.mp = new Bar('mp', resourceIcon('mana'), 'Мана');
    this.st = new Bar('st', glyph('bolt'), 'Выносливость');
    this.vitals = h('div.zc-vitals.zc-panel', this.hp.el, this.mp.el, this.st.el);
    this.topLeft = h('div.zc-topleft', this.pauseBtn, this.vitals);

    // --- mode switch (always visible while playing)
    this.modeIco = img(glyph('castle'));
    this.modeLbl = h('span.zc-mode-lbl', 'Командовать');
    this.modeBtn = h('button.zc-mode-btn.ui-i', { title: 'Переключить режим (Tab)', onclick: () => ui.toggleMode() },
      h('span.zc-mode-ico', this.modeIco), this.modeLbl, h('span.zc-key-badge', 'Tab'));

    this.craftBtn = h('button.zc-mode-btn.zc-craft-btn.ui-i', { title: 'Крафт и переплавка (I)', onclick: () => { ui.click(); ui.inventory.close(); ui.craft.toggle(); } },
      h('span.zc-mode-ico', img(glyph('hammer'))), h('span.zc-mode-lbl', 'Крафт'), h('span.zc-key-badge', 'I'));
    // a player who joined against the host (siege mode) gets his «Командование» here instead
    const rivLbl = h('span.zc-mode-lbl', 'Соседи'), rivIco = img(glyph('shield')), rivKey = h('span.zc-key-badge', 'N');
    this.rivalsBtn = h('button.zc-mode-btn.zc-rivals-btn.ui-i', { title: 'Соседние деревни: войны, мир, захват (N)', onclick: () => { ui.click(); ui.craft.close(); ui.inventory.close(); if (ui.siege?.available) ui.siege.toggle(); else ui.rivals.toggle(); } },
      h('span.zc-mode-ico', rivIco), rivLbl, rivKey);
    ui.game.bus.on('siege:role', ({ role }) => {
      const cmd = role === 'rival' || role === 'horde';
      rivLbl.textContent = cmd ? 'Командование' : 'Соседи';
      rivIco.src = glyph(cmd ? 'skull' : 'shield');
      rivKey.textContent = cmd ? 'G' : 'N';
      this.rivalsBtn.title = cmd ? 'Командование: ваша армия (G)' : 'Соседние деревни: войны, мир, захват (N)';
    });
    this.invBtn = h('button.zc-mode-btn.zc-inv-btn.ui-i', { title: 'Инвентарь: оружие в ячейки (E)', onclick: () => { ui.click(); ui.craft.close(); ui.inventory.toggle(); } },
      h('span.zc-mode-ico', img(glyph('sword'))), h('span.zc-mode-lbl', 'Инвентарь'), h('span.zc-key-badge', 'E'));

    // --- resources
    this.chips = {};
    this.resbar = h('div.zc-resbar.zc-panel');
    for (const r of RESOURCES) {
      const c = { el: null, n: null, shown: this.game.state.resources[r] || 0, target: 0, delta: null, deltaT: 0, deltaV: 0 };
      c.n = h('span.zc-chip-n', fmtNum(c.shown));
      c.el = h('div.zc-chip', { 'data-res': r, title: RESOURCE_LABELS[r] }, img(resourceIcon(r)), c.n);
      this.chips[r] = c; this.resbar.appendChild(c.el);
    }
    this.popN = h('span.zc-chip-n', '0/0');
    this.popChip = h('div.zc-chip.pop', { title: 'Жители / лимит населения' }, img(resourceIcon('population')), this.popN);
    this.resbar.appendChild(this.popChip);
    this.powN = h('span.zc-chip-n', '0');
    this.powChip = h('div.zc-chip.pow', { title: 'Энергия: выработка / потребление', style: 'display:none' }, img(glyph('bolt')), this.powN);
    this.resbar.appendChild(this.powChip);
    this.adBonusBtn = h('button.zc-chip.ui-i', {
      title: 'Бонус за видео VK (+Золото, +Кристаллы, +Ресурсы и HP)',
      style: 'cursor:pointer;background:linear-gradient(135deg,rgba(234,179,8,0.28),rgba(245,158,11,0.16));border:1px solid rgba(250,204,21,0.55);color:#fde047;padding:2px 8px;border-radius:8px;',
      onclick: (e) => { e.stopPropagation(); ui.click(); ui.vkAds?.claimSupplyDropBonus(); }
    }, img(glyph('star')), h('span.zc-chip-n', '+Бонус'));
    this.resbar.appendChild(this.adBonusBtn);

    // --- top-right: minimap + clock
    this.dial = h('canvas.zc-dial', { width: 64, height: 64 });
    this.dayLbl = h('div.zc-day', 'День 1');
    this.timeLbl = h('div.zc-timer', '');
    this.ageLbl = h('div.zc-age', '');
    this.wxLbl = h('button.zc-wx.ui-i', { onclick: () => this.weatherInfo() }, '');
    this.clock = h('div.zc-clock.zc-panel', this.dial, h('div.zc-clock-txt', this.dayLbl, this.timeLbl, this.ageLbl, this.wxLbl));
    this.researchPill = h('button.zc-rpill.ui-i', { onclick: () => ui.openResearch() },
      img(resourceIcon('research')), this.rpName = h('span.zc-rpill-name'), h('div.zc-rpill-track', this.rpFill = h('div.zc-rpill-fill')));
    this.topRight = h('div.zc-topright', ui.minimap.root, this.clock, this.researchPill, ui.questTracker.root);

    // --- crosshair
    this.crosshair = h('div.zc-crosshair', h('i'), h('i'), h('i'), h('i'), h('b'));

    // --- hotbar + palette
    this.slots = [];
    this.hotbar = h('div.zc-hotbar.zc-panel');
    for (let i = 0; i < 9; i++) {
      const s = { i, id: undefined, img: img(''), lock: h('div.zc-slot-lock', img(glyph('lock'))), key: h('span.zc-slot-key', String(i + 1)), cd: h('div.zc-slot-cd') };
      s.el = h('button.zc-slot.ui-i', { onclick: () => this.onSlot(i) }, s.img, s.cd, s.lock, s.key);
      this.slots.push(s); this.hotbar.appendChild(s.el);
    }
    this.itemName = h('div.zc-itemname');
    this.palette = h('div.zc-palette.zc-panel.ui-i');
    this.paletteBtns = [];
    for (const id of PALETTE) {
      const b = BLOCKS[id]; if (!b) continue;
      const costK = Object.keys(b.cost || {})[0];
      const btn = h('button.zc-pblock', { title: b.label, onclick: () => this.pickBlock(id) },
        img(blockIcon(id)),
        costK ? h('span.zc-pcost', img(resourceIcon(costK)), String(b.cost[costK])) : h('span.zc-pcost.free', '0'));
      this.paletteBtns.push({ id, btn, cost: b.cost || {} });
      this.palette.appendChild(btn);
    }
    this.paletteLbl = h('div.zc-palette-lbl');
    const ps = hscroll(this.palette);
    const arrow = (dir) => h('button.zc-parrow.ui-i', { title: dir < 0 ? 'Назад' : 'Дальше', onclick: () => ps.by(dir * 240) }, dir < 0 ? '‹' : '›');
    this.bottom = h('div.zc-bottom', this.itemName, h('div.zc-palette-wrap', this.paletteLbl, h('div.zc-palette-row', arrow(-1), this.palette, arrow(1))), this.hotbar);

    this.fps = h('div.zc-fps');
    const shortcuts = h('nav.zc-shortcuts', { 'aria-label': 'Быстрые действия' }, this.modeBtn, this.invBtn, this.craftBtn, this.rivalsBtn);
    root.append(this.topLeft, shortcuts, this.resbar, this.topRight, this.crosshair, this.bottom, this.fps);

    this._prevRes = { ...this.game.state.resources };
    this._nameT = 0; this._lastSel = -1; this._lastBuild = -1;
    this._fpsAcc = 0; this._fpsN = 0; this._dialT = 1; this._slowT = 0;

    const bus = this.game.bus;
    bus.on('resources:changed', () => this.onResources());
    bus.on('hotbar:select', () => { this._lastSel = -1; });
    bus.on('item:unlocked', ({ id }) => this.flashUnlocked(id));
    bus.on('game:begin', () => this.syncResourcesImmediate());
  }

  syncResourcesImmediate() {
    const res = this.game.state.resources;
    this._prevRes = { ...res };
    for (const r of RESOURCES) {
      const c = this.chips[r];
      if (!c) continue;
      const cur = res[r] || 0;
      c.shown = cur;
      setText(c.n, fmtNum(Math.round(cur)));
      if (r.endsWith('_ore') || r === 'steel' || r === 'uranium') {
        const show = cur > 0;
        c._vis = show;
        c.el.style.display = show ? '' : 'none';
      }
    }
  }

  // ------------------------------------------------------------------ resources
  onResources() {
    const res = this.game.state.resources;
    const now = performance.now();
    for (const r of RESOURCES) {
      const prev = this._prevRes[r] || 0, cur = res[r] || 0;
      if (prev === cur) continue;
      const d = cur - prev;
      const c = this.chips[r];
      if (!this.game.running) {
        c.shown = cur;
        setText(c.n, fmtNum(Math.round(cur)));
        continue;
      }
      // merge rapid consecutive deltas of the same sign into one floating label
      if (c.delta && now - c.deltaT < 700 && Math.sign(c.deltaV) === Math.sign(d)) {
        c.deltaV += d; c.delta.textContent = (c.deltaV > 0 ? '+' : '−') + fmtNum(Math.abs(c.deltaV));
        c.delta.style.animation = 'none'; void c.delta.offsetWidth; c.delta.style.animation = '';
      } else {
        c.deltaV = d;
        c.delta = h('span.zc-delta' + (d > 0 ? '.up' : '.down'), (d > 0 ? '+' : '−') + fmtNum(Math.abs(d)));
        c.el.appendChild(c.delta);
        const el = c.delta; setTimeout(() => el.remove(), 1400);
      }
      c.deltaT = now;
      c.el.classList.remove('bump-up', 'bump-down'); void c.el.offsetWidth;
      c.el.classList.add(d > 0 ? 'bump-up' : 'bump-down');
    }
    this._prevRes = { ...res };
  }

  // ------------------------------------------------------------------ hotbar
  isItemUnlocked(id) {
    const p = this.game.player, st = this.game.state;
    if (!id) return false;
    if (p?.isUnlocked) { try { return !!p.isUnlocked(id); } catch (e) { /* fall back */ } }
    const it = ITEMS[id];
    return !it || !it.research || st.researchDone.has(it.research) || st.unlockedItems.has(id);
  }
  onSlot(i) {
    const p = this.game.player; if (!p) return;
    const id = p.hotbar?.[i];
    if (p.selectSlot) p.selectSlot(i);
    else { p.selected = i; this.game.bus.emit('hotbar:select', { index: i, itemId: id }); this.game.audio?.play?.('ui_click'); }
  }
  pickBlock(id) {
    const p = this.game.player; if (!p) return;
    if (p.setBuildBlock) p.setBuildBlock(id);
    else { p.buildBlock = id; this.game.bus.emit('build:block', { id }); }
    this.game.audio?.play?.('ui_click', { volume: 0.5 });
    this._lastBuild = -1;
  }
  flashUnlocked(id) {
    const i = this.game.player?.hotbar?.indexOf(id);
    if (i >= 0) { const el = this.slots[i].el; el.classList.remove('unlocked-flash'); void el.offsetWidth; el.classList.add('unlocked-flash'); }
  }

  /** Lay out hotbar for touch devices so it never covers the joystick / action button zones. */
  layout() {
    // sizes are in the HUD's own (zoomed, see UI.layout) pixels; the touch buttons on the right are not zoomed
    const z = this.ui.uiz || 1, W = innerWidth, H = innerHeight, touch = this.game.isTouch;
    const portrait = H >= W;
    let slot, cols = 9;
    if (!touch) slot = W < 700 ? Math.floor((W / z - 24) / 9) : 54;
    else if (portrait) slot = Math.min(50, Math.floor((W / z - 20 - 8 - 16) / 9));
    else {
      // phones: the hotbar sits between the move stick (left 30%) and the action buttons (right ~200 px)
      const gap = z < 1 ? (W * 0.7 - 206) / z : W - W * 0.42 - 214 - 8;
      slot = Math.floor((gap - 16) / 9);
      if (slot < 36) { cols = 5; slot = Math.min(44, Math.floor((gap - 8) / 5)); }
      slot = Math.min(slot, 50);
    }
    this.root.style.setProperty('--slot', slot + 'px');
    this.root.style.setProperty('--hb-cols', cols);
    toggle(this.hotbar, 'two-rows', cols !== 9);
  }

  // ------------------------------------------------------------------ per-frame
  update(dt) {
    const g = this.game, p = g.player, st = g.state;
    if (p) {
      this.hp.set(p.hp, p.maxHp, dt);
      this.mp.set(p.mana ?? 0, p.maxMana ?? 100, dt);
      this.st.set(p.stamina ?? p.maxStamina ?? 100, p.maxStamina ?? 100, dt);
    }
    // resource number tween
    for (const r of RESOURCES) {
      const c = this.chips[r], target = st.resources[r] || 0;
      const resCap = st.getCap ? st.getCap(r) : Infinity;
      if (c.shown !== target) {
        const diff = target - c.shown;
        c.shown = Math.abs(diff) < 1 ? target : c.shown + diff * Math.min(1, dt * 10);
      }
      setText(c.n, fmtNum(Math.round(c.shown)));
      if (isFinite(resCap)) {
        const full = target >= resCap - 0.01;
        if (c._full !== full) { c._full = full; toggle(c.el, 'low', full); }
        const tip = `${RESOURCE_LABELS[r] || r}: ${Math.floor(target)} / ${resCap}${full ? ' (склад полон)' : ''}`;
        if (c._tip !== tip) { c._tip = tip; c.el.title = tip; }
      }
      // raw ores only take space in the bar while you actually have some
      if (r.endsWith('_ore') || r === 'steel' || r === 'uranium') { const show = target > 0; if (c._vis !== show) { c._vis = show; c.el.style.display = show ? '' : 'none'; } }
    }
    const alive = (g.village?.villagers || []).filter(v => !v.dead).length;
    const cap = g.village?.popCap ?? 0;
    setText(this.popN, alive + '/' + cap);
    const ind = g.village?.industry;
    const showPow = !!ind && (ind.supply > 0 || ind.demand > 0);
    if (this._powVis !== showPow) { this._powVis = showPow; this.powChip.style.display = showPow ? '' : 'none'; }
    if (showPow) { setText(this.powN, ind.supply + '/' + ind.demand + (ind.shieldMax ? ' ◈' + Math.round(100 * ind.shield / ind.shieldMax) + '%' : '')); toggle(this.powChip, 'low', ind.ratio < 1); }
    // late ages bring many resources: squeeze the bar so it never runs into the side panels
    let chips = 1 + (showPow ? 1 : 0);
    for (const r of RESOURCES) if (this.chips[r]._vis !== false) chips++;
    if (this._chipN !== chips) { this._chipN = chips; toggle(this.resbar, 'dense', chips > 9); toggle(this.resbar, 'xdense', chips > 11); }
    toggle(this.popChip, 'full', cap > 0 && alive >= cap);

    this.updateClock(dt);
    this.updateHotbar(dt);
    this.updateResearchPill();
    this.ui.questTracker?.update();

    if (this.ui.settings.showFps) {
      this._fpsAcc += dt; this._fpsN++;
      if (this._fpsAcc > 0.5) { setText(this.fps, Math.round(this._fpsN / this._fpsAcc) + ' FPS'); this._fpsAcc = 0; this._fpsN = 0; }
    }
    toggle(this.fps, 'on', !!this.ui.settings.showFps);
  }

  updateClock(dt) {
    const g = this.game, st = g.state, w = g.waves;
    setText(this.dayLbl, 'День ' + st.day);
    const age = ageOf(g);
    if (this._age !== age) { this._age = age; setText(this.ageLbl, age.name); this.ageLbl.style.color = age.color; }
    let txt, cls = '';
    const active = w?.activeCount || 0;
    if (active > 0 || (st.isNight && (w?.waveActive || w?.active))) {
      txt = 'ВОЛНА ' + (w?.currentWave || 1) + ' · ☠ ' + active; cls = 'wave';   // short: the clock is as narrow as the minimap
    } else if (st.isNight) {
      txt = 'До утра ' + fmtTime(st.secondsToDawn ?? 0); cls = 'night';
    } else {
      const s = (typeof w?.nextWaveIn === 'number' && w.nextWaveIn >= 0) ? w.nextWaveIn : st.secondsToDusk;
      txt = 'До ночи ' + fmtTime(s); cls = s < 30 ? 'warn' : '';
    }
    setText(this.timeLbl, txt);
    const tip = cls === 'wave' ? 'Волна ' + (w?.currentWave || 1) + ': осталось зомби — ' + active : '';
    if (this.timeLbl.title !== tip) this.timeLbl.title = tip;
    const wx = g.weather;
    if (wx && this._wx !== wx.type) {
      this._wx = wx.type;
      const d = wx.def;
      setText(this.wxLbl, d.icon + ' ' + d.name);
      this.wxLbl.title = d.name + (d.effect ? ': ' + d.effect : '');
      this.wxLbl.dataset.w = wx.type;
    }
    if (this._clockCls !== cls) { this.clock.dataset.state = cls; this._clockCls = cls; }
    this._dialT += dt;
    if (this._dialT > 0.5) { this._dialT = 0; this.drawDial(); }
  }

  weatherInfo() {
    const d = this.game.weather?.def; if (!d) return;
    this.ui.click?.();
    this.ui.toast(d.icon + ' ' + d.name + (d.effect ? ' — ' + d.effect : ' — погода не влияет на игру.'), 'info');
  }

  drawDial() {
    const c = this.dial, x = c.getContext('2d'), st = this.game.state;
    const S = 64, cx = 32, cy = 32, R = 27;
    x.clearRect(0, 0, S, S);
    // sky disc: day arc (0.22..0.78) vs night arc, drawn with 0 = midnight at bottom
    const toAng = (t) => Math.PI / 2 + t * Math.PI * 2;  // midnight at bottom, noon at top
    x.lineWidth = 7;
    x.beginPath(); x.strokeStyle = '#1b2350'; x.arc(cx, cy, R - 4, 0, Math.PI * 2); x.stroke();
    const grd = x.createLinearGradient(0, 0, 0, S); grd.addColorStop(0, '#8fd0ff'); grd.addColorStop(1, '#f2a04a');
    x.beginPath(); x.strokeStyle = grd; x.arc(cx, cy, R - 4, toAng(0.22), toAng(0.78)); x.stroke();
    // inner disc
    const ig = x.createRadialGradient(cx, cy - 6, 2, cx, cy, R - 7);
    const night = st.nightFactor;
    ig.addColorStop(0, night > 0.5 ? '#26305a' : '#5da8e8'); ig.addColorStop(1, night > 0.5 ? '#0b0f22' : '#2a5a9a');
    x.fillStyle = ig; x.beginPath(); x.arc(cx, cy, R - 8, 0, Math.PI * 2); x.fill();
    // ticks at dawn/dusk
    x.strokeStyle = '#f5d27a'; x.lineWidth = 2;
    for (const t of [0.22, 0.78]) { const a = toAng(t); x.beginPath(); x.moveTo(cx + Math.cos(a) * (R - 8), cy + Math.sin(a) * (R - 8)); x.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.stroke(); }
    // rim
    x.strokeStyle = '#c9a452'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = '#2a1c0c'; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, R + 1.5, 0, Math.PI * 2); x.stroke();
    // hand + sun/moon icon
    const a = toAng(st.timeOfDay);
    const px = cx + Math.cos(a) * (R - 4), py = cy + Math.sin(a) * (R - 4);
    x.strokeStyle = 'rgba(255,240,200,.85)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * (R - 12), cy + Math.sin(a) * (R - 12)); x.stroke();
    const icon = st.isNight ? this._moonImg : this._sunImg;
    if (!this._sunImg) { this._sunImg = new Image(); this._sunImg.src = glyph('sun'); this._moonImg = new Image(); this._moonImg.src = glyph('moon'); }
    x.imageSmoothingEnabled = false;
    if (icon?.complete && icon.naturalWidth) x.drawImage(icon, Math.round(px - 10), Math.round(py - 10), 20, 20);
    else { x.fillStyle = st.isNight ? '#dde' : '#ffd84a'; x.beginPath(); x.arc(px, py, 6, 0, Math.PI * 2); x.fill(); }
  }

  updateHotbar(dt) {
    const g = this.game, p = g.player; if (!p) return;
    const hb = p.hotbar || [];
    for (let i = 0; i < 9; i++) {
      const s = this.slots[i], id = hb[i] || null;
      if (s.id !== id) {
        s.id = id;
        s.img.src = id ? itemIcon(id) : '';
        s.img.style.visibility = id ? 'visible' : 'hidden';
        s.el.title = id ? (ITEMS[id]?.name || id) : 'Пустая ячейка';
        s.el.setAttribute('aria-label', (i + 1) + ' · ' + s.el.title);
      }
      const locked = id ? !this.isItemUnlocked(id) : false;
      toggle(s.el, 'locked', locked);
      toggle(s.el, 'sel', p.selected === i);
      if (s.active !== (p.selected === i)) {
        s.active = p.selected === i;
        s.el.setAttribute('aria-pressed', String(s.active));
      }
      const it = ITEMS[id];
      toggle(s.el, 'nomana', !!(it && it.manaCost && (p.mana ?? 0) < it.manaCost));
      // cooldown sweep (selected slot; only for slow weapons so fast swings don't flicker)
      let frac = 0;
      if (p.selected === i && it && it.cooldown >= 0.8) { try { frac = clamp(p.cooldownFrac?.() || 0, 0, 1); } catch (e) { frac = 0; } }
      setStyle(s.cd, 'transform', `scaleY(${frac.toFixed(2)})`);
    }
    // selected item name fade
    const sel = p.selected ?? 0;
    if (sel !== this._lastSel) {
      this._lastSel = sel;
      const id = hb[sel];
      const it = ITEMS[id];
      if (it) {
        const locked = !this.isItemUnlocked(id);
        this.itemName.textContent = '';
        const cost = it.kind === 'block' ? Object.entries(BLOCKS[it.blockId]?.cost || {}).map(([r, n]) => `${RESOURCE_LABELS[r] || r} ${n}`).join(', ') : '';
        this.itemName.append(h('b', it.name), locked ? h('span.lockedtxt', it.kind === 'block' ? ' — откроется в эпоху: ' + (AGES[it.minAge]?.name || '') : ' — нужно: ' + (TECHS[it.research]?.name || it.research))
          : it.manaCost ? h('span.mana', ` · ${it.manaCost} маны`) : cost ? h('span.mana', ' · ' + cost) : '');
        this.itemName.classList.remove('show'); void this.itemName.offsetWidth; this.itemName.classList.add('show');
      }
    }
    // build palette
    const building = hb[sel] === 'build_hammer' && g.mode === 'explore' && this.isItemUnlocked('build_hammer');
    toggle(this.bottom, 'building', building);
    if (building) {
      const cur = p.buildBlock ?? PALETTE[0];
      this._slowT -= dt;
      if (cur !== this._lastBuild || this._slowT <= 0) {
        this._slowT = 0.4;
        let selBtn = null;
        for (const pb of this.paletteBtns) {
          const on = pb.id === cur;
          toggle(pb.btn, 'sel', on);
          toggle(pb.btn, 'poor', !g.state.canAfford(pb.cost));
          if (on) selBtn = pb.btn;
        }
        if (cur !== this._lastBuild) {
          this._lastBuild = cur;
          const b = BLOCKS[cur];
          this.paletteLbl.textContent = b ? b.label : '';
          selBtn?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        }
      }
    }
  }

  updateResearchPill() {
    const r = this.game.research;
    const on = !!r?.current;
    toggle(this.researchPill, 'on', on);
    if (on) {
      setText(this.rpName, TECHS[r.current]?.name || r.current);
      setStyle(this.rpFill, 'transform', `scaleX(${(r.progress || 0).toFixed(3)})`);
    }
  }

  setMode(mode) {
    const cmd = mode === 'command';
    this.modeIco.src = glyph(cmd ? 'sword' : 'castle');
    this.modeLbl.textContent = cmd ? 'Исследовать' : 'Командовать';
    this.modeBtn.title = cmd ? 'Вернуться к герою (Tab)' : 'Режим командования (Tab)';
  }
}
