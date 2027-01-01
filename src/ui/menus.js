import { CHUNK } from '../world/World.js';
import { QUALITY, MIN_CHUNKS, MAX_CHUNKS } from '../render/quality.js';
import { browserInvite } from './browserInvite.js';
// Full-screen menus: main menu, new game, settings, how-to-play, pause, death, game over, confirm, loading.
import { h, img, glyph, glyphImg, resourceIcon, itemIcon, clear } from './dom.js';
import { mark } from './fieldIcons.js';
import { CREDITS } from '../audio/library.js';
import { AGES } from '../systems/ages.js';
import { renderWorkshop } from './workshop.js';
import { getGameIconDataUrl } from './rustorePanel.js';
import { hasAndroidLan, hostBridge, initialJoinAddress } from '../net/transport.js';
import { browserInvitation, browserInvitationRelation, browserInvitationRole } from '../net/browserPeer.js';
import { partyReadiness, partyRoleLabel } from '../net/snapState.js';

// Menu symbols use the same line weight and viewbox as the field controls.
const symbols = {
  play: 'M6 4l14 8-14 8Z',
  world: 'M2 19 11 4l5 8 2-3 5 10ZM8 9l3 2 2-2M7 17h8m-4-4v8',
  friends: 'M12 20v-2a5 5 0 0 0-10 0v2M7 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7M15 4a3.5 3.5 0 0 1 0 7m1 2a5 5 0 0 1 6 5v2',
  hammer: 'M13 3h5l4 4-4 4-2-2L5 21l-3-3L14 7l-2-2-5 1Z',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  home: 'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
  gear: 'M3 7h4m4 0h10M3 17h10m4 0h4M9 4v6m6 4v6',
  save: 'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-7h9v7',
  gift: 'M2 8h20v5H2zM4 13v8h16v-8M12 21V8c-2-9-12-5-5 0m5 0c2-9 12-5 5 0',
  gallery: 'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4M16 8h.01',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 5q6 7 0 14',
  display: 'M2 4h20v13H2zM12 17v4m-5 0h10',
  compass: 'M12 1l2 8 8 3-8 2-2 9-2-9-8-2 8-3ZM8 4a9 9 0 0 0-4 4m12-4a9 9 0 0 1 4 4M4 16a9 9 0 0 0 4 4m8 0a9 9 0 0 0 4-4',
};
function symbol(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'zc-mark');
  path.setAttribute('d', symbols[name]);
  svg.append(path);
  return svg;
}
function wordmark() {
  return h('div.zc-logo',
    h('div.zc-logo-title', h('span.l1', 'ZOMBI'), h('span.l2', 'CRAFT')),
    h('div.zc-logo-sub', h('i'), 'Осада нежити', h('i')));
}

const agoText = (t) => { const m = Math.round((Date.now() - (t || 0)) / 60000); if (m < 1) return 'только что'; if (m < 60) return m + ' мин назад'; const hh = Math.round(m / 60); if (hh < 24) return hh + ' ч назад'; const d = Math.round(hh / 24); return d + ' дн назад'; };

const DIFFS = [
  { id: 'easy', name: 'Лёгкая', desc: 'Меньше зомби, больше времени на стройку.', icon: 'shield' },
  { id: 'normal', name: 'Нормальная', desc: 'Задуманный баланс выживания.', icon: 'sword' },
  { id: 'hard', name: 'Сложная', desc: 'Орды сильнее, ошибки дорого стоят.', icon: 'skull' },
];
export const DIFF_NAMES = { easy: 'Лёгкая', normal: 'Нормальная', hard: 'Сложная' };

function seedFrom(str) {
  str = (str || '').trim();
  if (!str) return null;
  if (/^-?\d+$/.test(str)) return Math.abs(parseInt(str, 10)) % 2147483647;
  let hsh = 2166136261;
  for (let i = 0; i < str.length; i++) { hsh ^= str.charCodeAt(i); hsh = Math.imul(hsh, 16777619); }
  return (hsh >>> 0) % 2147483647;
}

export class Menus {
  constructor(ui) {
    this.ui = ui; this.game = ui.game;
    this.root = h('div.zc-menus');
    this.difficulty = 'normal';
    this.seedText = '';
    this.current = null;     // 'main' | 'pause' | 'death' | 'over' | null
    this._deathT = 0;
    this.game.bus.on('net:changed', () => {
      const count = this.root.querySelector('[data-net-players]');
      if (count) count.textContent = String(this.game.net.players?.size || 0);
      const roster = this.root.querySelector('[data-net-roster]');
      if (roster) roster.replaceChildren(...this._partyRows());
    });
  }
  click() { this.game.audio?.play?.('ui_click'); }

  btn(label, onClick, cls = '', icon = null, sub = null) {
    return h('button.zc-btn.ui-i' + (cls ? '.' + cls.split(' ').join('.') : ''), {
      onclick: (e) => { e.stopPropagation(); this.click(); onClick(e); },
    }, icon instanceof Node ? icon : icon ? img(icon, 'zc-ico zc-btn-ico') : label === 'Назад' ? mark('back') : null, h('span.zc-btn-lbl', label, sub ? h('small', sub) : null));
  }

  _screen(cls) {
    clear(this.root);
    const s = h('div.zc-screen.' + cls);
    this.root.appendChild(s);
    requestAnimationFrame(() => s.classList.add('in'));
    return s;
  }
  hide() {
    const s = this.root.firstChild;
    this.current = null;
    if (!s) return;
    s.classList.remove('in'); s.classList.add('out');
    setTimeout(() => { if (s.parentNode === this.root) s.remove(); }, 350);
  }

  // =============================================================== main menu
  showMain(page = 'home') {
    this.current = 'main';
    const s = this._screen('zc-mainmenu');
    this.card = h('div.zc-mm-card.zc-panel.ornate');
    s.append(h('div.zc-mm-vignette'), h('div.zc-mm-inner', wordmark(), this.card),
      h('div.zc-mm-footer', 'Строй · Исследуй · Выживай', h('span', 'v0.1')));
    this.page(page);
  }
  page(p) {
    this.pendingPeer?.close();
    this.pendingPeer = null;
    const c = this.card; if (!c) return;
    clear(c);
    c.dataset.page = p; c.scrollTop = 0;
    this.root.firstChild?.classList.toggle('subpage', p !== 'home');
    c.classList.remove('page-in'); void c.offsetWidth; c.classList.add('page-in');
    if (p === 'home') this._home(c);
    else if (p === 'new') this._newGame(c);
    else if (p === 'worlds') this._worlds(c);
    else if (p === 'net') this._net(c);
    else if (p === 'net-host') this._netHost(c);
    else if (p === 'net-new') this._newGame(c, true);
    else if (p === 'workshop') this._workshop(c);
    else if (p === 'settings') this._settings(c, () => this.page('home'));
    else if (p === 'help') this._help(c, () => this.page('home'));
  }
  _home(c) {
    const save = this.game.save;
    const last = save?.lastWorld?.();
    const n = save?.worlds?.().length || 0;
    const list = h('nav.zc-mm-buttons', { 'aria-label': 'Главное меню' });
    if (last) list.append(this.btn('Продолжить', () => this.ui.continueGame(last.id), 'primary big', symbol('play'), `«${last.name}» · день ${last.day}`));
    if (n) list.append(this.btn('Мои миры', () => this.page('worlds'), '', symbol('home'), `${n} ${n === 1 ? 'мир' : n < 5 ? 'мира' : 'миров'}`));
    list.append(
      this.btn('Новый мир', () => this.page('new'), last ? '' : 'primary big', symbol('world')),
      this.btn('Сетевая игра', () => this.page('net'), '', symbol('friends')),
      this.btn('Мастерская', () => this.page('workshop'), '', symbol('hammer')),
      this.btn('Настройки', () => this.page('settings'), '', symbol('gear')),
      this.btn('Как играть', () => this.page('help'), '', symbol('book')),
    );
    const crest = h('img.zc-logo-crest', { src: getGameIconDataUrl(), alt: '', title: 'Открыть витрину RuStore и иконку' });
    c.append(list, this.btn('Витрина RuStore', () => this.ui.rustore?.toggle(true), 'small ghost zc-store-link', crest));
  }
  /** Saved worlds, like Minecraft: play, rename or delete any of them. */
  _worlds(c) {
    const save = this.game.save;
    c.append(h('h2.zc-h', 'Мои миры'));
    const list = h('div.zc-worlds');
    const render = () => {
      clear(list);
      const ws = save.worlds();
      if (!ws.length) list.append(h('div.zc-note', 'Пока нет ни одного мира.'));
      for (const w of ws) {
        const age = AGES[w.age | 0];
        const name = h('b.zc-world-name', w.name);
        const row = h('div.zc-world',
          h('div.zc-world-info', name,
            h('small', `День ${w.day || 1} · `, h('span', { style: 'color:' + (age?.color || '#ccc') }, age?.name || ''), ` · ${DIFF_NAMES[w.difficulty] || ''} · волн ${w.waves || 0}`),
            h('small.zc-world-time', 'Играли: ' + agoText(w.savedAt))),
          h('div.zc-world-btns',
            this.btn('Играть', () => this.ui.continueGame(w.id), 'primary small', glyph('play')),
            this.btn('', () => {
              const inp = h('input.zc-input', { type: 'text', value: w.name, maxlength: 32 });
              inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { save.renameWorld(w.id, inp.value); render(); } });
              inp.addEventListener('blur', () => { save.renameWorld(w.id, inp.value); render(); });
              name.replaceWith(inp); inp.focus(); inp.select();
            }, 'ghost small icon', glyph('hammer')),
            this.btn('', () => this.ui.confirm('Удалить мир?', `«${w.name}» будет удалён навсегда.`, 'Удалить', async () => { await save.deleteWorld(w.id); if (!save.worlds().length) this.page('home'); else render(); }), 'ghost small icon danger', glyph('skull'))));
        list.append(row);
      }
    };
    render();
    list.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    c.append(list, h('div.zc-row.end',
      this.btn('Назад', () => this.page('home'), 'ghost'),
      this.btn('Новый мир', () => this.page('new'), 'primary', glyph('sword'))));
  }
  /** Workshop: blueprints and world codes to share with friends; a world code starts that world here. */
  _workshop(c) {
    c.append(h('h2.zc-h', 'Мастерская'));
    const box = h('div.zc-rv-body.zc-ws-menu');
    box.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    renderWorkshop(box, this.ui, { inMenu: true, onNewWorld: (s) => this.ui.confirm('Создать мир?', `«${s.name || 'Мир друга'}», зерно ${s.seed}`, 'Создать', () => this.ui.startNewGame({ difficulty: this.difficulty, seed: s.seed, format: s.format, name: s.name })) });
    c.append(box, h('div.zc-row.end', this.btn('Назад', () => this.page('home'), 'ghost')));
  }
  /** Join a friend or open one of your own worlds for LAN play. */
  _net(c) {
    const invitation = browserInvitation(location.href);
    c.append(h('h2.zc-h', 'Сетевая игра'));
    let addr = '', name = '';
    try { addr = localStorage.getItem('zc_net_addr') || ''; name = localStorage.getItem('zc_net_name') || ''; } catch (e) { /* ignore */ }
    addr = initialJoinAddress(location, addr);
    const addrIn = h('input.zc-input', { type: 'url', inputmode: 'url', autocapitalize: 'none', spellcheck: false, placeholder: '192.168.1.5:27015', value: addr, maxlength: 255 });
    const nameIn = h('input.zc-input', { type: 'text', placeholder: 'Игрок', value: name, maxlength: 20 });
    for (const el of [addrIn, nameIn]) el.addEventListener('keydown', (e) => e.stopPropagation());
    const err = h('div.zc-note.warn', { role: 'status' });
    const discovered = h('div.zc-mm-buttons');
    const findWorlds = hostBridge()?.findWorlds;
    let scanning = false;
    const scan = async () => {
      if (scanning) return;
      scanning = true;
      clear(discovered).append(h('div.zc-note', 'Ищем открытые миры…'));
      try {
        const { worlds } = await findWorlds();
        clear(discovered).append(...(worlds.length ? worlds.map(({ address, name: worldName }) =>
          this.btn(worldName, () => { addrIn.value = address; go(); }, 'small', glyph('play'), address))
          : [h('div.zc-note', 'Миры не найдены. Можно ввести адрес друга вручную.')]));
      } catch {
        clear(discovered).append(h('div.zc-note', 'Поиск недоступен. Введите адрес друга вручную.'));
      } finally {
        scanning = false;
      }
    };
    // the side to play: a hero of the host's village, or against it (siege mode)
    let role = 'hero', relation = 'neutral', joining = false;
    try {
      role = browserInvitationRole(location.href) || localStorage.getItem('zc_net_role') || 'hero';
      relation = invitation ? browserInvitationRelation(location.href) : 'neutral';
    } catch (e) { /* ignore */ }
    const SIDES = [['hero', 'Деревня хозяина', 'Правите деревней вместе с хозяином: общие здания, жители и исследования'], ['rival', 'Своя деревня', 'Выбираете одну из деревень мира и правите ею сами: стройка, ратуша, исследования, эпохи, войско, войны и союзы с другими игроками. Ночью мёртвые идут и на вас'], ['horde', 'Повелитель нежити', 'Поднимаете мёртвых и штурмуете деревню хозяина']];
    const roleHint = h('div.zc-note');
    const roleRow = h('div.zc-cats');
    if (!SIDES.some(([id]) => id === role)) role = 'hero';
    const paint = () => { for (const b of roleRow.children) b.classList.toggle('sel', b.dataset.role === role); roleHint.textContent = SIDES.find(x => x[0] === role)[2]; };
    for (const [id, label] of SIDES) roleRow.append(h('button.zc-chipbtn.ui-i', { 'data-role': id, onclick: () => { role = id; this.game.audio?.play?.('ui_click'); paint(); } }, label));
    paint();
    const fail = (reason) => { this.showMain('net'); setTimeout(() => { const e2 = this.card?.querySelector('.zc-note.warn'); if (e2) e2.textContent = reason; }, 0); };
    const enter = async (a, n, town = null) => {
      if (this.pendingPeer && this.pendingPeer !== a) this.pendingPeer.close();
      this.pendingPeer = null;
      const prog = this.showLoading('Подключение…');
      try {
        const r = await this.game.net.join(a, n, prog, role, town, relation);
        if (r.ok) { this.hide(); this.ui._setState?.('play'); }
        else fail(r.reason);
      } catch (error) {
        this.game.net.stop();
        console.error('LAN join:', error);
        fail('Не удалось загрузить мир. Проверьте, что у игроков одна версия игры.');
      }
    };
    const go = async (peer) => {
      if (joining) return;
      joining = true;
      const a = peer || addrIn.value.trim(), n = nameIn.value.trim() || 'Игрок';
      try { if (!peer) localStorage.setItem('zc_net_addr', a); localStorage.setItem('zc_net_name', n); localStorage.setItem('zc_net_role', role); } catch (e) { /* ignore */ }
      if (role !== 'rival') { enter(a, n); return; }
      // your own village: ask the host which ones are free, and pick
      err.textContent = 'Спрашиваем хозяина, какие деревни свободны…';
      const L = await this.game.net.lobby(a);
      joining = false;
      if (!c.isConnected || c.dataset.page !== 'net') return;
      if (!L.ok) { err.textContent = L.reason; return; }
      if (!L.towns.length) { peer?.close(); err.textContent = 'В мире хозяина нет других деревень (они есть только в больших мирах)'; return; }
      clear(c);
      c.append(h('h2.zc-h', 'Выберите деревню'),
        h('p.zc-note', `В игре: хозяин${L.players.length ? ', ' + L.players.join(', ') : ''}. Чем ближе деревня к хозяину, тем раньше вы встретитесь.`),
        ...L.towns.map(t => h('button.zc-btn.ui-i' + (t.free ? '' : '.off'), { style: `border-left:6px solid ${t.color}`, disabled: !t.free, onclick: () => enter(a, n, t.i) },
          h('span', h('b', `«${t.name}»`), h('small', ` — ${t.age} · жителей ${t.pop} · войско ${t.army} · ${t.dist} блоков от хозяина${t.taken ? ` · правит ${t.taken}` : t.free ? '' : ' · под чужой властью'}`)))),
        h('div.zc-row.end', this.btn('Назад', () => this.page('net'), 'ghost')));
    };
    if (invitation) {
      const invitedSide = relation === 'ally'
        ? ['rival', 'Союзная деревня', 'Выберите свободную деревню: после подключения она сразу вступит в союз и общий клан с деревней хозяина.']
        : SIDES.find(([id]) => id === role) || SIDES[0];
      const dismissInvitation = () => {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
        this.page('net');
      };
      c.append(
        h('p.zc-note', role === 'rival'
          ? relation === 'ally'
            ? 'Друг приглашает вас возглавить союзную деревню в его мире.'
            : 'Друг приглашает вас выбрать собственную деревню в его мире.'
          : 'Друг приглашает вас вместе управлять его деревней.'),
        h('label.zc-field', h('span.zc-field-lbl', 'Ваше имя'), nameIn),
        h('div.zc-field',
          h('span.zc-field-lbl', 'Ваша роль в этой партии'),
          h('div.zc-rv-town', h('b', invitedSide[1]), h('div.zc-note', invitedSide[2]))),
        browserInvite(this, null, go, invitation),
        h('div.zc-row.end', this.btn('Другой способ подключения', dismissInvitation, 'ghost')));
      return;
    }
    c.append(...[
      h('p.zc-note', 'Подключите устройства к одной сети Wi-Fi или точке доступа. В браузере обменяйтесь кодами ниже. Для игры через LAN-сервер используйте адрес мира.'),
      (hostBridge()?.startLan || window.RTCPeerConnection) ? this.btn('Открыть свой мир', () => this.page('net-host'), 'big', glyph('flag')) : null,
      findWorlds ? this.btn('Найти миры по Wi-Fi', scan, '', glyph('flag')) : null,
      discovered,
      h('label.zc-field', h('span.zc-field-lbl', 'Ваше имя'), nameIn),
      h('label.zc-field', h('span.zc-field-lbl', 'Адрес мира'), addrIn),
      h('div.zc-field', h('span.zc-field-lbl', 'За кого играть'), roleRow, roleHint),
      err,
      h('div.zc-row.end', this.btn('Назад', () => this.page('home'), 'ghost'), this.btn('Подключиться', () => go(), 'primary', glyph('play'))),
      !hostBridge()?.startLan && window.RTCPeerConnection ? browserInvite(this, null, go, invitation) : null].filter(Boolean));
    for (const input of [addrIn, nameIn]) input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); go(); }
    });
  }

  _netHost(c) {
    c.append(h('h2.zc-h', 'Открыть мир для друзей'));
    for (const world of this.game.save?.worlds?.() || []) {
      c.append(this.btn(world.name, async () => {
        if (await this.ui.continueGame(world.id)) await this._openForFriends();
      }, 'big', glyph('home'), `День ${world.day || 1}`));
    }
    c.append(h('div.zc-row.end',
      this.btn('Назад', () => this.page('net'), 'ghost'),
      this.btn('Новый мир', () => this.page('net-new'), 'primary', glyph('play'))));
  }

  async _openForFriends() {
    const result = await this.game.net.host();
    if (!result.ok) {
      this.ui.toast(result.reason, 'bad');
      return;
    }
    if (!this.game.running) return;
    this.game.setPaused(false);
    this.ui._unlockPointer();
    this.showPause();
  }

  _newGame(c, forNetwork = false) {
    c.append(h('h2.zc-h', 'Новый мир'));
    const nameIn = h('input.zc-input', { type: 'text', placeholder: 'Мир ' + ((this.game.save?.worlds?.().length || 0) + 1), maxlength: 32, value: '', oninput: (e) => { this.worldName = e.target.value; } });
    nameIn.addEventListener('keydown', (e) => e.stopPropagation());
    this.worldName = '';
    c.append(h('label.zc-field', h('span.zc-field-lbl', 'Название мира'), nameIn));
    const cards = h('div.zc-diffs');
    const render = () => { for (const el of cards.children) el.classList.toggle('sel', el.dataset.id === this.difficulty); };
    for (const d of DIFFS) {
      cards.append(h('button.zc-diff.ui-i', { 'data-id': d.id, onclick: () => { this.click(); this.difficulty = d.id; render(); } },
        img(glyph(d.icon), 'zc-ico zc-diff-ico'), h('b', d.name), h('span', d.desc)));
    }
    render();
    const seed = h('input.zc-input', { type: 'text', placeholder: 'Случайный', maxlength: 24, value: this.seedText, oninput: (e) => { this.seedText = e.target.value; } });
    seed.addEventListener('keydown', (e) => e.stopPropagation());
    c.append(h('div.zc-field-lbl', 'Сложность'), cards,
      h('label.zc-field', h('span.zc-field-lbl', 'Зерно мира (необязательно)'), seed));
    c.append(h('div.zc-note', 'Все миры сохраняются отдельно — старые никуда не денутся.'));
    c.append(h('div.zc-row.end',
      this.btn('Назад', () => this.page(forNetwork ? 'net-host' : 'home'), 'ghost'),
      this.btn(forNetwork ? 'Создать и открыть мир' : 'Создать мир', async () => {
        await this.ui.startNewGame({ difficulty: this.difficulty, seed: seedFrom(this.seedText), name: this.worldName });
        if (forNetwork) await this._openForFriends();
      }, 'primary', glyph('play'))));
  }

  _settings(c, back) {
    const g = this.game, ui = this.ui;
    c.append(h('header.zc-mm-head', h('h2.zc-h', 'Настройки'), this.btn('Назад', back, 'ghost small')));
    // quality
    const q = h('div.zc-seg.zc-quality');
    const note = h('div.zc-note');
    const renderQ = () => {
      updateDistance();
      note.textContent = g.quality === 'ultraHigh'
        ? 'Для мощных ПК. Скруглённые рёбра блоков, детальные кроны до 128 блоков, сглаживание и горизонт до 8 192 блоков.'
        : g.quality === 'ultra'
          ? 'Горизонт до 6 144 блоков в ясную погоду. Скруглённые рёбра блоков, рельефные текстуры, отражения воды и объёмный свет.'
          : 'Ползунок меняет радиус полной загрузки блоков. Авто подбирает его по качеству графики.';
      for (const b of q.children) {
        const selected = b.dataset.q === g.quality;
        b.classList.toggle('sel', selected);
        b.setAttribute('aria-pressed', String(selected));
      }
    };
    for (const [id, { label }] of Object.entries(QUALITY)) q.append(h('button.ui-i', { 'data-q': id, onclick: () => { this.click(); ui.setQuality(id); renderQ(); } }, label));
    const slider = (label, value, min, max, step, onInput, fmt = (v) => Math.round(v * 100) + '%') => {
      const out = h('span.zc-slider-val', fmt(value));
      const inp = h('input.zc-range', { type: 'range', min, max, step, value, oninput: (e) => { const v = parseFloat(e.target.value); out.textContent = fmt(v); onInput(v); } });
      const fillUpd = () => inp.style.setProperty('--p', ((inp.value - min) / (max - min) * 100) + '%');
      inp.addEventListener('input', fillUpd); fillUpd();
      return h('label.zc-slider', h('span.zc-slider-lbl', label), inp, out);
    };
    const rangeLabel = n => n + (n === 4 ? ' чанка' : ' чанков') + ' · ' + (n * CHUNK) + ' блоков';
    const distance = slider('Дальность прорисовки', g.renderer.chunks, MIN_CHUNKS, MAX_CHUNKS, 1, n => {
      ui.settings.viewChunks = n;
      ui.saveSettings();
      updateDistance();
    }, rangeLabel);
    const auto = h('button.zc-auto.ui-i', { type: 'button', onclick: () => {
      this.click();
      ui.settings.viewChunks = 0;
      ui.saveSettings();
      updateDistance();
    } }, 'Авто');
    const updateDistance = () => {
      const n = g.renderer.chunks;
      const input = distance.querySelector('input');
      input.value = n;
      input.style.setProperty('--p', (n - MIN_CHUNKS) / (MAX_CHUNKS - MIN_CHUNKS) * 100 + '%');
      distance.querySelector('.zc-slider-val').textContent = rangeLabel(n);
      auto.setAttribute('aria-pressed', String(!ui.settings.viewChunks));
    };
    renderQ();
    const vol = g.audio?.volumes || { master: 1, music: 0.6, sfx: 1 };
    const capSeg = h('div.zc-seg');
    const renderCap = () => { for (const b of capSeg.children) b.classList.toggle('sel', +b.dataset.c === (ui.settings.fpsCap || 0)); };
    for (const [cv, name] of [[30, '30'], [60, '60'], [0, 'Без ограничения']]) capSeg.append(h('button.ui-i', { 'data-c': cv, onclick: () => { this.click(); ui.settings.fpsCap = cv; ui.saveSettings(); renderCap(); } }, name));
    renderCap();
    const adaptive = h('button.zc-toggle.ui-i' + (ui.settings.autoResolution ? '.on' : ''), {
      'aria-label': 'Авторазрешение', 'aria-pressed': String(ui.settings.autoResolution),
      onclick: () => {
        this.click();
        const on = ui.settings.autoResolution = !ui.settings.autoResolution;
        adaptive.classList.toggle('on', on);
        adaptive.setAttribute('aria-pressed', String(on));
        g._fps = null;
        if (!on) { g.renderer.renderScale = 1; g.renderer.resize(); }
        ui.saveSettings();
      },
    }, h('i'));
    const fpsT = h('button.zc-toggle.ui-i' + (ui.settings.showFps ? '.on' : ''), {
      'aria-label': 'Показывать FPS', 'aria-pressed': String(!!ui.settings.showFps),
      onclick: () => {
        this.click();
        const on = ui.settings.showFps = !ui.settings.showFps;
        fpsT.classList.toggle('on', on); fpsT.setAttribute('aria-pressed', String(on));
        ui.saveSettings();
      },
    }, h('i'));
    const group = (icon, title, ...items) => h('section.zc-options', h('h3', symbol(icon), title), ...items);
    c.append(h('div.zc-options-grid',
      group('display', 'Качество графики', q, note,
        h('div.zc-view-range', distance, auto),
        h('div.zc-slider', h('span.zc-slider-lbl', 'Авторазрешение'), adaptive),
        slider('Насыщенность', ui.settings.saturation, .8, 2.4, .05, v => { ui.settings.saturation = v; ui.saveSettings(); })),
      h('div',
        group('gear', 'Управление',
          slider('Чувствительность', ui.settings.sensitivity, 0.2, 3, 0.05, v => { ui.settings.sensitivity = v; ui.saveSettings(); }, v => v.toFixed(2) + '×')),
        group('sound', 'Звук',
          slider('Общая громкость', vol.master, 0, 1, 0.01, v => g.audio?.setMasterVolume?.(v)),
          slider('Музыка', vol.music, 0, 1, 0.01, v => g.audio?.setMusicVolume?.(v)),
          slider('Эффекты', vol.sfx, 0, 1, 0.01, v => g.audio?.setSfxVolume?.(v)))),
      group('compass', 'Ограничение кадров', capSeg,
        h('div.zc-slider', h('span.zc-slider-lbl', 'Показывать FPS'), fpsT),
        h('div.zc-note', 'При 30 кадрах в секунду телефон меньше греется и дольше держит заряд.')),
    ));
  }

  _help(c, back) {
    c.append(h('h2.zc-h', 'Как играть'));
    const tabs = h('div.zc-seg.tabs');
    const body = h('div.zc-help-body');
    const pages = {
      goal: () => [
        h('p', 'Днём добывайте ресурсы, стройте деревню и распределяйте жителей по работам. С наступлением ночи с краёв карты приходят волны зомби — каждая следующая сильнее.'),
        h('p', 'Защищайте ', h('b', 'ратушу'), ' и жителей. Если ратуша падёт — игра окончена.'),
        h('p', 'Постройте ', h('b', 'лабораторию'), ' и назначьте учёных: исследования открывают рецепты оружия, огнестрела, магии и укрепления. Сами предметы создаются в меню ', h('b', '«Крафт»'), '.'),
        h('p', h('b', 'Железо и уголь: '), 'добывайте руду киркой (рудные валуны лежат вокруг деревни, много руды в горах и пещерах) или постройте ', h('b', 'шахту'), '. Руду переплавляйте в печи: «Крафт» → «Переплавка». Нет угля — пережгите дерево в древесный уголь.'),
        h('p', h('b', 'Задания: '), 'справа под часами — текущие задания с прогрессом. Они ведут по порядку: что строить, сколько и кого назначить, что исследовать. Все задания всех эпох — в «Журнале» (клавиша J).'),
        h('p', h('b', 'Строители: '), 'первые двое бесплатные, каждый следующий нанимается всё дороже. ', h('b', 'Дом строителя'), ' даёт +2 места и ускоряет стройку.'),
        h('ul.zc-tips',
          h('li', img(resourceIcon('wood')), 'Лесорубы, фермеры и шахтёры приносят ресурсы в общий склад.'),
          h('li', img(resourceIcon('population')), 'Дома увеличивают лимит населения — приходят новые жители.'),
          h('li', img(glyph('shield')), 'С самого начала ратушу охраняют 2 стражника, а лучники на её башне стреляют по нежити. Стены, вышки и казармы усиливают оборону.'),
          h('li', img(resourceIcon('food')), 'Новые жители приходят, только если есть запас еды и свободная работа. Стражники бьются мечом и щитом (щит гасит удары спереди), с «Стрельбой из лука» стреляют издали, раненые отступают к ратуше лечиться.'),
          h('li', img(glyph('moon')), 'Ночью жители прячутся. Будьте рядом с деревней к закату!')),
      ],
      pc: () => [keys([
        ['W A S D', 'Движение'], ['Пробел', 'Прыжок'], ['Shift', 'Бег'], ['Мышь', 'Обзор'],
        ['ЛКМ', 'Атака / добыча блока'], ['ПКМ', 'Поставить блок / особое действие'], ['1–9, колесо', 'Выбор предмета'],
        ['V', 'Вид от 1-го / 3-го лица'], ['Tab', 'Режим командования'], ['I', 'Крафт и переплавка'], ['E', 'Инвентарь: оружие в ячейки'], ['J', 'Журнал заданий'], ['L', 'Летопись и достижения'], ['K', 'Мастерская: чертежи и миры'], ['N', 'Соседние деревни'], ['ПКМ по верстаку / печи', 'Открыть крафт'], ['Esc / P', 'Пауза'],
      ])],
      credits: () => [h('p', 'Спасибо авторам свободной музыки и звуков:'), h('ul.zc-tips', CREDITS.map(t => h('li', t)))],
      touch: () => [keys([
        ['Джойстик слева', 'Движение'], ['Свайп справа', 'Обзор'], ['Кнопки справа', 'Атака, прыжок, действие'],
        ['Касание слота', 'Выбор предмета'], ['Кнопка «Командовать»', 'Вид сверху на деревню'], ['Кнопка «Крафт»', 'Создание предметов и переплавка'], ['Кнопка «действие» на верстаке / печи', 'Открыть крафт'], ['❚❚ вверху', 'Пауза'],
      ])],
      command: () => [
        h('p', 'В режиме командования камера смотрит на деревню сверху, как в стратегии.'),
        keys([
          ['Перетаскивание', 'Сдвиг камеры'], ['Щипок / колесо', 'Масштаб'], ['Два пальца / Q E', 'Поворот'],
          ['Строить', 'Выберите здание и коснитесь земли'], ['Жители', 'Назначение на работы'], ['Касание здания', 'Информация и рабочие места'],
        ]),
      ],
    };
    const names = [['goal', 'Цель'], ['pc', 'ПК'], ['touch', 'Телефон'], ['command', 'Деревня'], ['credits', 'Авторы']];
    const show = (id) => { clear(body).append(...pages[id]()); for (const b of tabs.children) b.classList.toggle('sel', b.dataset.id === id); };
    for (const [id, n] of names) tabs.append(h('button.ui-i', { 'data-id': id, onclick: () => { this.click(); show(id); } }, n));
    c.append(tabs, body, h('div.zc-row.end', this.btn('Назад', back, 'ghost')));
    show('goal');
    function keys(rows) { return h('div.zc-keys', rows.map(([k, v]) => h('div.zc-keyrow', h('kbd', k), h('span', v)))); }
  }

  // =============================================================== pause
  showPause() {
    this.current = 'pause';
    const s = this._screen('zc-pause');
    this.card = h('div.zc-mm-card.zc-panel.ornate.pause-card');
    s.append(this.card);
    this._pausePage('home');
  }
  _pausePage(p) {
    const c = this.card; clear(c); c.dataset.page = p; c.scrollTop = 0;
    c.classList.remove('page-in'); void c.offsetWidth; c.classList.add('page-in');
    if (p === 'settings') return this._settings(c, () => this._pausePage('home'));
    if (p === 'help') return this._help(c, () => this._pausePage('home'));
    const st = this.game.state;
    c.append(h('h2.zc-h', 'Пауза'),
      h('div.zc-pause-stats', h('span', img(glyph('sun')), 'День ', h('b', st.day)), h('span', img(glyph('skull')), 'Убито ', h('b', st.stats.kills || 0)),
        h('span', img(glyph('flag')), 'Волн ', h('b', st.stats.wavesSurvived || 0))),
      h('div.zc-mm-buttons',
        this.btn('Продолжить', () => this.ui.resume(), 'primary big', symbol('play')),
        this.game.net?.isClient ? null : this.btn('Сохранить игру', () => { if (this.game.save?.save?.({ toast: true })) this._pausePage('home'); }, '', symbol('save')),
        this._netButton(),
        this.btn('Настройки', () => this._pausePage('settings'), '', symbol('gear')),
        this.btn('Как играть', () => this._pausePage('help'), '', symbol('book')),
        this.btn('Бонус за видео', () => this.ui.vkAds?.claimSupplyDropBonus(), '', symbol('gift'), 'Золото, кристаллы, ресурсы и HP'),
        this.btn('Витрина RuStore', () => this.ui.rustore?.toggle(true), '', symbol('gallery'), 'Иконка и 5 HD-скриншотов'),
        this.btn('Пройти обучение заново', () => { this.ui.resume(); this.ui.tutorial?.restart(); }, 'ghost', symbol('compass')),
        this.btn('Главное меню', () => this.ui.confirm('Выйти в меню?', 'Прогресс будет сохранён.', 'Выйти', () => this.ui.quitToMenu()), 'ghost', symbol('home')),
      ));
  }

  /** Pause menu: open the world to the network / show who and where to connect / close it. */
  _netButton() {
    const net = this.game.net;
    if (!net) return null;
    if (net.isClient) {
      const readiness = partyReadiness(net.partyRoster?.() || []);
      return h('div.zc-net-box',
      h('div', h('b', 'Совместная партия'), ' · подключены ', h('span', { 'data-net-players': '' }, `${readiness.connected}/${readiness.total}`)),
      readiness.ready ? h('div.zc-note', 'Все участники подключены — можно вместе развивать деревни и отражать волну.') : h('div.zc-note', 'Ждём подключения участника. Не закрывайте вкладку хозяина мира.'),
      h('div.zc-net-roster', { 'data-net-roster': '' }, this._partyRows()));
    }
    const rosterBox = h('div.zc-net-roster', { 'data-net-roster': '' }, this._partyRows());
    if (net.isHost) {
      const n = net.players?.size || 0;
      const addresses = net.addresses || [];
      const share = hostBridge()?.shareAddress;
      const readiness = partyReadiness(net.partyRoster?.() || []);
      return h('div.zc-net-box',
        h('div', h('b', 'Мир открыт для сети'), ' · подключены ', h('span', { 'data-net-players': '' }, `${readiness.connected}/${readiness.total}`)),
        h('div.zc-note', readiness.total > 1 ? 'Все подключённые игроки могут начинать первую совместную партию.' : 'Отправьте приглашение другу — он появится здесь вместе со своей деревней или ролью.'),
        rosterBox,
        net.ws?.invite ? null : h('div.zc-note', 'Друзья вводят этот адрес в меню «Сетевая игра». Держите игру открытой на устройстве хозяина.'),
        ...addresses.map(address => h('div.zc-row',
          h('b', address),
          share ? this.btn('Поделиться', async () => {
            try { await share(address); } catch (error) { this.ui.toast(error.message, 'warn'); }
          }, 'ghost small') : null)),
        net.ws?.invite ? browserInvite(this, net.ws) : !addresses.length ? h('div.zc-note', 'Укажите друзьям IP устройства хозяина и порт 27015.') : null,
        !hasAndroidLan() && addresses.length
          ? h('div.zc-note', 'Игра в браузере: ', ...addresses.map(address => h('b', ' http://' + address + ' ')))
          : null,
        this.btn('Закрыть сеть', () => { net.stop(); this.game.setPaused(true); this._pausePage('home'); }, 'ghost small', glyph('close')));
    }
    return this.btn('Открыть мир для сети', () => this._openForFriends(), '', symbol('friends'));
  }

  _partyRows() {
    return (this.game.net?.partyRoster?.() || []).map(p => h('div.zc-net-player',
      h('span.zc-net-dot' + (p.connected ? '.on' : ''), { 'aria-hidden': 'true' }),
      h('b', p.name),
      h('small', partyRoleLabel(p.role) + (p.town ? ` · ${p.town}` : ''),
        p.clan ? h('span', ` · ${p.clan}`) : null,
        p.doctrine ? h('span', ` · ${p.doctrine}`) : null,
        p.goalProgress != null ? h('span', ` · цель ${p.goalProgress}%`) : null,
        p.goal ? h('span', ` — ${p.goal}`) : null)));
  }

  // =============================================================== death
  showDeath(src) {
    this.current = 'death';
    const s = this._screen('zc-death');
    this._deathT = this.game.player?.respawnTimer ?? this.game.player?.respawnIn ?? 5;
    this.deathCount = h('b', Math.ceil(this._deathT));
    s.append(h('div.zc-death-inner',
      symbol('compass'), h('div.zc-death-title', 'Вы погибли'),
      h('div.zc-death-sub', src ? 'Вас одолела нежить' : 'Деревня ждёт своего героя'),
      h('div.zc-death-timer', 'Автовозрождение у ратуши через ', this.deathCount, ' сек'),
      h('div.zc-mm-buttons',
        this.btn(this.ui.vkAds?.browserReward ? 'Воскреснуть на месте · видео 12 с' : 'Воскреснуть на месте + 100 золота (Видео)', () => this.ui.vkAds?.claimInstantRevive({ atVillage: false }), 'primary big', glyph('bolt'), '+100 золота и 40 кристаллов за полный просмотр'),
        this.btn('Воскреснуть у ратуши', () => this.ui.vkAds?.respawnAtVillageFree(), 'big', symbol('home'))
      )));
  }
  updateDeath(dt) {
    if (this.current !== 'death') return;
    const p = this.game.player;
    const t = p?.respawnTimer ?? p?.respawnIn;
    this._deathT = typeof t === 'number' ? t : Math.max(0, this._deathT - dt);
    const n = String(Math.max(0, Math.ceil(this._deathT)));
    if (this.deathCount.textContent !== n) this.deathCount.textContent = n;
    if (this._deathT <= 0 && p?.dead && !this.game.paused) {
      this.ui.vkAds?.respawnAtVillageFree();
    }
  }

  // =============================================================== game over
  showGameOver(reason) {
    this.current = 'over';
    const st = this.game.state, s = this._screen('zc-gameover');
    const stat = (icon, label, v) => h('div.zc-stat', img(icon), h('span', label), h('b', String(v ?? 0)));
    const card = h('div.zc-mm-card.zc-panel.ornate.over-card',
      h('div.zc-over-title', 'Деревня пала'),
      h('div.zc-over-reason', reason || 'Ратуша разрушена ордами нежити.'),
      h('div.zc-stats',
        stat(glyph('sun'), 'Дней прожито', st.day),
        stat(glyph('flag'), 'Волн отбито', st.stats.wavesSurvived),
        stat(glyph('skull'), 'Убито зомби', st.stats.kills),
        stat(itemIcon('pickaxe_stone'), 'Добыто блоков', st.stats.blocksMined),
        stat(glyph('hammer'), 'Поставлено блоков', st.stats.blocksPlaced),
        stat(resourceIcon('population'), 'Погибло жителей', st.stats.villagersLost)),
      h('div', { style: 'margin:14px 0 8px;display:flex;justify-content:center;' },
        this.btn('Восстановить ратушу и деревню (Видео)', () => this.ui.vkAds?.claimVillageRevive(), 'primary big', glyph('bolt'), '+150 золота и полное HP ратуши')
      ),
      h('div.zc-row.center',
        this.btn('Новая игра', () => { this.showMain('new'); }, 'big', glyph('sword')),
        this.btn('Главное меню', () => this.ui.quitToMenu(true), 'ghost', glyph('home'))));
    s.append(card);
  }

  showVictory() {
    this.current = 'victory';
    const g = this.game, st = g.state, s = this._screen('zc-gameover.zc-victory');
    const stat = (icon, label, v) => h('div.zc-stat', img(icon), h('span', label), h('b', String(v ?? 0)));
    const ng = (st.ngPlus | 0) + 1;
    const card = h('div.zc-mm-card.zc-panel.ornate.over-card.win',
      h('div.zc-over-title', 'Сингулярность достигнута'),
      h('div.zc-over-reason', 'От каменного топора до разума, вышедшего за пределы плоти. Нано-чума отбита — будущее принадлежит вашей цивилизации.'),
      h('div.zc-stats',
        stat(glyph('sun'), 'Дней прожито', st.day),
        stat(glyph('flag'), 'Волн отбито', st.stats.wavesSurvived),
        stat(glyph('skull'), 'Убито зомби', st.stats.kills),
        stat(glyph('hammer'), 'Зданий', (g.village?.buildings || []).filter(b => b.state === 'complete').length),
        stat(resourceIcon('population'), 'Жителей', (g.village?.villagers || []).filter(v => !v.dead).length),
        stat(glyph('star'), 'Новая игра+', st.ngPlus | 0)),
      h('div.zc-row.center',
        this.btn('Играть дальше', () => this.ui.continueAfterVictory(), 'primary big', glyph('play')),
        this.btn('Новая игра+ ' + ng, () => this.ui.startNewGame({ difficulty: st.difficulty, ngPlus: ng, name: (this.game.save?.lastWorld?.()?.name || 'Мир').replace(/ \+\d+$/, '') + ' +' + ng }), 'ghost', glyph('sword'))),
      h('div.zc-note', 'Новая игра+: новый мир, больше стартовых ресурсов, но нежить на 25% крепче за каждый цикл.'));
    s.append(card);
  }

  // =============================================================== loading
  showLoading(text = 'Загрузка…') {
    this.current = 'loading';
    const s = this._screen('zc-loading');
    this.loadBar = h('div.zc-load-fill');
    this.loadLbl = h('div.zc-load-lbl', { role: 'status' }, text);
    const value = h('span', '0%');
    s.append(h('div.zc-load-inner', wordmark(), h('div.zc-load-track', this.loadBar),
      h('div.zc-load-caption', this.loadLbl, value)));
    return (p, t) => {
      value.textContent = this.loadBar.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
      if (t) this.loadLbl.textContent = t;
    };
  }
}

/** Modal confirm dialog (separate layer so it can stack over menus/panels). */
export function confirmDialog(ui, title, text, okLabel, onOk, cancelLabel = 'Отмена') {
  const layer = ui.dialogLayer;
  const close = () => { d.classList.remove('in'); setTimeout(() => d.remove(), 220); ui.game.audio?.play?.('ui_close'); };
  const d = h('div.zc-dialog-back.ui-i', { onclick: (e) => { if (e.target === d) close(); } },
    h('div.zc-dialog.zc-panel.ornate', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h3.zc-h', title), text ? h('p', text) : null,
      h('div.zc-row.end',
        h('button.zc-btn.ghost.ui-i', { onclick: () => { ui.game.audio?.play?.('ui_click'); close(); } }, h('span.zc-btn-lbl', cancelLabel)),
        h('button.zc-btn.primary.ui-i', { onclick: () => { ui.game.audio?.play?.('ui_click'); close(); onOk(); } }, h('span.zc-btn-lbl', okLabel)))));
  layer.appendChild(d);
  requestAnimationFrame(() => d.classList.add('in'));
  ui.game.audio?.play?.('ui_open');
  return close;
}
export { glyphImg };
