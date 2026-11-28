# FleetOS logo guidelines

| | |
|---|---|
| Version | 1.0 |
| Date | 2026-11-28 |
| Chosen concept | A, "Booked F" (owner decision, 2026-11-28) |
| Related | [Design tokens](../tokens.md), [Design directions](../directions/README.md) (H Navy Studio) |

## 1. The logo

**Idea:** an F whose middle bar is a separate block, a booked slot held inside the frame. It stands for the one thing FleetOS promises: the car you book is held for you and never double-booked.

![Horizontal lockup](logo/fleetos-horizontal.png)

| Version | File | Use it for |
|---|---|---|
| Horizontal (primary) | `logo/fleetos-horizontal.svg` | App headers, website, documents |
| Stacked | `logo/fleetos-stacked.svg` | Square spaces: splash screens, social avatars with name |
| Symbol | `logo/fleetos-symbol.svg` | App icon, avatar, anywhere the name is already shown |
| Symbol, small-size cut | `logo/fleetos-symbol-small.svg` | 16 to 32 px only (favicon); heavier block and wider gap |
| Wordmark | `logo/fleetos-wordmark.svg` | Where the symbol is already present nearby |
| Reversed | `logo/fleetos-horizontal-reversed.svg` | White on navy, with its own padding |

One-colour versions (black, white, navy) of every lockup are in `logo/variants/`, as SVG and PNG. The web icon set (favicon.ico, favicon.svg with a light fill in dark mode, Apple touch icon, PWA icons, `site.webmanifest`, `head-snippet.html`) is in `web/`.

The wordmark is Manrope 700 (SIL Open Font License), converted to outlines with tracking of −0.02 em. Never retype it. `logo/build.py` regenerates every master from the geometry; it needs `fontTools` and a local copy of Manrope as `manrope.woff2`.

## 2. Construction

- Canvas 256 × 256, built on a 16-unit grid.
- Frame: stem 56 wide, top bar 56 tall, corner radius 16.
- Booked block: 64 × 48, radius 14, separated from the frame by a 24-unit gap.
- Horizontal lockup: the wordmark's cap height (104) is centred on the symbol's middle; the gap between symbol and wordmark is 92 units.

## 3. Clear space

Keep a clear zone of **one block height** (the height of the booked block, 48 units at 256) around the logo on every side. The zone scales with the logo.

## 4. Minimum size

| Version | Screen | Print |
|---|---|---|
| Horizontal | 96 px wide | 25 mm wide |
| Stacked | 64 px wide | 18 mm wide |
| Symbol | 24 px; below that use the small-size cut | 6 mm |
| Small-size cut | 16 px | not for print |

## 5. Colour

| Name | HEX | RGB | CMYK (approx.) | Role |
|---|---|---|---|---|
| Navy | #0D2147 | 13, 33, 71 | C82 M54 Y0 K72 | Logo colour, primary actions |
| Panel | #E9EEF4 | 233, 238, 244 | C5 M2 Y0 K4 | Light backgrounds, dark-mode favicon fill |
| White | #FFFFFF | 255, 255, 255 | 0, 0, 0, 0 | Reversed logo |

CMYK values are converted from RGB; ask the printer for a proof and a matching Pantone before any print run.

**Approved logo and background pairs:** navy on white · navy on Panel · white on navy · black on white (one-colour printing). On photos, use the white or navy version on a calm area of the image, or place the logo on a white or navy container.

All approved pairs pass WCAG 2.2 contrast for graphics (3:1); navy on white is 15.8:1 and navy on Panel 13.6:1.

## 6. Don't

- Stretch, squash or rotate the logo.
- Recolour it outside the palette, or add gradients, shadows or outlines.
- Move, resize or rejoin the booked block; the gap is the idea.
- Rearrange the lockups or change the space between symbol and wordmark.
- Place it on busy backgrounds without a container.
- Retype the wordmark in a font.
- Use the small-size cut above 32 px or the standard symbol below 24 px.

## 7. Presentation board

`board/slide-01.png` to `slide-05.png`: the brief, the concept with its rationale, six mockups (website, app icon, browser tab, rental counter sign, business cards, staff badge) and next steps. The names and the domain on the mockups are placeholders.

## 8. Test results (2026-11-28)

| Test | Result |
|---|---|
| SVG audit (logo-design skill) | Symbol 100, small cut 100, horizontal 98, stacked 89 (the only warning is a glyph edge in Manrope's lettering, expected for type) |
| 16, 32 and 48 px | F and the block stay distinct with the small-size cut |
| One colour, reversed on navy | Pass |
| Mirror and rotate 180° | No unintended reading |

## 9. Open items

- Trademark search before public launch (not done; needs a professional search).
- Concepts B and C remain in `logo-concepts/` for the record.
