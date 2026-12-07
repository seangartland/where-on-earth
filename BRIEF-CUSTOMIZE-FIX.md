# Brief: fix the Customize captures (design only, relaunch)

Workdir: this clone, branch customize-design. DESIGN ONLY: no app code changes. Zero em dashes.

The first lane produced MOCKUP-CUSTOMIZE.html and REPORT-CUSTOMIZE.md, but its captures in shots-customize/ are NOT real renders: capture.mjs draws colored rectangles with code (no text, no tile names, no readable seal, name, title, tabs, or equipped check) because Chromium failed to launch in its sandbox. Those placeholder images cannot be shown to Sean to pick an option. That is the incomplete work to fix.

Do this:
1. Keep MOCKUP-CUSTOMIZE.html unless a layout fix is needed to make the fold counts true. Verify its counts from the actual rendered layout at 390x700: A should show 9 banner tiles above the fold, B should show 6 whole banner tiles above the fold (third row below the fold). If the real render disagrees, fix the mockup or correct REPORT-CUSTOMIZE.md, and say which.
2. Produce REAL screenshots of the mockup at 390x700 for both concepts: shots-customize/banner-a.png (concept A) and shots-customize/banner-b.png (concept B). They must be actual browser renders of MOCKUP-CUSTOMIZE.html with readable text: Customize header, slim strip (A) / 110px band (B) with seal, name and title, the four tabs Seal / Titles / Banners / Ink, tile names, unlock conditions on locked tiles, and a gold equipped check on the equipped tile in A that is obvious without a preview.
   Try, in order, until one works: headless Chromium / Chrome with --no-sandbox --disable-gpu --disable-dev-shm-usage, Playwright or Puppeteer if already installed, or any other already-installed browser renderer on this machine. Do NOT write a custom raster / rectangle-drawing fallback. If no real renderer can run, stop, leave the placeholder files untouched, and write exactly that blocker into REPORT-CUSTOMIZE.md.
3. View both finished captures yourself and confirm: navy and gold identity, options start visibly higher than the current preview-first screens, equipped state obvious in A, B fold count matches the image.
4. Update REPORT-CUSTOMIZE.md if any count or claim changes. Keep zero em dashes.
5. Do not try to commit or push: the sandbox makes .git read-only. Leave all files in the workdir ready; the orchestrator will bank them.

Deliverables in the workdir: real shots-customize/banner-a.png and banner-b.png, a capture script that is a real browser capture (not a raster drawing), and REPORT-CUSTOMIZE.md consistent with the images.
