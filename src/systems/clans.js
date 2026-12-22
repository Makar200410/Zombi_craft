// Strategic clans are derived from the existing treaty graph. Nothing new has to be written to a save:
// old worlds immediately get the same clan layout from their alliances and vassal ownership.
export const HOME_SIDE = 'P';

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
