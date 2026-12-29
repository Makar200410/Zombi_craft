// Each design is assembled from regular blocks. Coordinates are in the player's
// local frame (right, up, forward), with the drill over the selected ground.
import { B, BLOCKS, WATER_IDS } from '../core/blocks.js';
import { AGES } from './ages.js';

function design(name, icon, description, power, parts) {
  const cost = {}, counts = new Map();
  let age = 0;
  for (const [, , , id] of parts) {
    const part = BLOCKS[id];
    counts.set(id, (counts.get(id) || 0) + 1);
    age = Math.max(age, part.minAge || 0);
    for (const [key, n] of Object.entries(part.cost)) cost[key] = (cost[key] || 0) + n;
  }
  return { name, icon, description, power, parts, cost, age, counts };
}

export const INSTALLATIONS = [
  design('Речной бур', B.WATER_WHEEL,
    'Поставьте бур на берегу лицом к воде. Колесо в двух блоках впереди должно касаться воды. Бурит вниз на 64 блока.',
    'Вода · 16–32 об/мин', [
      [0,0,0,B.MECH_DRILL], [0,1,0,B.SHAFT], [0,1,1,B.SHAFT], [0,1,2,B.COGWHEEL], [0,0,2,B.WATER_WHEEL],
    ]),
  design('Ветровая буровая', B.WINDMILL,
    'Два ротора приводят в движение вертикальный бур. Выберите открытое место. Чем выше участок, тем быстрее добыча.',
    'Ветер · без топлива', [
      [0,0,0,B.MECH_DRILL], [0,1,0,B.SHAFT], [0,2,0,B.SHAFT], [0,3,0,B.SHAFT],
      [0,4,0,B.COGWHEEL], [-1,4,0,B.WINDMILL], [1,4,0,B.WINDMILL],
    ]),
  design('Паровой карьер', B.STEAM_ENGINE,
    'Две шестерни над буром открывают забой 3×3. Справа от шахты двигатель питает бур и дробилку. Дробилка берёт железную и золотую руду со склада и возвращает металл.',
    '1 уголь за 20 с · 64 об/мин', [
      [0,0,0,B.MECH_DRILL], [0,1,0,B.COGWHEEL], [0,2,0,B.COGWHEEL],
      [1,2,0,B.SHAFT], [2,2,0,B.COGWHEEL], [2,1,0,B.SHAFT],
      [2,0,0,B.STEAM_ENGINE], [3,0,0,B.CRUSHER],
    ]),
  design('Речная промывка', B.WASHER,
    'На берегу повернитесь к воде. В двух блоках впереди разместятся насос и два колеса. Барабан берёт 8 камня со склада и возвращает 1 железную руду.',
    'Вода · 16–32 об/мин', [
      [0,0,0,B.WASHER], [0,1,0,B.SHAFT], [0,1,1,B.SHAFT], [0,1,2,B.COGWHEEL],
      [0,0,2,B.PUMP], [-1,0,2,B.WATER_WHEEL], [1,0,2,B.WATER_WHEEL],
      [-1,1,2,B.SHAFT], [1,1,2,B.SHAFT],
    ]),
  design('Сталелитейный цех', B.STEEL_FURNACE,
    'Паровой привод питает углевыжигательную печь, дробилку и сталеплавильную печь. Загрузите на склад древесину, железную руду и стартовый уголь. Каждые 2 железа и 1 уголь дают 1 сталь.',
    'Пар · нагрузка 14/16', [
      [0,0,0,B.STEAM_ENGINE], [-1,0,0,B.KILN], [1,0,0,B.CRUSHER], [2,0,0,B.STEEL_FURNACE],
      [-1,1,0,B.SHAFT], [0,1,0,B.COGWHEEL], [1,1,0,B.SHAFT], [2,1,0,B.SHAFT],
    ]),
];

export function unavailable(game, design) {
  if (game.net?.isClient) return 'Установки собирает ведущий игры';
  if (game.state.age < design.age) return AGES[design.age].name;
  if (!game.state.canAfford(design.cost)) return 'Не хватает ресурсов';
  return '';
}

const sides = [[1,0,0], [-1,0,0], [0,1,0], [0,-1,0], [0,0,1], [0,0,-1]];
function obstacle(game, parts) {
  const w = game.world;
  // Check all nine surface cells before committing a geared quarry. A
  // neighbouring foundation or an edited block would stop it on its first pass.
  if (parts[0].id === B.MECH_DRILL && parts.some(part => part.id === B.STEAM_ENGINE)) {
    const head = parts[0];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const x = head.x + i, y = head.y - 1, z = head.z + j;
      if (!w.isGenerated(x, z) || !w.inBounds(x, y, z)) return 'Выберите участок в пределах карты';
      if (game.village?.buildingAt(x, y, z) || game.village?.buildingAt(x, y+1, z)) return 'Карьер 3×3 задевает здание';
      const id = w.getBlock(x, y, z);
      if (WATER_IDS[id] || id === B.LAVA || id === B.CHEST || id === B.SPAWNER || id === B.BEDROCK ||
          (id !== B.AIR && w.changes?.has(w.index(x, y, z)))) return 'Для карьера нужен свободный участок грунта 3×3';
    }
  }
  for (const { x, y, z, id } of parts) {
    if (!w.inBounds(x, y, z) || !w.isGenerated(x, z)) return 'Участок за пределами загруженной местности';
    const cur = w.getBlock(x, y, z);
    if ((cur !== B.AIR && cur !== B.TALL_GRASS) || game.village?.buildingAt(x, y, z)) return 'Освободите место под установку';
    if (game.player._entityInCell(x, y, z)) return 'Место занято персонажем';
    if ([B.MECH_DRILL, B.CRUSHER, B.STEAM_ENGINE, B.WASHER, B.KILN, B.STEEL_FURNACE].includes(id)) {
      if (!w.isSolid(x, y-1, z)) return 'Подберите ровную площадку';
      if (game.village?.buildingAt(x, y-1, z)) return 'Нельзя бурить под зданием';
    }
    if (id === B.PUMP && !sides.some(([i,j,k]) => WATER_IDS[w.getBlock(x+i, y+j, z+k)])) return 'Насос должен касаться воды';
    if (id === B.WATER_WHEEL && !sides.some(([i,j,k]) => WATER_IDS[w.getBlock(x+i, y+j, z+k)])) return 'Колесо должно касаться воды';
    if (id === B.WINDMILL && (w.getLight(x, y+1, z) >> 4) < 15) return 'Ветрякам нужно открытое небо';
    if (id === B.MECH_DRILL && sides.some(([i,j,k]) => BLOCKS[w.getBlock(x+i, y+j, z+k)]?.kinetic)) return 'Отодвиньте бур от других механизмов';
  }
  return '';
}

export function planInstallation(game, design, hit) {
  if (!hit) return { error: 'Наведите прицел на землю', parts: [] };
  const f = game.cameraRig.forward;
  const dx = Math.abs(f.x) > Math.abs(f.z) ? Math.sign(f.x) : 0;
  const dz = dx ? 0 : Math.sign(f.z) || 1;
  const base = hit.y + (hit.id === B.TALL_GRASS ? 0 : 1);
  const parts = design.parts.map(([right, up, forward, id]) => ({
    x: hit.x - right * dz + forward * dx, y: base + up, z: hit.z + right * dx + forward * dz, id,
  }));
  const error = unavailable(game, design) || obstacle(game, parts);
  return { parts, error };
}

export function assemble(game, design, hit) {
  // Revalidate at the click, since stock, actors or blocks may have changed during preview.
  const { parts, error } = planInstallation(game, design, hit);
  if (error) return error;
  if (!game.state.spend(design.cost)) return 'Не хватает ресурсов';
  for (const part of parts) {
    game.world.setBlock(part.x, part.y, part.z, part.id);
    game.bus.emit('block:placed', { ...part, by: 'player' });
  }
  game.state.stats.blocksPlaced += parts.length;
  game.audio?.play('place_block', { pos: parts[0] });
  return '';
}
