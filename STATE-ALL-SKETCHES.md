# State: all sketches correction (resume lane, Opus)

Branch `all-sketches-2` in worktree woe-all-sketches-opus, based on main
95b616b. Resume from the newest commit on this branch; this file says which
groups are closed.

- [x] Reconcile partial onto 95b616b (patch applied clean; friends.js and
      sheet.js import lines hand-merged; see AUDIT-PARTIAL.md)
- [x] AUDIT-PARTIAL.md written
- [ ] 6 identity model (shared palette, migration, own colour, contrast)
- [ ] 2 far side culling (ring projector, both paths) + 5 seal tags
- [ ] 3 framing (single camera owner, truth-centered fit) + 4 async race
- [ ] 1 + 7 declutter (XP row, actions, reveal caption, Pin cuts, strip)
- [ ] 8 tests: baseline on clean 95b616b, touched suites serial
- [ ] strip measurement / capture
- [ ] REPORT-ALL-SKETCHES-2.md, delete PARTIAL-OVERLAP/

Test rule: only named suites, `node --test --test-concurrency=1 <file>`,
one at a time. Never the full parallel client suite.
