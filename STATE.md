# Draw mode build state

## Phase 1: target data

- Status: complete
- Added a deterministic pool builder using the shipped topology and extent assets.
- Drawable truth is the largest connected outer component with holes filled. Each record documents its reduction.
- Russia and Antarctica are excluded editorially. Lines, silhouettes below 25,000 km2, and caps over 80 degrees are rejected with explicit reasons.
- Generated pool and human-readable report are current.
- Verification: `node --test "test/*.mjs"`, 307 passed, 0 failed.
- Pool result: 177 eligible targets and 178 rejected records.
