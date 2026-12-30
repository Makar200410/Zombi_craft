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

## This run — shared party roster

- Added a normalized party roster to browser `welcome` and recurring `snap` packets.
- The pause screen now shows every connected participant, their role (shared village, own village, or undead lord), and a connection dot for both host and guest.
- Guests can leave the friend's world directly from the pause network panel.
- Added unit coverage for roster sanitizing and Russian role labels.
- Added the dated player-facing entry `#news-party-roster` at the start of `#news`.

## Verification

- `node --test src/*/*.test.js` — 97/97 passed.
- `npm run build` — passed with only the repository's existing Vite ineffective-dynamic-import warnings.
- The first check required `npm install` because the fresh clone had no `node_modules`; after installation both checks passed.

## Next run

Check PR #31 and Actions first. If it remains pending, continue from this branch with a small browser-party improvement that does not duplicate the roster or diplomacy feed, such as explicit ready-state while a guest is still preparing a WebRTC answer.
