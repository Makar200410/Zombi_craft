/** Apply host-owned clan progress to a joined hero and refresh any open diplomacy panel. */
export function syncClanCouncilDay(state, day, goals, emit, rallyDay) {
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
  if (Number.isInteger(rallyDay) && rallyDay !== state.clanRallyDay) { state.clanRallyDay = rallyDay; changed = true; }
  if (changed) emit?.('rivals:changed', {});
  return changed;
}
