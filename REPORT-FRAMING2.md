# Draw reveal framing report

## Conversion boundary

`solveDrawRevealCap` remains entirely in the asset convention: it decodes
globe-local player stroke vectors to longitude and latitude, then combines
that drawing cap with the asset-backed target cap. The new,
explicitly-named `assetCapToGlobeCap` boundary runs after that solve and before
`frameRevealCap` is called by Draw mode. It converts the asset cap center with
`vectorToLonLat`, then `lonLatToGlobeVector`. `frameRevealCap` therefore now
receives the Three.js globe-local vector convention it consumes.

## Reveal-path convention audit

- Camera: this was the faulty crossing. The asset cap center had been passed
  directly to `frameRevealCap`, which treats its input as globe-local.
- Truth outline: correct. Draw mode decodes the asset target centroid with
  `vectorToLonLat`; outline construction converts the resulting longitude and
  latitude through `latLngToVec3`, the same globe-local convention used by the
  Three.js globe.
- Player stroke during reveal: correct after the camera boundary fix. Pointer
  hits are converted into globe-local vectors and saved as `completed.vectors`.
  Reveal-time and resize reprojection pass those vectors directly to
  `projectToScreen`; there is no asset conversion in that rendering path. The
  apparent displaced pink stroke came from the mirrored camera, not from a
  second stroke conversion.
- Results and restore: the Draw results screen ends the interaction and clears
  the screen-space path, so it does not render a globe stroke. Draw has no
  saved-reveal restore path. The live resize/render-loop reprojection above is
  the only retained-stroke reprojection path and remains globe-local.

Thus the camera, truth outline, and visible player stroke now all share the
same globe-space location.

## Dominican Republic check

With the real `assets/draw-targets.json` Dominican Republic target and a
synthetic globe-local stroke around longitude -70, latitude 19:

| framing state | decoded longitude | decoded latitude | radius |
| --- | ---: | ---: | ---: |
| Before conversion, interpreted by globe framing | +70.466° | 18.930° | 6.048° |
| After conversion | -70.466° | 18.930° | 6.048° |

The prior point is the Arabian Sea mirror; the corrected point is Dominican
Republic. A far globe-local stroke on the opposite side keeps the existing
target-favoring result, centered near Dominican Republic with a 6.048° cap.

## Tests

- `node --test test/draw-mode.test.mjs`: 10 passed.
- Added real-target near and far Dominican Republic framing regressions. Both
  decode the cap center using `globeVectorToLonLat`, require it near -70°, 19°,
  and require a radius below 25°.
