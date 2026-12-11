# Passport A report

Implemented the approved framed-book direction in `src/styles/game.css`.

## Changed

- Pages now sit inside the fixed navy cover: 10px horizontal inset and 8px
  vertical inset after safe-area clearance, with a 14px radius, gold inset
  rule, and `0 18px 60px rgba(0,0,0,.52)` shadow.
- Paper is `linear-gradient(165deg, #efe5cc, #e2d3b0)`.
  `--mail-stamp` is `#f4ead2`, used by the page bar and paper rows.
- Cover page edges now alternate `#e9dfc6` and `#ddd0b2`.
- Achievement backdrop is the site scrim: `rgba(5,12,29,.72)`.
- Cream-page rules in `.pp-paper` and `.pp-ach-*` now use the existing mail
  tokens where applicable: `--mail-paper`, `--mail-ink`, `--mail-ink-2`,
  `--mail-stamp`, and `--mail-gold`.
- The ID card and Customize pill were not changed.

## Fit and scrolling proof

No capture harness is available at the worktree root, so captures were not
made. CSS proves both 390x700 and 390x844 fit without screen scrolling:

- `.passport-screen` and `.pp-book` are fixed-height, `overflow: hidden`
  containers. The later `.passport-screen` rule overrides the earlier mobile
  `overflow-y: auto` declaration by source order.
- The cover remains a full-size `.pp-page` with `overflow: hidden`; its
  existing 700px height media rule keeps its compact layout.
- Only `.pp-paper` receives the inset and `overflow-y: auto`, preserving
  touch scrolling, `overscroll-behavior: contain`, and the sticky page bar
  inside the framed page. Its top/bottom bounds include safe-area insets.

## Verification

- `node --test test/achievement-badges.test.mjs test/achievement-seals.test.mjs test/achievements-page-wiring.test.mjs test/passport-summary.test.mjs test/passport-packs.test.mjs test/customize-passport-path.test.mjs`
  passed: 6/6.
- CSS contract check passed: 8/8 assertions for paper tokens, inset, rule,
  radius, shadow, edge tones, and modal scrim.
- Full suite: `node --test test/*.test.mjs` completed with 82 pass and 9
  pre-existing failures. The three image-mirror failures are
  `image-mirror-transcode`, `image-mirror-upload`, and
  `image-mirror-verify-image`, all due to unavailable `sharp`. The remaining
  seeded-deal/Daily fixture family failures are `daily-draw-save-e2e`,
  `daily-draw`, `draw-mode`, `draw-pool-loading`, `draw-small-mode`, and
  `sketch-repeat`; the direct Daily import error is missing
  `DRAW_SEED_VERSION`. No failures were addressed or added by this CSS pass.
