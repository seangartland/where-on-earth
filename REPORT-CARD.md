# Draw reveal card follow-up

## D. Next round button

The Next round button now shares the reveal card header with the target name and total score. It remains a 48px tap target, is right aligned inside the card padding, and no longer occupies its own row. Its existing loading visibility and round-five See results label are unchanged.

## E. Scoring

Scoring now begins at submission, before camera travel. The card displays it only after the camera-arrival callback starts the truth outline and that outline's completion callback fires. There is no fixed scoring delay.

I measured the real `scoreDrawing` path after a warm-up, using a perfect target silhouette for Afghanistan (262 points) and Sahara Desert, the largest extent in the pool (814 points). Ten samples averaged 38.1ms and 23.7ms respectively. The fix caps the raster shape comparison at 128 outline points and uses an 8 by 8 raster for the default game path; exact spherical size and location scoring are unchanged. Re-measure on the destination device is recommended, but this removes the former multi-second large-silhouette path.

## Phone checks for Sean

Verify the header button's visual alignment, safe-area spacing, and touch target on the phone. Also verify the score becomes visible immediately after the outline finishes on a few country and extent rounds.

## F. Component line layout

The reveal card now displays the three component scores on the 1,000-point scale. Its subtitles provide the size fact, shape similarity percentage, and rounded center-to-center distance.
