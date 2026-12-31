# 2026-12-31 — понятный статус приглашения в браузерной партии

## Done

- Added a stable connection-status helper for browser WebRTC invitations.
- The host and guest invite panels now show a visible waiting/connected/closed indicator, so a player can tell whether the answer is still being prepared or the party is already ready.
- The indicator updates from the actual data-channel state and keeps the existing timeout reason when a connection fails.
- Added focused unit coverage and a player-facing Russian news entry.

## Verification

- `node --test src/*/*.test.js` — 114/114 passed.
- `npm run build` — passed with only the repository's existing Vite ineffective-dynamic-import warnings.

## Next run

- Check this PR and Actions first.
- If the PR is still pending, continue with a browser-party improvement that builds on the ready indicator without duplicating the open clan-roster work.
