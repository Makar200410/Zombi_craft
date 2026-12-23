/** Apply host-owned clan council state to a joined hero and refresh any open diplomacy panel. */
export function syncClanCouncilDay(state, day, emit) {
  if (!Number.isInteger(day) || day === state.clanBoonDay) return false;
  state.clanBoonDay = day;
  emit?.('rivals:changed', {});
  return true;
}
