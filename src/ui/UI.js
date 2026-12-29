// UI root: DOM overlay (#ui) orchestrating HUD, menus, command-mode panels, research tree, toasts.
import './ui.css';
import './hud.css';
import './panels.css';
import './menus.css';
import { QUALITY_LEVELS } from '../render/quality.js';
import { GameState } from '../core/state.js';
import { h, noiseURL, toggle, clamp, BUILDING_TYPES, resourceIcon } from './dom.js';
import { Hud } from './hud.js';
import { Minimap } from './minimap.js';
import { Toasts, Banner } from './toasts.js';
import { DamageNumbers } from './damageNumbers.js';
import { Menus, confirmDialog } from './menus.js';
import { CommandPanel } from './commandPanel.js';
import { ResearchPanel } from './researchPanel.js';
import { CraftPanel } from './craftPanel.js';
import { InventoryPanel } from './inventoryPanel.js';
import { QuestPanel, QuestTracker } from './questPanel.js';
import { RivalsPanel } from './rivalsPanel.js';
import { SiegePanel } from './siegePanel.js';
import { ChroniclePanel } from './chroniclePanel.js';
import { MechBook } from './mechBook.js';
import { WorkshopPanel } from './workshop.js';
import { RuStorePanel, getGameIconDataUrl } from './rustorePanel.js';
import { Tutorial } from './tutorial.js';
import { VkAdsManager } from '../ads/vkAds.js';

const SETTINGS_KEY = 'zc_settings';
const STOP_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'dblclick', 'wheel', 'contextmenu'];

export class UI {
  constructor(game) {
    this.game = game;
    this.settings = { autoResolution: true, saturation: 1, sensitivity: 1, showFps: false, fpsCap: game.isTouch ? 60 : 0 };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch (e) { /* ignore */ }
    game.settings = this.settings;

    let root = document.getElementById('ui');
    if (!root) { root = document.createElement('div'); root.id = 'ui'; document.body.appendChild(root); }
    this.root = root;
    root.classList.add('zc-root', 'st-boot');
    toggle(root, 'zc-touch', !!game.isTouch);
    root.style.setProperty('--noise', `url(${noiseURL()})`);

    try {
      const iconHref = getGameIconDataUrl();
      for (const rel of ['icon', 'apple-touch-icon']) {
        let link = document.querySelector(`link[rel="${rel}"]`);
        if (!link) { link = document.createElement('link'); link.rel = rel; document.head.appendChild(link); }
        link.href = iconHref;
      }
    } catch (e) { /* ignore */ }

    this.vignette = h('div.zc-vignette');
    this.hitflash = h('div.zc-hitflash');
    this.vkAds = new VkAdsManager(this);
    this.minimap = new Minimap(this);
    this.questTracker = new QuestTracker(this);
    this.hud = new Hud(this);
    this.toasts = new Toasts(this);
    this.banner = new Banner(this);
    this.dmg = new DamageNumbers(this);
    this.command = new CommandPanel(this);
    this.research = new ResearchPanel(this);
    this.craft = new CraftPanel(this);
    this.inventory = new InventoryPanel(this);
    this.quests = new QuestPanel(this);
    this.rivals = new RivalsPanel(this);
    this.siege = new SiegePanel(this);
    this.chronicle = new ChroniclePanel(this);
    this.mechBook = new MechBook(this);
    this.workshop = new WorkshopPanel(this);
    this.rustore = new RuStorePanel(this);
    this.tutorial = new Tutorial(this);
    this.menus = new Menus(this);
    this.dialogLayer = h('div.zc-dialogs');
    root.append(this.vignette, this.hitflash, this.dmg.root, this.hud.root, this.command.root, this.command.inspector, this.toasts.root, this.banner.root,
      this.research.root, this.craft.root, this.inventory.root, this.quests.root, this.rivals.root, this.siege.root, this.siege.bar, this.chronicle.root, this.mechBook.root, this.workshop.root, this.tutorial.root, this.menus.root, this.rustore.root, this.dialogLayer);

    // keep UI interactions from reaching game input listeners on window/document
    for (const ev of STOP_EVENTS) {
      root.addEventListener(ev, (e) => { if (e.target instanceof Element && e.target.closest('.ui-i')) e.stopPropagation(); }, { passive: true });
    }
    root.addEventListener('contextmenu', (e) => { if (e.target instanceof Element && e.target.closest('.ui-i')) e.preventDefault(); });

    this._worldUsed = false;
    this._quietUntil = 0;
    this._lowHp = 0;
  }

  init() {
    const g = this.game, bus = g.bus;
    bus.on('toast', (p) => {
      // the wave banner already announces these
      if (p?.kind === 'wave' && performance.now() - (this._waveBannerAt || 0) < 1500 && /^Волна/.test(p.text || '')) return;
      this.toast(p?.text, p?.kind, p?.icon);
    });
    bus.on('village:gain', (p) => { if (p?.pos) this.dmg.text(p.pos, p.text || '', p.res ? resourceIcon(p.res) : null, 'gain'); });
    bus.on('mode:changed', ({ mode }) => this.onMode(mode));
    bus.on('ui:pause-request', () => this.requestPause());
    bus.on('game:begin', (p) => this.onBegin(p));
    // once: where the windows are (keyboard players)
    bus.on('game:begin', () => {
      if (g.isTouch) return;
      try { if (localStorage.getItem('zc_keys_hint2')) return; localStorage.setItem('zc_keys_hint2', '1'); } catch (e) { return; }
      setTimeout(() => this.toast('Клавиши: E — инвентарь (сверху вкладка «Крафт»), I — крафт, N — соседи, J — журнал, L — летопись, K — мастерская', 'info'), 6000);
    });
    bus.on('game:paused', ({ paused }) => toggle(this.root, 'st-paused', paused));
    bus.on('wave:start', ({ wave, count } = {}) => {
      this._waveBannerAt = performance.now();
      this.banner.show('ВОЛНА ' + (wave ?? ''), count ? `Нежить наступает · ${count} врагов` : 'Нежить наступает!', 'wave', 3600);
    });
    bus.on('wave:end', ({ wave, reward } = {}) => {
      const r = reward ? Object.entries(reward).filter(([, v]) => v > 0).map(([k, v]) => '+' + v + ' ' + ({ gold: 'золота', crystal: 'кристаллов' }[k] || k)).join(', ') : '';
      this.banner.show('Волна отбита!', r || (wave ? `Волна ${wave} уничтожена` : ''), 'good', 2800);
      if (wave && wave >= 2 && wave % 2 === 0) {
        setTimeout(() => { if (g.running && !g.gameOver) this.vkAds?.showFullscreen(); }, 1800);
      }
    });
    bus.on('time:dawn', ({ day } = {}) => { if (!g.waves?.activeCount) this.banner.show('День ' + (day ?? g.state.day), 'Солнце встаёт — нежить отступает', 'day', 2600); });
    bus.on('time:dusk', () => { if (g.running) this.toast('Сгущаются сумерки… Готовьтесь к обороне!', 'wave'); });
    bus.on('player:damaged', ({ amount } = {}) => this.onHurt(amount));
    bus.on('player:died', ({ source } = {}) => this.onDeath(source));
    bus.on('player:respawn', () => { if (this.menus.current === 'death') this.menus.hide(); toggle(this.root, 'st-dead', false); });
    bus.on('game:over', ({ reason } = {}) => this.onGameOver(reason));
    bus.on('game:singularity', () => setTimeout(() => this.onVictory(), 2500));
    bus.on('building:completed', ({ building } = {}) => { if (this._loud()) this.toast('Построено: ' + (BUILDING_TYPES[building?.type]?.name || building?.type || ''), 'good'); });
    bus.on('building:destroyed', ({ building } = {}) => { if (this._loud()) this.toast('Разрушено: ' + (BUILDING_TYPES[building?.type]?.name || building?.type || ''), 'bad'); });
    bus.on('villager:spawned', ({ villager } = {}) => { if (this._loud()) this.toast('Новый житель: ' + (villager?.name || ''), 'info'); });
    bus.on('villager:died', ({ villager } = {}) => { if (this._loud()) this.toast('Погиб житель: ' + (villager?.name || ''), 'bad'); });

    addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('pointerlockchange', () => this.onLockChange());
    addEventListener('resize', () => this.layout());
    addEventListener('orientationchange', () => setTimeout(() => this.layout(), 250));
    toggle(this.root, 'has-tc', !!document.querySelector('#touch-controls .tc-mode'));
    this.layout();
    this.onMode(g.mode);
  }

  _loud() { return this.game.running && performance.now() > this._quietUntil; }
  click() { this.game.audio?.play?.('ui_click'); }
  saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ } }
  /** Graphics quality chosen by the player: applied now, remembered, and no longer lowered automatically. */
  setQuality(q) {
    const g = this.game, r = g.renderer;
    if (!r || !QUALITY_LEVELS.includes(q)) return;
    g._fps = null;
    r.renderScale = 1;
    r.setQuality(q);
    g._qLocked = true;
    try { localStorage.setItem('zc_quality', q); localStorage.setItem('zc_quality_user', '1'); } catch (e) { /* ignore */ }
  }
  toast(text, kind = 'info', icon = null) { if (text) this.toasts.show(text, kind, icon); }
  confirm(title, text, ok, onOk) { return confirmDialog(this, title, text, ok, onOk); }

  layout() {
    const portrait = innerHeight >= innerWidth;
    toggle(this.root, 'o-portrait', portrait);
    toggle(this.root, 'o-landscape', !portrait);
    toggle(this.root, 'o-short', innerHeight < 500);
    // phones: the whole interface (not the touch sticks) is drawn smaller, so the world stays visible
    const small = Math.min(innerWidth, innerHeight);
    this.uiz = small < 520 ? Math.max(0.62, Math.min(1, small / 520)) : 1;
    this.root.style.setProperty('--uiz', this.uiz);
    this.root.style.setProperty('--uiz-panel', Math.min(1, this.uiz * 1.25));
    toggle(this.root, 'o-compact', this.uiz < 1);
    // on a phone the quest list starts folded (until the player opens it once)
    const qt = this.questTracker;
    if (qt && this.uiz < 1 && !qt.collapsed) { let set = null; try { set = localStorage.getItem('zc_quests_min'); } catch (e) { /* ignore */ } if (set === null) { qt.collapsed = true; qt.apply(); } }
    this.hud.layout();
  }

  // ---------------------------------------------------------------- flow
  showMainMenu(page = 'home') {
    this._setState('menu');
    this.menus.showMain(page);
    this._unlockPointer();
  }
  _setState(s) {
    for (const k of ['st-boot', 'st-menu', 'st-play']) this.root.classList.remove(k);
    this.root.classList.add('st-' + s);
  }
  async startNewGame({ difficulty = 'normal', seed = null, format, ngPlus = 0, name = '' } = {}) {
    const g = this.game;
    g.running = false;
    g.setPaused(false);
    if (g.save) g.save.worldId = null;          // a new world: the others stay as they are
    if (seed != null || this._worldUsed) {
      const prog = this.menus.showLoading('Генерация мира…');
      await g.setup({ format, seed: seed ?? ((Math.random() * 1e9) | 0) }, prog);
    }
    // fresh game state (keeps the same object so every system's reference stays valid)
    const fresh = new GameState(g.bus).serialize();
    fresh.seed = g.world?.seed ?? fresh.seed;
    fresh.difficulty = difficulty;
    g.state.deserialize(fresh);
    g.state.difficulty = difficulty;
    if (ngPlus > 0) {
      g.state.ngPlus = ngPlus;
      g.state.addAll({ wood: 300 * ngPlus, stone: 300 * ngPlus, food: 150 * ngPlus, iron: 60 * ngPlus, gold: 100 * ngPlus });
    }
    this.menus.hide();
    g.begin();
    // register the world and write its first save right away
    g.save?.createWorld?.(name, { difficulty, seed: g.world?.seed, format: g.world?.format });
    g.save?.save?.({ toast: false });
  }
  async continueGame(id = null) {
    const g = this.game;
    const prog = this.menus.showLoading('Загрузка мира…');
    const ok = await g.save?.load?.(prog, id);
    if (ok) { this.menus.hide(); this._setState('play'); }
    else { this.menus.showMain(); this.toast('Не удалось загрузить сохранение', 'bad'); }
    return ok;
  }
  quitToMenu(skipSave) {
    const g = this.game;
    const wasOnline = g.net?.active;
    if (wasOnline) g.net.stop();
    if (!skipSave && g.running && !g.gameOver && !g.player?.dead) g.save?.save?.({ toast: false });
    g.running = false;
    g.setPaused(false);
    if (g.mode !== 'explore') g.setMode('explore');
    this.research.close();
    this.command.closeTab(true); this.command.deselect(); this.command.endPlacement();
    this.toasts.clear(); this.dmg.clear(); this.banner.hide();
    this.showMainMenu();
    if (!skipSave && !wasOnline) this.vkAds?.showFullscreen();
  }
  onNewGame() {
    this.research.close();
    this.command.closeTab(true); this.command.deselect(); this.command.endPlacement();
    this.toasts.clear(); this.dmg.clear();
  }
  onBegin(p = {}) {
    const g = this.game;
    this._worldUsed = true;
    g.gameOver = false;
    this._quietUntil = performance.now() + 2500;
    this._setState('play');
    toggle(this.root, 'st-dead', false);
    if (this.menus.current && this.menus.current !== 'pause') this.menus.hide();
    this.layout();
    if (p.loaded) this.banner.show('День ' + g.state.day, 'С возвращением!', 'day', 2400);
    else this.banner.show('День 1', 'Укрепите деревню до заката!', 'day', 3000);
  }
  onMode(mode) {
    toggle(this.root, 'm-command', mode === 'command');
    toggle(this.root, 'm-explore', mode !== 'command');
    this.hud.setMode(mode);
    if (mode === 'command') this._unlockPointer();
  }
  toggleMode() {
    const g = this.game;
    if (!g.running) return;
    this.click();
    g.setMode(g.mode === 'command' ? 'explore' : 'command');
  }

  // ---------------------------------------------------------------- pause / modal
  get modalOpen() { return !!(this.research.open || this.craft.open || this.inventory?.open || this.quests?.open || this.rivals?.open || this.siege?.open || this.chronicle?.open || this.workshop?.open || (this.menus.current && this.menus.current !== 'death') || this.dialogLayer.children.length); }
  /** True when the UI wants all game input (used by Input to ignore clicks/keys). */
  isBlocking() { return this.modalOpen || !this.game.running; }
  requestPause() {
    const g = this.game;
    if (!g.running || g.gameOver || g.paused || this.menus.current) return;
    if (!g.net?.active) g.setPaused(true);
    this.menus.showPause();
    this.game.audio?.play?.('ui_open');
    this._unlockPointer();
  }
  resume() {
    const g = this.game;
    if (this.menus.current === 'pause') this.menus.hide();
    g.setPaused(false);
    if (!g.isTouch && g.mode === 'explore') this._lockPointer();
  }
  openResearch(id) { this._unlockPointer(); this.game.input?.releasePointer?.(); this.research.show(id); }
  onPanelClosed() {}
  _unlockPointer() {
    if (document.pointerLockElement) {
      this._intentionalUnlock = performance.now();
      if (this.game.input) this.game.input._intentionalUnlock = true;      // the input system must not take it for Esc either
      try { document.exitPointerLock(); } catch (e) { /* ignore */ }
    }
  }
  _lockPointer() {
    const g = this.game;
    try {
      if (g.input?.lockPointer) g.input.lockPointer();
      else { const r = g.renderer?.domElement?.requestPointerLock?.(); r?.catch?.(() => {}); }
    } catch (e) { /* ignore */ }
  }
  onLockChange() {
    if (document.pointerLockElement) return;
    if (performance.now() - (this._intentionalUnlock || 0) < 400) return;
    setTimeout(() => {
      const g = this.game;
      if (document.pointerLockElement || g.isTouch || g.mode !== 'explore' || this.modalOpen || g.player?.dead) return;
      this.requestPause();
    }, 120);
  }
  onKey(e) {
    const g = this.game;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (e.code === 'Escape') {
      const dlg = this.dialogLayer.lastElementChild;
      if (dlg) { dlg.dispatchEvent(new MouseEvent('click', { bubbles: true })); e.preventDefault(); return; }
      if (this.research.open) { this.research.close(); e.preventDefault(); return; }
      if (this.craft.open) { this.craft.close(); e.preventDefault(); return; }
      if (this.inventory.open) { this.inventory.close(); e.preventDefault(); return; }
      if (this.quests.open) { this.quests.close(); e.preventDefault(); return; }
      if (this.rivals.open) { this.rivals.close(); e.preventDefault(); return; }
      if (this.siege.open) { this.siege.close(); e.preventDefault(); return; }
      if (this.chronicle.open) { this.chronicle.close(); e.preventDefault(); return; }
      if (this.mechBook.open) { this.mechBook.close(); e.preventDefault(); return; }
      if (this.workshop.open) { this.workshop.close(); e.preventDefault(); return; }
      if (this.rustore.open) { this.rustore.toggle(false); e.preventDefault(); return; }
      if (this.menus.current === 'pause') { this.resume(); e.preventDefault(); return; }
      if (this.menus.current === 'main') { if (this.menus.card?.dataset.page !== 'home') this.menus.page('home'); return; }
      if (this.menus.current) return;
      if (g.mode === 'command' && this.command.closeTop()) { e.preventDefault(); return; }
      if (g.running) { this.requestPause(); e.preventDefault(); }
      return;
    }
    if (e.code === 'KeyI' && g.running && !e.repeat && !this.menus.current) { this.inventory.close(); this.craft.toggle(); e.preventDefault(); return; }
    if (e.code === 'KeyN' && g.running && !e.repeat && !this.menus.current) { this.craft.close(); this.inventory.close(); this.quests.close(); this.rivals.toggle(); e.preventDefault(); return; }
    if (e.code === 'KeyG' && g.running && !e.repeat && !this.menus.current && this.siege.available) { this.craft.close(); this.inventory.close(); this.rivals.close(); this.siege.toggle(); e.preventDefault(); return; }
    if (e.code === 'KeyK' && g.running && !e.repeat && !this.menus.current) { this.craft.close(); this.inventory.close(); this.workshop.toggle(); e.preventDefault(); return; }
    if (e.code === 'KeyH' && g.running && !e.repeat && !this.menus.current) { this.craft.close(); this.inventory.close(); this.mechBook.toggle(); e.preventDefault(); return; }
    if (e.code === 'KeyL' && g.running && !e.repeat && !this.menus.current) { this.craft.close(); this.inventory.close(); this.quests.close(); this.chronicle.toggle(); e.preventDefault(); return; }
    if (e.code === 'KeyJ' && g.running && !e.repeat && !this.menus.current) { this.craft.close(); this.inventory.close(); this.quests.toggle(); e.preventDefault(); return; }
    if (e.code === 'KeyE' && g.running && !e.repeat && !this.menus.current && g.mode === 'explore') { this.craft.close(); this.inventory.toggle(); e.preventDefault(); return; }
    if (e.code === 'KeyP' && g.running && !e.repeat) {
      if (this.menus.current === 'pause') this.resume();
      else if (!this.modalOpen) this.requestPause();
    }
  }

  // ---------------------------------------------------------------- player events
  onHurt(amount) {
    const f = this.hitflash;
    f.style.setProperty('--a', String(clamp((amount || 5) / 30, 0.25, 0.9)));
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  }
  onDeath(source) {
    toggle(this.root, 'st-dead', true);
    this._unlockPointer();
    if (!this.menus.current) this.menus.showDeath(source);
    this.research.close();
    this.craft.close(); this.inventory.close();
  }
  onVictory() {
    const g = this.game;
    if (g.gameOver || !g.running) return;
    g.setPaused(true);
    this._unlockPointer();
    this.research.close(); this.craft.close?.(); this.inventory.close(); this.quests.close(); this.rivals.close(); this.siege.close(); this.chronicle.close(); this.workshop.close();
    this.command.closeTab(true); this.command.deselect();
    this.menus.showVictory();
    g.audio?.play?.('level_up', { volume: 1 });
  }
  continueAfterVictory() {
    this.menus.hide();
    this.game.setPaused(false);
    this.toast('Бесконечный режим: нежить не кончается. Сколько ещё продержится ваша цивилизация?', 'info');
    if (!this.game.isTouch && this.game.mode === 'explore') this._lockPointer();
  }
  onGameOver(reason) {
    const g = this.game;
    g.gameOver = true;
    this._unlockPointer();
    this.research.close();
    this.command.closeTab(true); this.command.deselect();
    this.menus.showGameOver(reason);
    g.audio?.play?.('death');
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    const g = this.game;
    if (!g.running) this.tutorial.update(dt);     // hides its card in the menus
    if (g.running) {
      this.hud.update(dt);
      this.minimap.update(dt);
      if (g.mode === 'command') this.command.update(dt);
      this.research.update(dt);
      this.craft.update(dt);
      this.rivals.update(dt);
      this.tutorial.update(dt);
      this.dmg.update(dt);
      // low-hp vignette
      const p = g.player;
      const r = p && p.maxHp ? p.hp / p.maxHp : 1;
      const target = p?.dead ? 0 : clamp((0.4 - r) / 0.4, 0, 1);
      this._lowHp += (target - this._lowHp) * Math.min(1, dt * 4);
      const op = this._lowHp.toFixed(2);
      if (this._vigOp !== op) { this._vigOp = op; this.vignette.style.opacity = op; }
    }
    this.toasts.update(dt);
    this.menus.updateDeath(dt);
  }
}
