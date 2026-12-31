# 2026-12-31 — повторное подключение браузерной партии

## Done

- Added a stable invite-state helper that marks a closed WebRTC attempt as retryable.
- Added a visible «Повторить подключение» action to both host and guest browser invite panels. It reuses the current invitation for a guest and creates a fresh offer for the host, so stale codes do not have to be cleared manually.
- Added a Russian player-facing news entry at the start of `#news`.

## Verification

Run before publishing:

- `node --test src/*/*.test.js`
- `npm run build`

## Next run

- Check the PR and GitHub Actions first.
- Verify the new `#news` entry on the deployed public site after Pages publishes the commit.
