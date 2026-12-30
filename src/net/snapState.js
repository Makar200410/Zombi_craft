/** Apply host-owned clan progress to a joined hero and refresh any open diplomacy panel. */
export function syncClanCouncilDay(state, day, goals, emit) {
  let changed = false;
  if (Number.isInteger(day) && day !== state.clanBoonDay) { state.clanBoonDay = day; changed = true; }
  if (Array.isArray(goals)) {
    const next = new Set(goals.filter(id => ['merchants', 'builders', 'warriors'].includes(id)));
    const current = state.clanGoalsClaimed || new Set();
    if (next.size !== current.size || [...next].some(id => !current.has(id))) {
      state.clanGoalsClaimed = next;
      changed = true;
    }
  }
  if (changed) emit?.('rivals:changed', {});
  return changed;
}

/** Human-readable label for a diplomacy order shown to every connected player. */
export function diplomacyActionLabel(action) {
  return ({
    war: 'объявил(а) войну',
    ally: 'предложил(а) союз',
    peace: 'предложил(а) мир',
    unally: 'расторг(ла) союз',
    support: 'отправил(а) припасы союзнику',
    council: 'созвал(а) клановый совет',
    goal: 'завершил(а) цель клана',
    buy: 'принял(а) предложение о мире',
    answer: 'ответил(а) на дипломатическое предложение',
  })[action] || 'изменил(а) дипломатические отношения';
}

/** Stable Russian role labels for the browser-party roster. */
export function partyRoleLabel(role) {
  return ({ hero: 'общая деревня', rival: 'собственная деревня', horde: 'повелитель нежити' })[role] || 'участник';
}

/** Keep roster packets small and safe to render in the pause menu. */
export function normalizePartyRoster(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter(row => row && Number.isSafeInteger(row.id) && typeof row.name === 'string')
    .slice(0, 12)
    .map(row => ({
      id: row.id,
      name: row.name.slice(0, 20),
      role: ['hero', 'rival', 'horde'].includes(row.role) ? row.role : 'hero',
      town: typeof row.town === 'string' ? row.town.slice(0, 32) : null,
      connected: row.connected !== false,
    }));
}
