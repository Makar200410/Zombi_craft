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
