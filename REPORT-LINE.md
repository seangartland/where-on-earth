# Draw line thickness

Before: `.draw-path { stroke: #ff4fa3; stroke-width: 6; filter: drop-shadow(0 0 5px rgba(255,79,163,.7)); }`

After: `.draw-path { stroke: #ff4fa3; stroke-width: 4; filter: drop-shadow(0 0 3px rgba(255,79,163,.55)); }`

Suite result: `node --test "test/*.mjs"` ran 313 tests: 310 passed and 3 failed because the environment cannot resolve the `sharp` package required by the image-mirror tests.
