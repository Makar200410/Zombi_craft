# 2026-12-30 — browser co-op party clarity

## Completed

- Added a compact party roster to network snapshots and the pause menu.
- The roster names the host and guests and distinguishes a shared village, own village, and undead-lord role.
- Key shared-village orders now produce a broadcast confirmation for every connected player.
- Added the Russian player-facing news entry `#news-browser-party-commands`.

## Verification

- Run `node --test src/*/*.test.js` and `npm run build` from the repository root.
- Push one commit to `codex/autopublish/2026-12-30-browser-party-commands` and open a PR into `claude/sandbox-rts-magic-zombies-kki7it`.
- After deployment, check `https://makar200410.github.io/Zombi_craft/#news` for the dated entry.

## Next run

Check the pending frontier PR and its deployment first. If it is still pending, avoid duplicating its territory work; continue with a browser two-player improvement such as synchronized diplomacy feedback.
