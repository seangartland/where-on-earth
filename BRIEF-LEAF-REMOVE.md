# Brief: remove the Leaf Cluster achievement

Workdir: this clone, branch `leaf-cluster-remove`. Zero em
dashes anywhere.

Sean's ruling (2026-12-06 22:16 PT): remove the Leaf Cluster
achievement entirely. It is the seasonal entry
'thanksgiving-2026-leaf-cluster' ("Thanksgiving 2026: Leaf
Cluster", "Complete a Daily November 25-29", reward null) in
account-worker/src/progression.js, also referenced in the
Thanksgiving holiday id set near line 145 of the same file.

Do:
1. Remove the definition row and the holiday-set reference.
   Leave the other Thanksgiving 2026 achievements (harvest,
   grateful-traveler) untouched.
2. Check the earned-row path: users may already hold this
   achievement in the account D1 (player_achievements or its
   equivalent). Verify from the profile builder code that an
   earned id with no matching definition is filtered out
   safely (the profile's achievements list is built from the
   definitions), and that nothing else (counts, the
   Achievements page grid, the cabinet) breaks on the missing
   definition. If any surface would break, say so in the
   report instead of forcing it. Do NOT delete earned rows
   from production data; the definition removal is the change.
3. Check for client-side references (IDENTITY_CATALOG, seal or
   topper entries, tests) and remove only the ones that exist
   solely for this achievement.
4. Run the worker suite (one pre-existing invite-landing OG
   failure is acceptable) and the repo suite (only the 3
   pre-existing sharp failures acceptable). Add or update a
   test if the removal changes a count assertion.
5. Commit on this branch and push to the github remote (if the
   sandbox blocks git writes, leave the tree complete and say
   so). Write REPORT-LEAF-REMOVE.md: what was removed, the
   earned-row verdict with the code evidence, and test results.
   Do not deploy; the check-back merges and deploys.
