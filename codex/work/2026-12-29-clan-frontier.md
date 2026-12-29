# 2026-12-29 — clan frontier overview

## Completed

- Built on the pending territory-control PR branch.
- Added a derived `clanFrontier()` summary that counts distinct hostile clan blocs, not individual towns.
- Added the frontier count to the browser diplomacy panel beside clan power and controlled settlements.
- Added a Russian player-facing news entry dated 29 December 2026.
- Added unit coverage for alliance members sharing one hostile frontier.
- Sent territory and hostile-frontier facts in the ruler's browser siege snapshot.
- The joined ruler's «Соседи» panel now shows the same clan control/frontier briefing as the host.

## Verification

- Run `node --test src/*/*.test.js` and `npm run build` from the repository root.
- Push one commit to `codex/autopublish/2026-12-29-clan-frontier` and open a PR into `claude/sandbox-rts-magic-zombies-kki7it`.
- After deployment, check `https://makar200410.github.io/Zombi_craft/#news` for `#news-clan-frontier`.

## Next run

Check this PR's GitHub Actions and the public news page first. If deployed, continue with a browser two-player improvement around shared village commands or diplomacy offers.
