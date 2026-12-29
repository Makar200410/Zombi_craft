// Inventory (E key or the «Инвентарь» button), split into tabs like a creative inventory:
// Оружие / Инструменты / Броня / Блоки / Технологии (firearms, late-age gear and mechanism blocks). Pick a hotbar slot on top, then an item below
// (an item already on the hotbar swaps places with it). Armour goes to the four armour slots instead.
import { ITEMS, ARMOR_SLOTS, ARMOR_SLOT_NAMES, RESOURCE_LABELS } from '../core/items.js';
import { BLOCKS } from '../core/blocks.js';
import { MECH_HELP } from '../systems/kinetics.js';
import { ELEC_HELP } from '../systems/electric.js';
import { TECHS } from '../systems/research.js';
import { AGES } from '../systems/ages.js';
import { h, img, glyphImg, itemIcon, resourceIcon, clear, toggle, dragScroll } from './dom.js';

import { mark } from './fieldIcons.js';
import packIcon from './satchel.svg';

const normalize = s => s.toLowerCase().replaceAll('ё','е').trim();
const TABS = [
  ['weapons', 'Оружие', ['melee', 'ranged', 'spell']],
  ['tools', 'Инструменты', ['tool', 'build']],
  ['armor', 'Броня', ['armor']],
  ['blocks', 'Блоки', ['block']],
  ['tech', 'Технологии', ['gun', 'melee', 'ranged', 'block']],
];
// research of the gunpowder age and later: those weapons go to the «Технологии» tab
const TECH_RESEARCH = new Set(['gunpowder', 'steam_power', 'machine_guns', 'rocketry', 'ai', 'nanotech']);
const isTech = (it) => it.kind === 'gun' || (it.kind !== 'armor' && TECH_RESEARCH.has(it.research)) || (it.kind === 'block' && !!(BLOCKS[it.blockId]?.kinetic || BLOCKS[it.blockId]?.electric || BLOCKS[it.blockId]?.minAge));
const KIND_NAMES = { melee: 'Ближний бой', ranged: 'Стрелковое', gun: 'Огнестрельное', spell: 'Магия', tool: 'Инструменты', build: 'Строительство' };
const KINETIC_NAMES = { source: 'Механизмы: источники', shaft: 'Механизмы: передача', machine: 'Механизмы: машины', undefined: 'Механизмы: корпуса' };
// what each mechanism does (src/systems/kinetics.js); right-clicking a placed one shows its network
const MECH_DESC = { casing: 'Корпус для механизмов (декор).' };
for (const [id, text] of Object.entries({ ...MECH_HELP, ...ELEC_HELP })) MECH_DESC[BLOCKS[id].name] = text;

export class InventoryPanel {
  constructor(ui) {
    this.ui = ui; this.game = ui.game;
    this.open = false;
    this.target = 0;
    this.tab = 'weapons';
    this.root = h('div.zc-research.zc-inv.ui-i', { role:'dialog', 'aria-label':'Инвентарь', 'aria-modal':'true' });
    this.slotsEl = h('div.zc-inv-slots');
    this.tabsEl = h('nav.zc-inv-tabs', {'aria-label':'Категории'});
    const icons = ['sword_iron','pickaxe_iron','armor_iron_chest','blk_1',null];
    TABS.forEach(([id,name],i) => this.tabsEl.append(h('button.ui-i', {
      'data-tab': id, onclick: () => {
        this.tab = id; this.search.value = ''; this.selected = null;
        this.ui.click(); this.render(true);
      },
    }, icons[i] ? img(itemIcon(icons[i])) : glyphImg('gear'), h('span', name))));
    this.grid = h('div.zc-inv-grid');
    this.preview = h('aside.zc-inv-preview');
    dragScroll(this.grid, { x:false, y:true });
    this.hint = h('span.zc-pack-hint');
    this.search = h('input.ui-i', {
      type:'search', placeholder:'Поиск по всем предметам', 'aria-label':'Поиск по всем предметам', maxLength:48,
      oninput: () => this.render(true),
      onkeydown: e => {
        e.stopPropagation();
        if (e.key !== 'Escape') return;
        e.preventDefault();
        if (this.search.value) { this.search.value = ''; this.render(true); }
        else this.close();
      },
    });
    this.filter = h('button.zc-inv-filter.ui-i', { onclick: () => {
      this.available = !this.available; this.ui.click(); this.render(true);
    } }, h('i', mark('check')), 'Доступные');
    this.count = h('span.zc-inv-total');
    const controls = h('div.zc-inv-tools', h('label',mark('search'),this.search), this.filter, this.count);
    const head = h('header.zc-pack-head',
      img(packIcon), h('h2','Инвентарь'),
      h('button.zc-pack-craft.ui-i',{onclick: () => this.craft()},glyphImg('hammer'),'Крафт',h('kbd','I')),
      h('button.zc-pack-close.ui-i',{'aria-label':'Закрыть инвентарь', onclick: () => this.close()},mark('close')));
    this.slotTitle = h('strong');
    const foot = h('footer.zc-pack-foot', h('div',mark('slots'),this.slotTitle,this.hint),this.slotsEl);
    this.panel = h('section.zc-pack',head,h('div.zc-pack-main',
      h('div.zc-pack-list',this.tabsEl,controls,this.grid), this.preview),foot);
    this.root.append(this.panel);
    this.root.addEventListener('wheel',e => e.stopPropagation(),{passive:true});
    this.root.addEventListener('pointerdown',e => { if (e.target === this.root) this.close(); });
    const rr = () => { if (this.open) this.render(); };
    for (const name of ['item:unlocked','research:done','hotbar:changed','armor:changed','age:changed']) this.game.bus.on(name,rr);
  }
  craft(recipe) {
    this.ui.click(); this.close(true);
    const panel = this.ui.craft;
    if (recipe) panel.cat = recipe.cat;
    panel.show();
    if (recipe) {
      const card = panel.grid.querySelector('[data-recipe="' + recipe.id + '"]');
      card?.scrollIntoView({block:'nearest'});
      card?.animate([{outline:'2px solid #ffd978'},{outline:'2px solid transparent'}],1200);
    }
  }

  show() {
    const p = this.game.player;
    this.target = p?.selected ?? 0;
    this.search.value = ''; this.selected = null;
    this.open = true;
    this.root.classList.add('open');
    this.ui._unlockPointer?.(); this.game.input?.releasePointer?.();
    this.game.audio?.play?.('ui_open');
    this.render();
  }
  close(toOther = false) {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove('open');
    if (toOther) return;                    // switching to the crafting window: the pointer stays free
    this.game.audio?.play?.('ui_close');
    this.ui.onPanelClosed?.();
  }
  toggle() { if (this.open) this.close(); else this.show(); }

  owns(id) {
    const cr = this.game.crafting;
    if (cr) return cr.owns(id);
    const it = ITEMS[id];
    if (it.kind === 'block') return (this.game.state.age | 0) >= (it.minAge || 0);
    return !it.research || this.game.state.researchDone.has(it.research);
  }

  /** Items shown on a tab, grouped: [[groupName, ids[]], ...]. */
  groups(tab) {
    const [, , kinds] = TABS.find(t => t[0] === tab);
    let ids = Object.keys(ITEMS).filter(id => kinds.includes(ITEMS[id].kind) && !ITEMS[id].hidden);
    if (tab === 'tech') {
      ids = ids.filter(id => isTech(ITEMS[id]));
      const out = [['Технологичное оружие', ids.filter(id => ITEMS[id].kind !== 'block')]];
      const blocks = ids.filter(id => ITEMS[id].kind === 'block');
      const elec = blocks.filter(id => BLOCKS[ITEMS[id].blockId].electric);
      for (const k of ['source', 'shaft', 'machine', undefined]) out.push([KINETIC_NAMES[k], blocks.filter(id => !elec.includes(id) && (BLOCKS[ITEMS[id].blockId].kinetic || undefined) === k)]);
      out.push(['Электричество и оборона', elec]);
      return out;
    }
    ids = ids.filter(id => !isTech(ITEMS[id]));
    if (tab === 'blocks') return [['', ids]];
    if (tab === 'armor') return ARMOR_SLOTS.map(s => [ARMOR_SLOT_NAMES[s], ids.filter(id => ITEMS[id].slot === s)]);
    return kinds.map(k => [KIND_NAMES[k] || k, ids.filter(id => ITEMS[id].kind === k)]);
  }

  render(reset = false) {
    const p = this.game.player;
    if (!p) return;
    const q = normalize(this.search.value);
    for (const b of this.tabsEl.children) b.setAttribute('aria-pressed', String(!q && b.dataset.tab === this.tab));
    this.filter.setAttribute('aria-pressed', String(!!this.available));
    const sc = reset ? 0 : this.grid.scrollTop;
    clear(this.grid);
    const all = [];
    for (const [tab, title] of TABS) {
      if (!q && tab !== this.tab) continue;
      for (const [name, ids] of this.groups(tab)) {
        const list = ids.filter(id => (!this.available || this.owns(id)) &&
          (!q || normalize(ITEMS[id].name + ' ' + title + ' ' + name).includes(q)));
        if (!list.length) continue;
        all.push(...list);
        const section = h('div.zc-pack-group' + (tab === 'blocks' ? '.blocks' : ''));
        this.grid.append(h('h3',name || title, h('small',String(list.length))), section);
        for (const id of list) {
          const it = ITEMS[id], own = this.owns(id);
          const equipped = it.kind === 'armor' ? p.armor?.[it.slot] === id : p.hotbar.includes(id);
          const card = h('button.zc-inv-item.ui-i' + (!own ? '.locked' : equipped ? '.equipped' : ''), {
            'data-item':id, title:it.name, 'aria-label':it.name,
            onclick: () => {
              this.selected = id;
              if (own) this.place(id);
              else { this.ui.click(); this.details(); }
            },
            onfocus: () => { this.selected = id; this.details(); },
          }, img(itemIcon(id)), h('span',it.name), !own ? mark('lock') : equipped ? mark('check') : null);
          section.append(card);
        }
      }
    }
    this.count.textContent = 'Найдено  ' + all.length;
    const current = p.hotbar[this.target];
    if (!all.includes(this.selected)) this.selected = all.includes(current) ? current : all[0];
    if (!all.length) {
      this.grid.append(h('div.zc-pack-empty', mark('search'), 'Нет подходящих предметов',
        h('button.ui-i',{onclick:()=>{ this.search.value=''; this.available=false; this.render(true); }},'Сбросить фильтры')));
    }
    this.grid.scrollTop = sc;
    this.slots();
    this.details();
  }

  slots() {
    const p = this.game.player, hb = p.hotbar;
    const armor = this.tab === 'armor' && !normalize(this.search.value);
    this.slotTitle.textContent = armor ? 'Экипировка' : 'Быстрый доступ';
    this.hint.textContent = armor ? 'Защита +' + (p.armorDefense || 0) : 'Выберите ячейку, затем предмет';
    clear(this.slotsEl);
    toggle(this.slotsEl, 'armor', armor);
    if (armor) {
      for (const s of ARMOR_SLOTS) {
        const id = p.armor?.[s];
        this.slotsEl.append(h('button.zc-inv-slot.ui-i', { title: id ? ITEMS[id].name + ' · снять' : ARMOR_SLOT_NAMES[s],
          onclick: () => { if (id) { p.equipArmor(id); this.ui.click(); } } },
          id ? img(itemIcon(id)) : h('span',ARMOR_SLOT_NAMES[s])));
      }
      return;
    }
    for (let i = 0; i < 9; i++) {
      const id = hb[i], name = ITEMS[id]?.name || 'Пусто';
      const choose = () => {
        this.target = i;
        if (id) this.selected = id;
        this.ui.click(); this.slots(); this.details();
      };
      const slot = h('div.zc-slot-wrap',h('button.zc-inv-slot.ui-i' + (i === this.target ? '.target' : ''), {
        title:name, 'aria-label':'Ячейка ' + (i+1) + ' · ' + name, 'aria-pressed':String(i===this.target), onclick:choose,
      }, id ? img(itemIcon(id)) : null, h('span',String(i+1)),
      id && !this.owns(id) ? mark('lock') : null));
      if (id) slot.append(h('button.zc-inv-x.ui-i',{title:'Убрать из ячейки','aria-label':'Убрать ' + name,
        onclick: () => { hb[i]=null; this.target=i; this._changed(); } },mark('close')));
      this.slotsEl.append(slot);
    }
  }

  details() {
    const id = this.selected, it = ITEMS[id], p = this.game.player;
    this.grid.querySelector('.selected')?.classList.remove('selected');
    if (id) this.grid.querySelector('[data-item="' + id + '"]')?.classList.add('selected');
    clear(this.preview);
    if (!it) return;
    const own = this.owns(id), block = BLOCKS[it.blockId], armor = it.kind === 'armor';
    const slot = p.hotbar.indexOf(id), worn = armor && p.armor?.[it.slot] === id;
    const recipe = this.game.crafting?.recipeForItem(id);
    const research = it.research && !this.game.state.researchDone.has(it.research);
    const desc = MECH_DESC[block?.name] || it.desc;
    const stats = h('div.zc-pack-stats');
    const stat = (label,value) => stats.append(h('div',h('small',label),h('strong',String(value))));
    if (armor) stat('Защита','+'+it.def);
    if (it.damage) stat('Урон',it.damage+(it.pellets ? ' × '+it.pellets : ''));
    if (it.heal) stat('Лечение','+'+it.heal);
    if (it.speed) stat('Добыча','×'+it.speed);
    else if (!block && !armor && it.damage) stat('Дальность',it.range);
    if (it.manaCost) stat('Мана',it.manaCost);
    else if (it.damage) stat('Интервал',it.cooldown+' с');
    const cost = block?.cost || (!own && recipe?.in);
    const price = h('div.zc-pack-price');
    if (cost && Object.keys(cost).length) {
      price.append(h('small',block ? 'За блок' : 'Для крафта'));
      for (const [res,n] of Object.entries(cost)) price.append(h('span',{title:RESOURCE_LABELS[res]},img(resourceIcon(res)),String(n)));
    }
    const type = block ? block.kinetic ? 'Механизм' : block.electric ? 'Электрика' : 'Блок' : armor ? ARMOR_SLOT_NAMES[it.slot] : KIND_NAMES[it.kind];
    const action = own ? armor ? worn ? 'Снять' : 'Надеть' : slot === this.target ? 'Освободить ячейку' : 'В ячейку ' + (this.target+1)
      : research ? 'Исследования' : recipe ? 'К рецепту' : '';
    const choose = () => {
      if (own) {
        if (!armor && slot === this.target) { p.hotbar[slot]=null; this._changed(); }
        else this.place(id);
      } else if (research) { this.close(true); this.ui.openResearch(it.research); }
      else if (recipe) this.craft(recipe);
    };
    this.preview.append(h('div.zc-pack-hero',img(itemIcon(id))),
      h('div.zc-pack-info',
        h('div.zc-pack-type', type), h('h3',it.name),
        h('div.zc-pack-state' + (own ? '.ready' : ''),mark(own?'check':'lock'),
          own ? worn ? 'Надето' : slot>=0 ? 'В ячейке ' + (slot+1) : 'Доступно' :
            research ? TECHS[it.research]?.name || 'Нужно исследование' : recipe ? 'Нужно создать' : AGES[it.minAge]?.name || 'Пока закрыто'),
        stats, desc ? h('p',desc) : null,price));
    if (action) this.preview.append(h('button.zc-pack-action.ui-i',{onclick:choose},action,mark('next')));
  }
  /** Put item id into the target slot (swapping if it already sits in another slot); armour is worn instead. */
  place(id) {
    const p = this.game.player; if (!p) return;
    const it = ITEMS[id];
    if (!this.owns(id)) return;
    if (it.kind === 'armor') { p.equipArmor(id); this.ui.click(); return; }
    const hb = p.hotbar, t = this.target;
    const from = hb.indexOf(id);
    if (from === t) { this.details(); return; }
    if (from >= 0) hb[from] = hb[t] || null;
    hb[t] = id;
    this.ui.click();
    this.target = (t + 1) % 9;
    this._changed();
  }
  _changed() {
    const p = this.game.player;
    p?._emitHotbar?.();
    this.game.bus.emit('hotbar:changed', {});
  }
  update() {}
}
