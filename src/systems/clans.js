// Strategic clans are derived from the existing treaty graph. Nothing new has to be written to a save:
// old worlds immediately get the same clan layout from their alliances and vassal ownership.
export const HOME_SIDE = 'P';

const DOCTRINES = [
  {
    id: 'merchants', name: 'Торговая лига',
    bonus: 'Богатство деревень растёт на 20% быстрее.',
    income: 1.2, buildCost: 1, training: 1, power: 1,
  },
  {
    id: 'builders', name: 'Союз зодчих',
    bonus: 'Здания и новые эпохи обходятся на 15% дешевле.',
    income: 1, buildCost: 0.85, training: 1, power: 1,
  },
  {
    id: 'warriors', name: 'Воинская дружина',
    bonus: 'Воины обучаются на 25% быстрее, сила войска выше на 15%.',
    income: 1, buildCost: 1, training: 1.25, power: 1.15,
  },
];

/** A doctrine is derived rather than saved, so old saves and network snapshots stay compatible. */
export function clanDoctrine(leader) {
  if (!leader || !Number.isInteger(leader.i)) return DOCTRINES[1];
  return DOCTRINES[((leader.i % DOCTRINES.length) + DOCTRINES.length) % DOCTRINES.length];
}

/** Player-facing shared objective for a doctrine. Progress is always an integer from 0 to 100. */
export function clanGoal(id, stats = {}) {
  let text, progress, current, target, unit;
  if (id === 'merchants') {
    target = Math.max(500, (stats.size || 1) * 500);
    text = `Собрать казну ${target}`;
    current = Math.max(0, stats.wealth || 0);
    progress = current / target * 100;
    unit = 'золота';
  } else if (id === 'warriors') {
    text = 'Стать сильнейшим кланом';
    target = Math.max(1, stats.strongestEnemy || 0);
    current = Math.max(0, stats.power || 0);
    progress = current / target * 100;
    unit = 'силы';
  } else {
    text = 'Развить все деревни до X эпохи';
    const tiers = stats.tiers?.length ? stats.tiers : [0];
    current = tiers.reduce((sum, tier) => sum + Math.max(0, Math.min(10, tier || 0)), 0);
    target = tiers.length * 10;
    progress = current / target * 100;
    unit = 'уровней эпох';
  }
  if (!Number.isFinite(target)) target = Math.max(1, (stats.size || 1) * 500);
  if (!Number.isFinite(current)) current = 0;
  return { text, progress: Math.max(0, Math.min(100, Math.round(progress))), current, target, unit };
}

/** Supplies a player village can request from its allies once per day. A completed goal doubles them forever. */
export function clanCouncilBoon(id, allies = 1, renowned = false) {
  const scale = Math.max(1, Math.min(3, allies | 0)) * (renowned ? 2 : 1);
  const prefix = renowned ? 'усиленные ' : '';
  if (id === 'merchants') return { label: renowned ? 'усиленные торговые караваны' : 'торговый караван', resources: { gold: 20 * scale } };
  if (id === 'warriors') return { label: prefix + 'военные припасы', resources: { food: 20 * scale, iron: 10 * scale } };
  return { label: prefix + 'строительные обозы', resources: { wood: 25 * scale, stone: 25 * scale } };
}

const validSide = (side, townCount) => side === HOME_SIDE || (Number.isInteger(side) && side >= 0 && side < townCount);

/**
 * Connected groups of the host village and rival towns. Alliances join groups, as does vassal ownership.
 * Sides are `P` (the host village) or a numeric rival-town index.
 */
export function allianceComponents(townCount, pacts = [], owners = []) {
  const sides = [HOME_SIDE, ...Array.from({ length: Math.max(0, townCount | 0) }, (_, i) => i)];
  const parent = new Map(sides.map(side => [side, side]));
  const find = (side) => {
    let root = side;
    while (parent.get(root) !== root) root = parent.get(root);
    while (parent.get(side) !== side) {
      const next = parent.get(side);
      parent.set(side, root);
      side = next;
    }
    return root;
  };
  const unite = (a, b) => {
    if (!validSide(a, townCount) || !validSide(b, townCount) || a === b) return;
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const key of pacts || []) {
    if (typeof key !== 'string') continue;
    const [left, right] = key.split(':');
    if (right === undefined) continue;
    const side = value => value === HOME_SIDE ? HOME_SIDE : /^\d+$/.test(value) ? Number(value) : null;
    unite(side(left), side(right));
  }
  for (let town = 0; town < townCount; town++) {
    const owner = owners[town];
    if (owner === 'player') unite(town, HOME_SIDE);
    else if (Number.isInteger(owner)) unite(town, owner);
  }

  const groups = new Map();
  for (const side of sides) {
    const root = find(side);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(side);
  }
  const rank = side => side === HOME_SIDE ? -1 : side;
  return [...groups.values()]
    .map(group => group.sort((a, b) => rank(a) - rank(b)))
    .sort((a, b) => rank(a[0]) - rank(b[0]));
}
