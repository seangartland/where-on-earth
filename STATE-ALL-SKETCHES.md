# State: all sketches correction (resume lane, Opus)

Branch `all-sketches-2` in worktree woe-all-sketches-opus, based on main
95b616b. Resume from the newest commit on this branch; this file says which
groups are closed.

- [x] Reconcile partial onto 95b616b (patch applied clean; friends.js and
      sheet.js import lines hand-merged; see AUDIT-PARTIAL.md)
- [x] AUDIT-PARTIAL.md written
- [x] 6 identity model (commit 1722bce)
- [x] 2 far side culling + 5 seal tags (commit 080f1c6)
- [x] 3 framing + 4 async race (commit 080f1c6)
- [x] 1 + 7 declutter incl. Pin headline (commits 080f1c6, 6387760)
- [x] 8 tests (commit below): all touched suites green except baseline failures (draw-mode 2, sketch-repeat 4), same names on clean 95b616b
- [x] strip measurement (5b22fdc): 394 -> 545px; full WebGL capture not run (memory under floor, harness entry removed)
- [x] REPORT-ALL-SKETCHES-2.md written; PARTIAL-OVERLAP/ deleted (merged)

Test rule: only named suites, `node --test --test-concurrency=1 <file>`,
one at a time. Never the full parallel client suite.
