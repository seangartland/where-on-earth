# Resume brief: home Passport level swap (relaunch after session limit)

Workdir: this clone, branch home-passport-level. Read BRIEF-LEVEL.md first; it is the full spec.

State found by the check-back on 2026-12-06 about 15:15 PT:

- The first lane died on the Claude session limit (run-level.log says: session limit, resets 3pm PT). That limit has now reset.
- The implementation in src/meta/passport.js and src/styles/game.css was LOST: both files are back at HEAD (the old counts line is still at passport.js line 1350 and there are no passport-level rules in game.css). Do not assume any src change survived.
- What DID survive: the updated test in test/passport-summary.test.mjs (it already asserts the new level markup and will fail until the src change lands), the capture harness in shots-level/capture.mjs, and captures home-level-844.png and home-level-700.png plus shots-level/report.json from the brief implementation (LEVEL 7, gold rgb(231,191,114), fill 46.6667 percent, 480 XP to Level 8, no counts line, passport height 142, no page errors). Those captures prove the design but were taken from code that is no longer in the tree, so you MUST re-run the capture harness in the foreground after re-implementing and confirm the same verdicts against the final code.
- A stray generatedAt-only change to assets/draw-targets.json was reverted by the check-back. If the test suite regenerates it again, revert it before committing; it is not part of this change.

Do, in order:

1. Implement the BRIEF-LEVEL.md change in src/meta/passport.js and src/styles/game.css exactly as specced (level block from the existing refreshHomeProgression profile fetch, no second fetch, no counts fallback when signed out, remove dead passportEls.found and passportEls.earned writes if unused, keep the Passport screen stats grid untouched, gold bar about 4px, card height close to the old one).
2. Run node --check on changed JS and the full suite: node --test test/*.test.mjs. Only acceptable failures: the 3 pre-existing sharp image-mirror files. The already-updated passport-summary test must pass.
3. Run the capture harness in the FOREGROUND: node shots-level/capture.mjs. Never background it. Confirm report.json again shows LEVEL 7, gold color, fill about 46.7 percent, 480 XP to Level 8, hasCountsLine false, passportHeight about 142, pageErrors empty.
4. Write REPORT-LEVEL-SWAP.md: what changed, test results, capture verdicts. No em dashes anywhere, including code comments.
5. Commit in small phases and push to the github remote on branch home-passport-level. If the sandbox blocks .git writes, leave the work in the tree and say so in the report.
6. No deploy. The orchestrator merges and deploys.
