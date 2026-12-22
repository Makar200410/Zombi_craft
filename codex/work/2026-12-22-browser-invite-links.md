# Browser invite links — implementation plan

Goal: make the first browser co-op session easier by letting a host send one link that opens the guest directly on the multiplayer screen with the WebRTC invitation already filled in.

Approach: keep the existing private, serverless WebRTC handshake. Put the offer in the URL fragment so it is not sent to GitHub Pages, validate it with the same decoder as pasted codes, and retain the existing copy/paste code path as a fallback. Resume the unfinished clan-aid change from `codex/work/clan-aid` in the same tested release.

- [x] Add failing tests for invitation URL creation, fragment parsing, validation, and unrelated fragments.
- [x] Implement URL helpers and preserve the current manual invitation format.
- [x] Open invitation links directly on the network page, prefill the offer, and add a host button to copy the link.
- [x] Integrate and verify the staged AI clan-aid change.
- [x] Publish one concise Russian news entry for the player-visible changes.
- [x] Run `node --test src/*/*.test.js` and `npm run build` (35/35 tests passed; production build completed).
- [ ] Commit once, push `codex/autopublish/browser-invite-links`, open a PR to `claude/sandbox-rts-magic-zombies-kki7it`, and check Actions/publication state.
