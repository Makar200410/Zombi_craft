# 2026-12-30 — live diplomacy for browser parties

## Completed

- Added a shared diplomacy feed for browser multiplayer: a changed order from a joined hero is broadcast to all connected players.
- Sent the updated clan and rival snapshot immediately after a successful remote diplomacy order, while keeping the existing debounced snapshot as a recovery path.
- Added stable Russian labels and unit coverage for the shared feed.
- Added the player-facing `#news-live-diplomacy` entry.

## Verification

- Run `node --test src/*/*.test.js` and `npm run build` from the repository root.
- Push one commit to `codex/autopublish/2026-12-30-live-diplomacy` and open a PR into `claude/sandbox-rts-magic-zombies-kki7it`.
- After deployment, check `https://makar200410.github.io/Zombi_craft/#news` for the dated entry.

## Next run

Check the open browser-party PRs and Actions status first. If this PR is still pending, continue with another non-duplicating two-player improvement, such as a shared ready/connection status for the party roster.
