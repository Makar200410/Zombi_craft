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

export function partyRoleLabel(role) {
  return ({ hero: 'общая деревня', rival: 'собственная деревня', horde: 'повелитель нежити' })[role] || 'участник';
}

/** A compact lobby summary for the pause screen. A connected row is ready to play. */
export function partyReadiness(rows) {
  const roster = normalizePartyRoster(rows);
  return {
    connected: roster.filter(row => row.connected).length,
    total: roster.length,
    ready: roster.length > 0 && roster.every(row => row.connected),
  };
}

/** Keep the party panel safe and small when it is sent over the network. */
export function normalizePartyRoster(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter(row => row && Number.isSafeInteger(row.id) && typeof row.name === 'string').slice(0, 12).map(row => ({
    id: row.id, name: row.name.slice(0, 20), role: ['hero', 'rival', 'horde'].includes(row.role) ? row.role : 'hero',
    town: typeof row.town === 'string' ? row.town.slice(0, 32) : null,
    clan: typeof row.clan === 'string' ? row.clan.slice(0, 40) : null,
    doctrine: typeof row.doctrine === 'string' ? row.doctrine.slice(0, 40) : null,
    goal: typeof row.goal === 'string' ? row.goal.slice(0, 80) : null,
    goalProgress: Number.isFinite(row.goalProgress) ? Math.max(0, Math.min(100, Math.round(row.goalProgress))) : null,
    connected: row.connected !== false,
  }));
}
