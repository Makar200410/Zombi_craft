// Block registry. IDs are stable (saved games reference them) — only append.
// tiles: tile names in the texture atlas (see src/art/textures.js, which must draw every name in TILE_NAMES).
// shape: 'cube' | 'cross' (X-shaped sprite plant) | 'liquid' | 'model' (not meshed: drawn by its own system, e.g. mechanisms)
// render: 'opaque' | 'cutout' (alpha-tested, e.g. leaves/plants) | 'transparent' (blended, e.g. water/glass)
// hardness: hits (seconds of mining with bare hand ≈ hardness * 0.5)
// drop: resources given to the village stockpile when broken
// cost: resources consumed when the player / builders place it
// light: 0..15 emitted block light

import { BASE_WOOD_PER_LOG_BLOCK, BASE_STONE_DROP, BASE_WHEAT_BLOCK_DROP, BASE_FORAGE_FOOD_DROP, ORE_HARDNESS } from '../systems/resourceBalance.js';

export const B = {};
export const BLOCKS = [];

function def(id, name, o = {}) {
  const t = o.tiles || name;
  const tiles = typeof t === 'string' ? { top: t, bottom: t, side: t } : { top: t.top || t.side, bottom: t.bottom || t.top || t.side, side: t.side };
  const b = {
    id, name,
    label: o.label || name,
    tiles,
    shape: o.shape || 'cube',
    render: o.render || 'opaque',
    solid: o.solid !== undefined ? o.solid : true,
    hardness: o.hardness !== undefined ? o.hardness : 2,
    drop: o.drop || {},
    cost: o.cost || {},
    light: o.light || 0,
    placeable: o.placeable !== undefined ? o.placeable : true,
    replaceable: !!o.replaceable,     // can be overwritten by placing (air, plants, water)
    tool: o.tool || 'any',            // 'axe' | 'pick' | 'shovel' | 'any' — faster with the right tool
    kinetic: o.kinetic || null,       // mechanisms: 'source' | 'shaft' | 'machine'
    noMesh: !!o.noMesh,               // a 'model' drawn only by its system (no block cube under it)
    electric: o.electric || null,     // electricity (see src/systems/electric.js): 'wire' | 'source' | 'store' | 'switch' | 'use'
    minAge: o.minAge || 0,            // age that unlocks placing it
  };
  BLOCKS[id] = b;
  B[name.toUpperCase()] = id;
  return b;
}

def(0, 'air', { solid: false, render: 'none', shape: 'none', hardness: 0, placeable: false, replaceable: true, tiles: 'stone' });
def(1, 'grass', { label: 'Трава', tiles: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, hardness: 1.2, tool: 'shovel' });
def(2, 'dirt', { label: 'Земля', hardness: 1.1, tool: 'shovel' });
def(3, 'stone', { label: 'Камень', hardness: 3, drop: { stone: BASE_STONE_DROP }, cost: { stone: 1 }, tool: 'pick' });
def(4, 'cobblestone', { label: 'Булыжник', hardness: 3, drop: { stone: BASE_STONE_DROP }, cost: { stone: 1 }, tool: 'pick' });
def(5, 'sand', { label: 'Песок', hardness: 1, tool: 'shovel' });
def(6, 'gravel', { label: 'Гравий', hardness: 1.2, tool: 'shovel' });
def(7, 'water', { label: 'Вода', shape: 'liquid', render: 'transparent', solid: false, hardness: 0, placeable: false, replaceable: true });
def(8, 'log', { label: 'Дубовое бревно', tiles: { top: 'log_top', side: 'log_side' }, hardness: 2.5, drop: { wood: BASE_WOOD_PER_LOG_BLOCK }, cost: { wood: 2 }, tool: 'axe' });
def(9, 'leaves', { label: 'Листва', render: 'cutout', solid: false, hardness: 0.4, drop: {}, tool: 'axe' });
def(10, 'planks', { label: 'Доски', hardness: 2, drop: { wood: 0.6 }, cost: { wood: 1 }, tool: 'axe' });
def(11, 'stone_bricks', { label: 'Каменный кирпич', hardness: 4, drop: { stone: BASE_STONE_DROP }, cost: { stone: 2 }, tool: 'pick' });
def(12, 'coal_ore', { label: 'Угольная руда', hardness: ORE_HARDNESS.coal_ore, drop: { stone: BASE_STONE_DROP, coal: 2 }, tool: 'pick' });
def(13, 'iron_ore', { label: 'Железная руда', hardness: ORE_HARDNESS.iron_ore, drop: { iron_ore: 2 }, tool: 'pick' });
def(14, 'gold_ore', { label: 'Золотая руда', hardness: ORE_HARDNESS.gold_ore, drop: { gold_ore: 1 }, tool: 'pick' });
def(15, 'crystal_ore', { label: 'Кристалл маны', hardness: ORE_HARDNESS.crystal_ore, drop: { crystal: 1 }, light: 9, tool: 'pick' });
def(16, 'glass', { label: 'Стекло', render: 'transparent', hardness: 0.6, cost: { stone: 1 } });
def(17, 'thatch', { label: 'Соломенная крыша', hardness: 1, drop: { food: 0 }, cost: { wood: 1 }, tool: 'axe' });
def(18, 'roof_tiles', { label: 'Черепица', hardness: 2.5, cost: { stone: 1 }, drop: { stone: 1 }, tool: 'pick' });
def(19, 'farmland', { label: 'Пашня', tiles: { top: 'farmland', side: 'dirt', bottom: 'dirt' }, hardness: 1, tool: 'shovel' });
def(20, 'wheat_0', { label: 'Пшеница', tiles: 'wheat_0', shape: 'cross', render: 'cutout', solid: false, hardness: 0.1, placeable: false, replaceable: true });
def(21, 'wheat_1', { label: 'Пшеница', tiles: 'wheat_1', shape: 'cross', render: 'cutout', solid: false, hardness: 0.1, placeable: false, replaceable: true });
def(22, 'wheat_2', { label: 'Пшеница', tiles: 'wheat_2', shape: 'cross', render: 'cutout', solid: false, hardness: 0.1, placeable: false, replaceable: true });
def(23, 'wheat_3', { label: 'Спелая пшеница', tiles: 'wheat_3', shape: 'cross', render: 'cutout', solid: false, hardness: 0.1, drop: { food: BASE_WHEAT_BLOCK_DROP }, placeable: false, replaceable: true });
def(24, 'torch', { label: 'Факел', tiles: 'torch', shape: 'cross', render: 'cutout', solid: false, hardness: 0.1, light: 14, cost: { wood: 1 } });
def(25, 'bedrock', { label: 'Коренная порода', hardness: Infinity, placeable: false });
def(26, 'tall_grass', { label: 'Высокая трава', tiles: 'tall_grass', shape: 'cross', render: 'cutout', solid: false, hardness: 0, placeable: false, replaceable: true });
def(27, 'flower_red', { label: 'Мак', tiles: 'flower_red', shape: 'cross', render: 'cutout', solid: false, hardness: 0, replaceable: true });
def(28, 'flower_yellow', { label: 'Одуванчик', tiles: 'flower_yellow', shape: 'cross', render: 'cutout', solid: false, hardness: 0, replaceable: true });
def(29, 'spruce_log', { label: 'Еловое бревно', tiles: { top: 'spruce_log_top', side: 'spruce_log_side' }, hardness: 2.5, drop: { wood: BASE_WOOD_PER_LOG_BLOCK }, cost: { wood: 2 }, tool: 'axe' });
def(30, 'spruce_leaves', { label: 'Хвоя', render: 'cutout', solid: false, hardness: 0.4, tool: 'axe' });
def(31, 'lantern', { label: 'Фонарь', hardness: 1, light: 15, cost: { iron: 1, wood: 1 } });
def(32, 'iron_block', { label: 'Железный блок', hardness: 6, cost: { iron: 4 }, drop: { iron: 3 }, tool: 'pick' });
def(33, 'workbench', { label: 'Верстак', tiles: { top: 'workbench_top', side: 'workbench_side', bottom: 'planks' }, hardness: 2, cost: { wood: 3 }, drop: { wood: 2 }, tool: 'axe' });
def(34, 'furnace', { label: 'Печь', tiles: { top: 'furnace_top', side: 'furnace_front', bottom: 'furnace_top' }, hardness: 3.5, light: 10, cost: { stone: 4 }, drop: { stone: 2 }, tool: 'pick' });
def(35, 'bookshelf', { label: 'Книжная полка', tiles: { top: 'planks', side: 'bookshelf' }, hardness: 1.5, cost: { wood: 3 }, drop: { wood: 1 }, tool: 'axe' });
def(36, 'arcane_table', { label: 'Магический стол', tiles: { top: 'arcane_top', side: 'arcane_side', bottom: 'planks' }, hardness: 3, light: 8, cost: { wood: 2, crystal: 2 }, tool: 'pick' });
def(37, 'hay_bale', { label: 'Сноп сена', tiles: { top: 'hay_top', side: 'hay_side' }, hardness: 0.8, cost: { food: 2 }, drop: { food: 1 } });
def(38, 'plaster', { label: 'Штукатурка', hardness: 2, cost: { stone: 1 }, tool: 'pick' });
def(39, 'timber_frame', { label: 'Фахверк', hardness: 2, cost: { wood: 1, stone: 1 }, drop: { wood: 1 }, tool: 'axe' });
def(40, 'mossy_cobble', { label: 'Замшелый булыжник', hardness: 3, drop: { stone: BASE_STONE_DROP }, cost: { stone: 1 }, tool: 'pick' });
def(41, 'dark_stone', { label: 'Тёмный камень', hardness: 5, drop: { stone: BASE_STONE_DROP }, cost: { stone: 2 }, tool: 'pick' });
def(42, 'path', { label: 'Тропинка', tiles: { top: 'path_top', side: 'dirt', bottom: 'dirt' }, hardness: 1, tool: 'shovel' });
def(43, 'snow', { label: 'Снег', tiles: { top: 'snow', side: 'snow_side', bottom: 'dirt' }, hardness: 1, tool: 'shovel' });
def(44, 'palisade', { label: 'Частокол', tiles: { top: 'palisade_top', side: 'palisade_side' }, hardness: 5, cost: { wood: 3 }, drop: { wood: 1 }, tool: 'axe' });
def(45, 'reinforced_wall', { label: 'Укреплённая стена', tiles: { top: 'reinforced_top', side: 'reinforced_side' }, hardness: 12, cost: { stone: 3, iron: 1 }, drop: { stone: 1 }, tool: 'pick' });
def(46, 'banner', { label: 'Знамя деревни', tiles: 'banner', hardness: 1, cost: { wood: 1, food: 1 } });
def(47, 'mushroom', { label: 'Гриб', tiles: 'mushroom', shape: 'cross', render: 'cutout', solid: false, hardness: 0, drop: { food: BASE_FORAGE_FOOD_DROP }, replaceable: true });
def(48, 'dead_bush', { label: 'Сухой куст', tiles: 'dead_bush', shape: 'cross', render: 'cutout', solid: false, hardness: 0, replaceable: true });
def(49, 'birch_log', { label: 'Берёзовое бревно', tiles: { top: 'birch_log_top', side: 'birch_log_side' }, hardness: 2.5, drop: { wood: BASE_WOOD_PER_LOG_BLOCK }, cost: { wood: 2 }, tool: 'axe' });
def(50, 'birch_leaves', { label: 'Берёзовая листва', render: 'cutout', solid: false, hardness: 0.4, tool: 'axe' });
// civilisation-age materials
def(51, 'brick', { label: 'Кирпич', hardness: 4.5, drop: { stone: 1 }, cost: { stone: 2 }, tool: 'pick' });
def(52, 'marble', { label: 'Мрамор', hardness: 4, drop: { stone: 1 }, cost: { stone: 2 }, tool: 'pick' });
def(53, 'bronze_block', { label: 'Бронзовый блок', tiles: { top: 'bronze_top', side: 'bronze_side' }, hardness: 6, cost: { iron: 2, gold: 1 }, drop: { iron: 1 }, tool: 'pick' });
def(54, 'copper_roof', { label: 'Медная кровля', hardness: 3, cost: { stone: 1, iron: 1 }, drop: { stone: 1 }, tool: 'pick' });
def(56, 'concrete', { label: 'Бетон', hardness: 6, drop: { stone: 1 }, cost: { stone: 3 }, tool: 'pick' });
def(57, 'steel_block', { label: 'Стальной блок', tiles: { top: 'steel_top', side: 'steel_side' }, hardness: 9, cost: { steel: 2 }, drop: { steel: 1 }, tool: 'pick' });
def(58, 'lamp', { label: 'Электролампа', hardness: 1.5, light: 15, cost: { iron: 1, steel: 1 }, drop: { iron: 1 } });
def(59, 'hazard', { label: 'Сигнальная полоса', hardness: 6, cost: { steel: 1, stone: 1 }, drop: { stone: 1 }, tool: 'pick' });
def(60, 'server', { label: 'Серверная стойка', tiles: { top: 'steel_top', side: 'server' }, hardness: 4, light: 6, cost: { steel: 2, gold: 1 }, drop: { steel: 1 }, tool: 'pick' });
def(61, 'polymer', { label: 'Полимерная панель', hardness: 7, cost: { steel: 1, stone: 2 }, drop: { stone: 1 }, tool: 'pick' });
def(55, 'cannon', { label: 'Пушка', tiles: { top: 'cannon_top', side: 'cannon_side' }, hardness: 7, cost: { iron: 6 }, drop: { iron: 3 }, tool: 'pick' });
// era building materials: every age builds from its own blocks
def(62, 'wattle', { label: 'Плетень с глиной', hardness: 1.6, cost: { wood: 1 }, drop: { wood: 1 }, tool: 'axe' });
def(63, 'hide', { label: 'Шкуры', hardness: 0.8, cost: { food: 1 }, tool: 'axe' });
def(64, 'mudbrick', { label: 'Сырцовый кирпич', hardness: 2.5, cost: { stone: 1 }, drop: { stone: 1 }, tool: 'pick' });
def(65, 'sandstone', { label: 'Песчаник', tiles: { top: 'sandstone_top', side: 'sandstone' }, hardness: 3, cost: { stone: 1 }, drop: { stone: BASE_STONE_DROP }, tool: 'pick' });
def(66, 'shingles', { label: 'Деревянная дранка', hardness: 1.6, cost: { wood: 1 }, drop: { wood: 1 }, tool: 'axe' });
def(67, 'stucco', { label: 'Охровая штукатурка', hardness: 3, cost: { stone: 1 }, drop: { stone: 1 }, tool: 'pick' });
def(68, 'slate', { label: 'Сланцевая кровля', hardness: 3.5, cost: { stone: 1 }, drop: { stone: 1 }, tool: 'pick' });
def(69, 'cast_iron', { label: 'Чугунная ферма', hardness: 7, cost: { iron: 1 }, drop: { iron: 1 }, tool: 'pick' });
def(70, 'corrugated', { label: 'Гофролист', hardness: 4, cost: { iron: 1 }, drop: { iron: 1 }, tool: 'pick' });
def(71, 'window', { label: 'Оконная рама', render: 'transparent', hardness: 0.8, cost: { stone: 1, iron: 1 } });
def(72, 'prefab', { label: 'Бетонная панель', hardness: 7, cost: { stone: 3 }, drop: { stone: 1 }, tool: 'pick' });
def(73, 'aluminum', { label: 'Алюминиевая панель', hardness: 6, cost: { steel: 1 }, drop: { steel: 1 }, tool: 'pick' });
def(74, 'glass_blue', { label: 'Тонированное стекло', render: 'transparent', hardness: 1.2, cost: { stone: 1, steel: 1 } });
def(75, 'led', { label: 'Светодиодная панель', hardness: 1.5, light: 13, cost: { steel: 1, gold: 1 }, drop: { steel: 1 } });
def(76, 'neon', { label: 'Неон', hardness: 1.5, light: 12, cost: { steel: 1, crystal: 1 }, drop: { steel: 1 } });
def(77, 'energy_glass', { label: 'Энергостекло', render: 'transparent', hardness: 3, light: 10, cost: { crystal: 1, steel: 1 } });
// furniture & ladders for building interiors (a ladder is climbable and doesn't block movement)
def(79, 'ladder', { label: 'Лестница', render: 'cutout', solid: false, hardness: 0.6, cost: { wood: 1 }, drop: { wood: 1 }, tool: 'axe' });
def(80, 'bed', { label: 'Кровать', tiles: { top: 'bed_top', side: 'bed_side', bottom: 'planks' }, hardness: 0.8, cost: { wood: 2, food: 1 }, drop: { wood: 1 }, tool: 'axe' });
def(78, 'nano', { label: 'Нанокомпозит', hardness: 10, cost: { steel: 2, crystal: 1 }, drop: { steel: 1 }, tool: 'pick' });
// underground & biomes (deep worlds)
def(81, 'lava', { label: 'Лава', shape: 'liquid', solid: false, hardness: 0, light: 15, placeable: false, replaceable: true });
def(82, 'chest', { label: 'Сундук', tiles: { top: 'chest_top', side: 'chest_side', bottom: 'planks' }, hardness: 1.5, placeable: false, tool: 'axe' });
def(83, 'glow_mushroom', { label: 'Светящийся гриб', tiles: 'glow_mushroom', shape: 'cross', render: 'cutout', solid: false, hardness: 0, light: 11, drop: { food: BASE_FORAGE_FOOD_DROP }, replaceable: true });
def(84, 'glow_moss', { label: 'Светящийся мох', tiles: { top: 'glow_moss_top', side: 'glow_moss_side', bottom: 'dark_stone' }, hardness: 2.5, light: 7, drop: { stone: BASE_STONE_DROP }, tool: 'pick' });
def(85, 'cactus', { label: 'Кактус', tiles: { top: 'cactus_top', side: 'cactus_side' }, render: 'cutout', hardness: 0.8, drop: { food: BASE_FORAGE_FOOD_DROP }, tool: 'axe' });
def(86, 'ice', { label: 'Лёд', render: 'transparent', hardness: 1, tool: 'pick' });
def(87, 'mud', { label: 'Ил', hardness: 1, tool: 'shovel' });
def(88, 'dry_grass', { label: 'Сухая трава', tiles: { top: 'dry_grass_top', side: 'dry_grass_side', bottom: 'dirt' }, hardness: 1.2, tool: 'shovel' });
def(89, 'reeds', { label: 'Камыш', tiles: 'reeds', shape: 'cross', render: 'cutout', solid: false, hardness: 0, replaceable: true });
def(90, 'cobweb', { label: 'Паутина', tiles: 'cobweb', shape: 'cross', render: 'cutout', solid: false, hardness: 0.3, replaceable: true });
def(91, 'obsidian', { label: 'Обсидиан', hardness: 14, drop: { stone: BASE_STONE_DROP }, cost: { stone: 3 }, tool: 'pick' });
def(92, 'amethyst', { label: 'Аметистовая жеода', render: 'opaque', hardness: ORE_HARDNESS.amethyst, light: 7, drop: { crystal: 1 }, tool: 'pick' });
def(93, 'red_sand', { label: 'Красный песок', hardness: 1, tool: 'shovel' });
def(94, 'acacia_leaves', { label: 'Листва акации', render: 'cutout', solid: false, hardness: 0.4, tool: 'axe' });
def(95, 'packed_ice', { label: 'Плотный лёд', hardness: 2, tool: 'pick' });
// the underworld and the underground jungle (deep worlds)
def(96, 'ash', { label: 'Пепел', hardness: 1.4, tool: 'shovel' });
def(97, 'magma', { label: 'Адский камень', hardness: 6, light: 10, drop: { stone: BASE_STONE_DROP, coal: 1 }, tool: 'pick' });
def(98, 'jungle_grass', { label: 'Мшистый ил', tiles: { top: 'jungle_grass_top', side: 'jungle_grass_side', bottom: 'mud' }, hardness: 1.2, tool: 'shovel' });
// dungeons
def(99, 'spawner', { label: 'Клетка-спавнер', render: 'cutout', hardness: 7, light: 6, placeable: false, tool: 'pick' });
def(100, 'cracked_bricks', { label: 'Треснувший кирпич', tiles: 'cracked_bricks', hardness: 3.5, drop: { stone: 1 }, cost: { stone: 2 }, tool: 'pick' });
def(101, 'skull_block', { label: 'Череп на стене', tiles: { top: 'stone_bricks', side: 'skull_block' }, hardness: 3, drop: { stone: 1 }, placeable: false, tool: 'pick' });
def(102, 'gold_block', { label: 'Золотой блок', hardness: 6, drop: { gold: 6 }, cost: { gold: 8 }, tool: 'pick' });
def(103, 'iron_bars', { label: 'Решётка', render: 'cutout', hardness: 5, drop: { iron: 1 }, cost: { iron: 1 }, tool: 'pick' });
// mechanisms (Create-style): power sources, transmission and machines. For now they are placeable blocks with their
// own look; `kinetic` = 'source' | 'shaft' | 'machine' marks the role a kinetics system will give them, minAge = the
// age that unlocks them.
def(104, 'shaft', { shape: 'model', label: 'Вал', tiles: 'shaft_block', render: 'cutout', hardness: 1.5, cost: { iron: 1 }, drop: { iron: 1 }, tool: 'pick', kinetic: 'shaft', minAge: 2 });
def(105, 'cogwheel', { shape: 'model', label: 'Шестерня', tiles: 'cogwheel_block', render: 'cutout', hardness: 1.5, cost: { wood: 2, iron: 1 }, drop: { wood: 1 }, tool: 'axe', kinetic: 'shaft', minAge: 2 });
def(106, 'water_wheel', { shape: 'model', label: 'Водяное колесо', tiles: { top: 'casing_top', side: 'water_wheel_side' }, hardness: 2, cost: { wood: 10, iron: 2 }, drop: { wood: 4 }, tool: 'axe', kinetic: 'source', minAge: 2 });
def(107, 'windmill', { shape: 'model', label: 'Ветряк', tiles: { top: 'casing_top', side: 'windmill_side' }, hardness: 2, cost: { wood: 14, iron: 2 }, drop: { wood: 5 }, tool: 'axe', kinetic: 'source', minAge: 2 });
def(108, 'steam_engine', { label: 'Паровой двигатель', tiles: { top: 'casing_top', side: 'steam_engine_side' }, hardness: 5, light: 6, cost: { iron: 8, stone: 6, steel: 2 }, drop: { iron: 3 }, tool: 'pick', kinetic: 'source', minAge: 5 });
def(109, 'mech_drill', { label: 'Механический бур', tiles: { top: 'casing_top', side: 'drill_side' }, hardness: 3, cost: { iron: 4, stone: 2 }, drop: { iron: 2 }, tool: 'pick', kinetic: 'machine', minAge: 2 });
def(110, 'mech_saw', { label: 'Механическая пила', tiles: { top: 'casing_top', side: 'saw_side' }, hardness: 3, cost: { iron: 4, wood: 4 }, drop: { iron: 2 }, tool: 'pick', kinetic: 'machine', minAge: 2 });
def(111, 'crusher', { label: 'Дробилка руды', tiles: { top: 'crusher_top', side: 'casing_side' }, hardness: 3, cost: { iron: 6, stone: 6 }, drop: { iron: 3 }, tool: 'pick', kinetic: 'machine', minAge: 2 });
def(112, 'mech_fan', { label: 'Вентилятор', tiles: { top: 'casing_top', side: 'fan_side' }, hardness: 3, cost: { iron: 4, wood: 2 }, drop: { iron: 2 }, tool: 'pick', kinetic: 'machine', minAge: 2 });
def(113, 'casing', { label: 'Механический корпус', tiles: { top: 'casing_top', side: 'casing_side' }, hardness: 3, cost: { stone: 2, iron: 1 }, drop: { stone: 1 }, tool: 'pick', minAge: 2 });
// flowing water (Minecraft-like, see src/systems/fluids.js): `water` is a source; water_1..water_7 flow away from it,
// one level lower per block; water_fall is a falling column. They all look and behave like water.
for (let l = 1; l <= 7; l++) def(113 + l, 'water_' + l, { label: 'Текущая вода', tiles: 'water', shape: 'liquid', render: 'transparent', solid: false, hardness: 0, placeable: false, replaceable: true });
def(121, 'water_fall', { label: 'Падающая вода', tiles: 'water', shape: 'liquid', render: 'transparent', solid: false, hardness: 0, placeable: false, replaceable: true });

// Create, next level (see kinetics.js): a conveyor belt (moves whatever stands on it), a mechanical piston that
// pushes and pulls a glued structure (lifts, drawbridges), its pole, and a tunnel drill that bores its own way to ore.
def(122, 'belt', { shape: 'model', label: 'Конвейер', tiles: { top: 'belt_top', side: 'casing_side', bottom: 'casing_top' }, render: 'cutout', hardness: 2, cost: { wood: 2, iron: 1 }, drop: { iron: 1 }, tool: 'pick', kinetic: 'shaft', minAge: 2 });
def(123, 'mech_piston', { shape: 'model', label: 'Механический поршень', tiles: { top: 'piston_top', side: 'piston_side', bottom: 'casing_top' }, hardness: 3, cost: { wood: 4, iron: 4 }, drop: { iron: 2 }, tool: 'pick', kinetic: 'machine', minAge: 3 });
def(124, 'piston_pole', { label: 'Шток поршня', tiles: { top: 'piston_pole_top', side: 'piston_pole' }, render: 'cutout', hardness: 2, drop: { iron: 1 }, placeable: false, tool: 'pick' });
def(125, 'tunnel_drill', { label: 'Бур-проходчик', tiles: { top: 'casing_top', side: 'tunnel_drill_side' }, hardness: 4, light: 4, cost: { iron: 12, steel: 2, stone: 6 }, drop: { iron: 4 }, tool: 'pick', kinetic: 'machine', minAge: 4 });

// Electricity (see src/systems/electric.js): cables carry power from dynamos (driven by rotation), solar panels and
// batteries to defences — turrets, floodlights, gates that close by themselves when the dead come, electric fences.
def(126, 'cable', { label: 'Медный кабель', tiles: { top: 'cable', side: 'cable' }, render: 'cutout', hardness: 1, cost: { iron: 1 }, drop: { iron: 1 }, tool: 'pick', electric: 'wire', minAge: 4 });
def(127, 'dynamo', { label: 'Динамо-машина', tiles: { top: 'casing_top', side: 'dynamo_side' }, hardness: 3, cost: { iron: 8, wood: 2 }, drop: { iron: 3 }, tool: 'pick', kinetic: 'machine', electric: 'source', minAge: 4 });
def(128, 'solar_panel', { label: 'Солнечная панель', tiles: { top: 'solar_top', side: 'casing_side', bottom: 'casing_top' }, hardness: 2, cost: { steel: 4, iron: 4 }, drop: { iron: 2 }, tool: 'pick', electric: 'source', minAge: 7 });
def(129, 'battery', { label: 'Аккумулятор', tiles: { top: 'battery_top', side: 'battery_side' }, hardness: 3, cost: { iron: 10, gold: 2 }, drop: { iron: 4 }, tool: 'pick', electric: 'store', minAge: 4 });
def(130, 'switch_off', { label: 'Рубильник', tiles: { top: 'casing_top', side: 'switch_off' }, hardness: 1.5, cost: { iron: 2, wood: 1 }, drop: { iron: 1 }, tool: 'pick', electric: 'switch', minAge: 4 });
def(131, 'switch_on', { label: 'Рубильник (вкл.)', tiles: { top: 'casing_top', side: 'switch_on' }, hardness: 1.5, drop: { iron: 1 }, placeable: false, tool: 'pick', electric: 'wire', minAge: 4 });
def(132, 'e_turret', { shape: 'model', noMesh: true, render: 'cutout', label: 'Электротурель', tiles: { top: 'casing_top', side: 'turret_side' }, hardness: 4, cost: { iron: 14, steel: 4 }, drop: { iron: 5 }, tool: 'pick', electric: 'use', minAge: 5 });
def(133, 'floodlight', { label: 'Прожектор', tiles: { top: 'floodlight_off', side: 'casing_side' }, hardness: 2, cost: { iron: 4, gold: 1 }, drop: { iron: 2 }, tool: 'pick', electric: 'use', minAge: 4 });
def(134, 'floodlight_on', { label: 'Прожектор (горит)', tiles: { top: 'floodlight_on', side: 'casing_side' }, hardness: 2, light: 15, drop: { iron: 2 }, placeable: false, tool: 'pick', electric: 'use', minAge: 4 });
def(135, 'gate_closed', { label: 'Автоворота', tiles: { top: 'casing_top', side: 'gate_closed' }, hardness: 8, cost: { iron: 6, steel: 1 }, drop: { iron: 3 }, tool: 'pick', electric: 'use', minAge: 4 });
def(136, 'gate_open', { label: 'Автоворота (открыты)', tiles: { top: 'gate_open', side: 'gate_open' }, render: 'cutout', solid: false, hardness: 8, drop: { iron: 3 }, placeable: false, tool: 'pick', electric: 'use', minAge: 4 });
def(137, 'electric_fence', { label: 'Электрозабор', tiles: { top: 'casing_top', side: 'electric_fence' }, render: 'cutout', hardness: 4, cost: { iron: 3 }, drop: { iron: 1 }, tool: 'pick', electric: 'use', minAge: 4 });
def(138, 'pump', { label: 'Водяной насос', tiles: { top: 'casing_top', side: 'pump_side' }, hardness: 3, cost: { iron: 3, wood: 2 }, drop: { iron: 1 }, tool: 'pick', kinetic: 'machine', minAge: 2 });
def(139, 'washer', { label: 'Промывочный барабан', tiles: { top: 'crusher_top', side: 'washer_side' }, hardness: 3, cost: { iron: 6, stone: 4 }, drop: { iron: 3 }, tool: 'pick', kinetic: 'machine', minAge: 2 });
def(140, 'kiln', { label: 'Углевыжигательная печь', tiles: { top: 'casing_top', side: 'kiln_side' }, hardness: 4, cost: { iron: 2, stone: 8 }, drop: { stone: 4 }, tool: 'pick', kinetic: 'machine', minAge: 2 });
def(141, 'steel_furnace', { label: 'Сталеплавильная печь', tiles: { top: 'casing_top', side: 'steel_furnace_side' }, hardness: 5, cost: { iron: 8, stone: 12 }, drop: { iron: 4 }, tool: 'pick', kinetic: 'machine', minAge: 3 });
def(142, 'vein_miner', { label: 'Жильный комбайн', tiles: { top: 'casing_top', side: 'vein_miner_side' }, hardness: 4, cost: { iron: 8, steel: 3 }, drop: { iron: 4 }, tool: 'pick', kinetic: 'machine', minAge: 4 });
export const ELECTRICS = [B.CABLE, B.DYNAMO, B.SOLAR_PANEL, B.BATTERY, B.SWITCH_OFF, B.E_TURRET, B.FLOODLIGHT, B.GATE_CLOSED, B.ELECTRIC_FENCE];

// Surface deposits by BIOME id. Small traces of metals and crystals accumulate
// in the stockpile, keeping deep veins more productive than exposed outcrops.
def(143, 'meadow_chalk', { label: 'Луговой мел', hardness: 1.6, tool: 'shovel', placeable: false, drop: { stone: 1 } });
def(144, 'moss_agate', { label: 'Моховой агат', hardness: 4.5, tool: 'pick', placeable: false, drop: { stone: 1, crystal: 0.125 } });
def(145, 'blue_granite', { label: 'Голубой гранит', hardness: 4, tool: 'pick', placeable: false, drop: { stone: 2, iron_ore: 0.25 } });
def(146, 'shell_limestone', { label: 'Ракушечник', hardness: 2.4, tool: 'pick', placeable: false, drop: { stone: 1.5 } });
def(147, 'ember_basalt', { label: 'Тлеющий базальт', hardness: 4.5, tool: 'pick', placeable: false, light: 5, drop: { stone: 1, coal: 1 } });
def(148, 'honey_amber', { label: 'Медовый янтарь', hardness: 3.5, tool: 'axe', placeable: false, drop: { wood: 1, crystal: 0.125 } });
def(149, 'banded_sandstone', { label: 'Полосчатый песчаник', hardness: 3.5, tool: 'pick', placeable: false, drop: { stone: 1, gold_ore: 0.125 } });
def(150, 'red_laterite', { label: 'Красный латерит', hardness: 3.5, tool: 'pick', placeable: false, drop: { stone: 1, iron_ore: 0.5 } });
def(151, 'peat', { label: 'Торф', hardness: 1.4, tool: 'shovel', placeable: false, drop: { coal: 0.5 } });
def(152, 'frost_quartz', { label: 'Морозный кварц', hardness: 5, tool: 'pick', placeable: false, drop: { stone: 1, crystal: 0.25 } });
export const BIOME_BLOCKS = [
  B.MEADOW_CHALK, B.MOSS_AGATE, B.BLUE_GRANITE, B.SHELL_LIMESTONE, B.EMBER_BASALT,
  B.HONEY_AMBER, B.BANDED_SANDSTONE, B.RED_LATERITE, B.PEAT, B.FROST_QUARTZ,
];

// Visual details only. Their base sprites keep old meshes valid while switching quality.
export const FOLIAGE_DETAILS = {
  meadow: 'tall_grass', wild_oats: 'tall_grass', fern: 'tall_grass',
  oak_spray: 'leaves', pine_spray: 'spruce_leaves',
  birch_spray: 'birch_leaves', acacia_spray: 'acacia_leaves',
};

// Every tile name used by blocks + extra overlay tiles. textures.js must draw all of these.
export const TILE_NAMES = (() => {
  const s = new Set();
  for (const b of BLOCKS) if (b && b.id !== 0) { s.add(b.tiles.top); s.add(b.tiles.side); s.add(b.tiles.bottom); }
  for (let i = 0; i < 6; i++) s.add('destroy_' + i);   // mining crack overlay stages (transparent with dark cracks)
  s.add('water_flow');                                   // optional animated/side water
  s.add('ghost');                                        // blueprint ghost block overlay (translucent cyan grid)
  return [...s, ...Object.keys(FOLIAGE_DETAILS)];
})();

export const isSolid = (id) => BLOCKS[id] ? BLOCKS[id].solid : false;
export const isOpaqueCube = (id) => { const b = BLOCKS[id]; return !!b && b.shape === 'cube' && b.render === 'opaque'; };
export const LOG_BLOCKS = new Set([B.LOG, B.SPRUCE_LOG, B.BIRCH_LOG]);
export const LEAF_BLOCKS = new Set([B.LEAVES, B.SPRUCE_LEAVES, B.BIRCH_LEAVES, B.ACACIA_LEAVES]);
/** Water of any kind (source, flowing, falling). */
export const WATER_IDS = new Uint8Array(256);
/** Flow level: 0 source / falling, 1..7 flowing, -1 not water. */
export const WATER_LEVEL = new Int8Array(256).fill(-1);
WATER_IDS[B.WATER] = 1; WATER_LEVEL[B.WATER] = 0;
WATER_IDS[B.WATER_FALL] = 1; WATER_LEVEL[B.WATER_FALL] = 0;
for (let l = 1; l <= 7; l++) { WATER_IDS[B['WATER_' + l]] = 1; WATER_LEVEL[B['WATER_' + l]] = l; }
export const WATER_FLOW = [B.WATER, B.WATER_1, B.WATER_2, B.WATER_3, B.WATER_4, B.WATER_5, B.WATER_6, B.WATER_7];
export const isWater = (id) => WATER_IDS[id] === 1;
export const MECHANISMS = [B.SHAFT, B.COGWHEEL, B.BELT, B.WATER_WHEEL, B.WINDMILL, B.STEAM_ENGINE, B.MECH_DRILL, B.MECH_SAW, B.CRUSHER, B.MECH_FAN, B.MECH_PISTON, B.TUNNEL_DRILL, B.CASING, B.PUMP, B.WASHER, B.KILN, B.STEEL_FURNACE, B.VEIN_MINER];
export const ORE_BLOCKS = new Set([B.COAL_ORE, B.IRON_ORE, B.GOLD_ORE, B.CRYSTAL_ORE, B.AMETHYST]);
// Blocks the player can pick in the build palette (in order).
export const PALETTE = [
  B.PLANKS, B.COBBLESTONE, B.STONE_BRICKS, B.LOG, B.TIMBER_FRAME, B.PLASTER, B.ROOF_TILES, B.THATCH,
  B.GLASS, B.TORCH, B.LANTERN, B.PALISADE, B.REINFORCED_WALL, B.DIRT, B.SAND, B.GRAVEL, B.PATH,
  B.MOSSY_COBBLE, B.DARK_STONE, B.BRICK, B.MARBLE, B.COPPER_ROOF, B.BRONZE_BLOCK, B.CONCRETE, B.STEEL_BLOCK, B.LAMP, B.HAZARD, B.SERVER, B.POLYMER,
  B.WATTLE, B.HIDE, B.MUDBRICK, B.SANDSTONE, B.SHINGLES, B.STUCCO, B.SLATE, B.CAST_IRON, B.CORRUGATED, B.WINDOW, B.PREFAB, B.ALUMINUM, B.GLASS_BLUE, B.LED, B.NEON, B.ENERGY_GLASS, B.NANO, B.LADDER, B.BED, B.OBSIDIAN, B.CRACKED_BRICKS, B.IRON_BARS, B.GOLD_BLOCK, B.BOOKSHELF, B.WORKBENCH, B.FURNACE, B.HAY_BALE, B.IRON_BLOCK, B.BANNER, B.ARCANE_TABLE,
];
