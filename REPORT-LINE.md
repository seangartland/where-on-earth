# Draw line thickness

Before (pre-ink main): `.draw-path { stroke: #ff4fa3; stroke-width: 6; filter: drop-shadow(0 0 5px rgba(255,79,163,.7)); }`

After merge with current main (ink colors preserved): `.draw-path { stroke: var(--draw-ink, #FF4D8D); stroke-width: 4; filter: drop-shadow(0 0 3px color-mix(in srgb, var(--draw-ink, #FF4D8D) 55%, transparent)); }`

Only the stroke width (6 to 4) and the glow (5px at .7 to 3px at .55) changed. The stroke color from the ink-colors build on main was preserved.

Suite result: full suite in woe-prod-deploy after the merge ran 337 tests, 337 passed, 0 failed. No conflict markers in source.
