# Paywall design sheet

Source of truth: shipped CSS, 2026-12-17. This is an extraction for G1 past-days, G2 gate, G3 pack line, G4 membership, and G5 settings—not a new visual system.

## Family rule

Commercial surfaces belong to the **main dark/glass + gold** family: `.glass` is the reusable dark surface and `.primary--gold` is the explicit gold action variant (`src/styles/game.css:328, 629-633`). Do not put a paywall on book paper merely because it is a sheet. Dusk Visa is explicitly for “in-book sheets and Passport pages”; warm stock is explicitly limited to postcards, envelopes, and pack flips (`game.css:14, 27`). Thus G1–G5 use the dark tokens below; use the Dusk Visa and postcard families only when a surface is actually inside those existing contexts.

## Colour

### Main dark/glass (G1–G5)

| Token / literal | Shipped value | Use |
| --- | --- | --- |
| hard-coded `.glass` | `rgba(5,12,29,.82)` | glass surface; 1px `rgba(var(--rgb-line),.22)` border, 18px 60px black shadow, inset white highlight (`game.css:328`) |
| `--gold` / `--rgb-gold` | `#ffc76a` / `255, 199, 106` | primary accent, selected/highlight states (`game.css:45-46`) |
| `--ink-hi`, `--ink`, `--ink-title`, `--ink-btn`, `--ink-alt`, `--ink-dim`, `--ink-body` | `#f5fbff`, `#f3f9ff`, `#f1f8ff`, `#ecf7ff`, `#eaf7ff`, `#dcefff`, `#cfe6ff` | bright-to-body text ladder (`game.css:47-53`) |
| `--rgb-muted`, `--rgb-mist`, `--rgb-line` | `193,224,250`; `198,226,250`; `157,211,255` | muted/mist text and alpha borders; e.g. captions use `rgba(var(--rgb-mist),.58)` (`game.css:54-56, 804`) |
| hard-coded `.primary--gold` end / ink | `#ff9f6a` / `#21152f` | gold gradient endpoint and dark button ink (`game.css:633`) |

### Dusk Visa book paper (Passport only)

| Token | Shipped value |
| --- | --- |
| `--mail-paper` | `linear-gradient(165deg, #cbd9e8 0%, #c2d2e3 45%, #b6c8dc 100%)` |
| `--mail-ink`, `--mail-ink-2`, `--mail-gold`, `--mail-stamp` | `#13254a`, `#34496a`, `#6b4a0e`, `#dde7f1` |
| `--mail-ring`, `--mail-edge`, `--mail-edge-strong`, `--mail-edge-shadow`, `--mail-rgb` | `2px solid rgba(19,37,74,.45)`; `rgba(19,37,74,.2)`; `rgba(19,37,74,.3)`; `rgba(5,12,29,.22)`; `19,37,74` |
| `--mail-edge-1`, `--mail-edge-2` | `#c6d5e5`, `#b9cadd` |

Root definitions are in `src/styles/game.css:14-26`. The Passport cover scopes a dark book variant (`.pp-cover`, `game.css:1765`); its page-edge component deliberately resets the edge pair and light ink/gold tokens (`.pp-cover .pp-page-edges`, `game.css:1781-1787`).

### Postcard / envelope (not paywall sheet chrome)

| Token | Shipped value |
| --- | --- |
| `--postcard-paper` | `linear-gradient(165deg, #efe5cc, #e2d3b0)` |
| `--postcard-ink`, `--postcard-ink-2`, `--postcard-gold`, `--postcard-stamp` | `#22355c`; `rgba(52,72,96,.78)`; `#b27c20`; `#f4ead2` |
| `--postcard-ring`, `--postcard-edge`, `--postcard-edge-strong`, `--postcard-edge-shadow` | `2px solid rgba(52,72,96,.45)`; `rgba(101,78,38,.18)`; `rgba(101,78,38,.25)`; `rgba(91,65,25,.08)` |
| `--postcard-edge-1`, `--postcard-edge-2`, `--postcard-rgb`, `--postcard-edge-rgb` | `#e9dfc6`; `#ddd0b2`; `52,72,96`; `101,78,38` |

Definitions: `game.css:27-40`; an envelope uses this family in `.pvp-lists .challenge-envelope` (`src/styles/pvp.css:42-48`).

## Type

- Display: `Luckiest Guy` (400), fallback `Arial Black`, sans-serif; `@font-face` at `game.css:1714`. Use for game/display headings: `.logotype`, pack title, and Passport page bar (`game.css:1715, 1724, 1790`).
- Condensed: `Oswald` (700), fallback `Arial Narrow`, sans-serif; `@font-face` at `game.css:1713`. Shipped for compact upper-case progress/status on the cover (`.pp-cover .xp-bar-top`, 11px, `.2em`; `game.css:1776`) and numeric postcard detail (`.ppd-closest-num`, 19px; `game.css:1947`).
- Body is the system stack and the scale is `--fs-micro` 10px, caption 11px, small 12px, body 13px, base 15px, title 17px, head 21px, display 25px (`game.css:74-81, 91`).
- Caps caption pattern: `.round-breakdown h2` is `--fs-caption` (11px), weight 800, `.11em` tracking, uppercase, with `0 0 6px` margin and `rgba(var(--rgb-mist),.58)` (`game.css:803-804`).

## Reusable patterns

- **Gold pill:** `.primary` is min 172 × 52px, `0 24px` padding, `999px` radius, weight 800; `.primary--gold` overlays `linear-gradient(135deg, var(--gold), #ff9f6a)` with `#21152f` ink (`game.css:629-633`).
- **Text link:** `.text-button` is transparent/borderless, muted, underlined with 3px underline offset, system `13px/1.4`, `8px` padding and 4px top margin (`game.css:815`).
- **Mail-paper panel:** `.pp-paper` uses `var(--mail-paper)`, `var(--mail-ink)`, 1px `rgba(var(--rgb-gold),.38)` border, 14px radius, `0 18px` plus 34px bottom padding, and `0 18px 60px rgba(5,12,29,.52)` shadow (`game.css:1788`).
- **Sheet:** bottom `.draw-sheet` is padded `14px 16px calc(safe-area + 22px)`, max-height 78%, and has `22px 22px 0 0` radius (`game.css:223-228`). Full cards are 440px max: results `20px 14px 18px` / 24px radius, settings `26px 18px 20px` / 24px (`game.css:368, 736`).
- **Close:** always compact × icon at top right—never a “Close” text button. `.icon-close` preserves a 44 × 44px target, 50% radius, no background, 28px glyph; fixed at top/right 6px; card contexts place it absolutely at 6px (`game.css:348-355`).

## Spacing & radii

Use the shipped values, not a new scale: 4/5/6/7/8/9/10/11/12/14/15/16/18/20/22/24px gaps/padding occur in the named patterns above. Panels: 14px internal control/card radius (`.settings-account`, `game.css:385`), 16px choice/card radius (`.expedition-choice`, `game.css:2140`), 24px sheet/card radius (`game.css:368,736`), and 999px actions/chips (`game.css:629,759`). Interactive controls are 44px minimum where shown (`.icon-close`, `game.css:352`; page-edge buttons, `game.css:1783`).

## Missing

No shipped CSS pattern specifically defines a paywall gate, purchase-pack line, membership plan comparison, or paid-settings row. Build those structures from the family, type, and patterns above; do not introduce untraceable tokens here.
