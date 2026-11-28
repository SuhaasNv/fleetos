# Design Tokens: H Navy Studio

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Source of truth | [tokens.json](tokens.json) (W3C Design Tokens format); copied into `packages/ui-tokens` in Part B and turned into CSS variables and a Tailwind theme |
| Related | [PD-15](../requirements/product-requirements.md#4-product-decisions) · [Design directions](directions/README.md) · [NFR-USE](../requirements/non-functional-requirements.md) |

Design tokens are the named values (colours, type, spacing, radii) every component uses instead of raw numbers. Changing a token changes every screen consistently, and the three apps stay one product.

## 1. Colour, with measured contrast

Ratios computed with the WCAG 2.2 formula on 2026-11-28. Normal text needs 4.5:1, large text (24px, or 18.66px bold) 3:1, control boundaries 3:1.

| Token | Value | Used for | Contrast |
|---|---|---|---|
| `bg.page` | #FFFFFF | Page background | |
| `bg.panel` | #E9EEF4 | Hero panel, filter panel, cards | |
| `bg.panel-strong` | #DCE3EC | Segmented nav track, chips | |
| `bg.inverse` / `action.primary` | #0D2147 | Primary buttons, featured card | White text 15.84:1 |
| `text.primary` | #0D2147 | Headings, body, prices | 15.84 on page, 13.58 on panel, 12.25 on panel-strong |
| `text.secondary` | #34476A | Paragraphs | 9.31 on page, 7.98 on panel |
| `text.muted` | #4C607F | Labels, captions (smallest allowed) | 6.39 on page, 5.48 on panel |
| `text.display-soft` | #5D7393 | Second tone in large headlines **only** | 4.84 on page, **4.15 on panel: large text only** |
| `text.on-inverse-muted` | #C3CEE0 | Secondary text on navy | 9.98 |
| `border.control` | #7A8BA6 | Input and outline-button borders | 3.46 on page |
| `border.decorative` | #DCE3EC | Dividers only | 2.06 (not allowed as a control's only boundary) |
| `action.focus` | #1D4ED8 | 2px focus ring with 2px offset | 6.7 on page |
| Status pairs | success #1F6B3A on #E6F4EA, warning #8A4B08 on #FDF1E3, danger #A3261B on #FBE9E7 | Badges, alerts | 5.74, 6.10, 6.28 |

**Booking status badges** always pair colour with a text label: `PENDING_PAYMENT` warning "Waiting for payment", `CONFIRMED` success "Confirmed", `ACTIVE` info "On the road", `COMPLETED` neutral "Completed", `CANCELLED` / `EXPIRED` / `PAYMENT_FAILED` danger with their own labels.

## 2. Type

One family, **Manrope**, loaded from Google Fonts with a system fallback.

| Token | Size | Weight | Use |
|---|---|---|---|
| `type.display-xl` | 40 to 72px fluid | 400, tracking −0.04em | Hero headline |
| `type.display-l` | 36 to 56px fluid | 400 | Section headlines ("Find your car") |
| `type.heading-1` | 28px | 500 | Page titles in dashboards |
| `type.heading-2` | 20px | 500 | Card and panel titles |
| `type.heading-3` | 16px | 500 | Small headings |
| `type.body` | 16px / 1.55 | 400 | Body text (raised from the mockup's 13 to 14px, per the design audit) |
| `type.body-small` | 14px | 400 | Secondary text, dense tables |
| `type.label` | 13px | 500 | Form labels |
| `type.caption` | 12px | 400 | Captions, chips; the minimum size anywhere |
| `type.price` | 22px | 600 | Totals on cards |

## 3. Space, radius, size, motion

| Group | Values |
|---|---|
| Space (4px base) | 4, 8, 12, 16, 20, 24, 32, 40, 56, 80; page gutter `clamp(16px, 3vw, 32px)` |
| Radius | chip 8, control 12, button 16, card 24, panel 32 (hero and filter panels only, per the design audit) |
| Size | touch target 44, control height 46, button height 50, table row 44, content max 1280 |
| Motion | 150ms and 250ms with `cubic-bezier(0.2, 0, 0, 1)`; all motion off under `prefers-reduced-motion` |

## 4. Core components (built in Sprint 3 onward)

| Component | Spec |
|---|---|
| Primary button | Navy fill, white label, radius 16, height 50, with the white 40px arrow cell (radius 11) on the right; hover `action.primary-hover` |
| Secondary button | White or `bg.panel-strong` fill, navy label, `border.control` outline when on white |
| Segmented navigation | Track `bg.panel-strong`, radius 12, items 44px tall, active item navy fill with white text |
| Input and select | White fill on panels, `border.control` on white backgrounds, radius 12, height 46, label above in `type.label` |
| Chip / filter toggle | Height 44 (touch), radius 12, `aria-pressed` for state |
| Car card | `bg.panel`, radius 24, padding 18; name and period, tags (caption), photo, daily rate (caption), total (`type.price`), details button with arrow cell |
| Table (dashboards) | 44px rows, `type.body-small`, sticky header, server-side pagination, horizontal scroll box at phone width |
| Badge | Status pairs above, radius 8, caption size, always a text label |

## 5. Dashboards

The fleet and admin dashboards use the same tokens with denser spacing (space 2 to 4 inside components, `type.body-small` for tables) and the same light theme. No dark theme in Release 1.
