# 2026-12-31 — actionable clan goal tracker

## Done

- `clanGoal()` now exposes bounded `current`, `target`, and `unit` values in addition to the existing percentage and text.
- The «Соседи» panel shows a real `current / target` summary and a progress bar for the host clan and for a joined town ruler.
- Added a Russian public-news entry at the start of `#news`.
- Added unit tests for merchant, builder, and zero-strength warrior goals.

## Verification

Run before commit:

- `node --test src/*/*.test.js`
- `npm run build`

## Next run

Check the PR and Actions, then verify the new `#news` entry on the public site. Avoid re-implementing the open party-roster PR unless it is merged into the base branch.
