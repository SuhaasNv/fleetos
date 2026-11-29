# Design Inspiration

| | |
|---|---|
| Status | Collected 2026-11-28 (Sprint 1); visual direction chosen before Sprint 3 UI work |
| Related | [PRD experience principles](../../requirements/product-requirements.md#6-experience-principles) |

Reference screenshots collected by the owner from Pinterest. They are **inspiration only**: FleetOS takes layout ideas and patterns from them, never their branding, copy, photos or logos. The images are third-party work and are kept here for private reference.

## Files

Save the images in this folder with these names so the notes below line up:

| File | Source design | 
|---|---|
| `01-nextline-navy-light.jpg` | "Nextline" car import site, light grey-blue with navy |
| `02-circuitrent-blue.jpg` | "CircuitRent" car rental landing page, dark hero with blue accent |
| `03-ev-dark.jpg` | Dark electric-car dealer site |
| `04-emons-logistics-red.jpg` | "Emons" logistics site, red with isometric illustration |
| `05-wrennall-haulage.jpg` | "Wrennall Brothers" haulage site, red and black with torn-paper edges |
| `signin-sky-card-ebolt.jpg` | "Ebolt" sign-in card on a pale sky background (saved 2026-11-29, [pin source](https://i.pinimg.com/736x/16/93/bb/1693bb9d42cd16161f3069ea9af85eee.jpg)) |
| `signin-split-dark-uisocial.jpg` | "UISOCIAL" split sign-in: image panel left, form with Google button right (saved 2026-11-29, [pin source](https://i.pinimg.com/originals/bd/0b/bf/bd0bbf74f1f7f49b75fdda9a54b11c4b.jpg)) |
| `success-seal-badge-sheet.png` | Success bottom sheet: a scalloped ("seal") badge in light green with a dark green check, short title, one line, dark full-width button (shared in chat 2026-11-30) |
| `success-glow-all-set.png` | "All set" screen: small green check badge on a soft radial green glow, title and two short lines, one button (shared in chat 2026-11-30) |
| *(not found)* | Orange "Create an account" card with a testimonial panel; shared in chat on 2026-11-29, not found on Pinterest |

## What to take from each

### 01 Nextline (navy on light): strongest fit for the customer app
- Calm palette: very light blue-grey page, white rounded panels, deep navy for primary actions and headings. Feels premium without being loud.
- Large, light-weight headline type with generous line height.
- Primary button: navy pill with a separate square icon cell on the right (arrow). Distinctive and reusable.
- A real **filter panel** of selects in a grid with a one-line summary of the current selection: maps directly to FR-AVL-003.
- Vehicle cards: name and price on one line, small status pills (in stock, with VAT), large cut-out car image, "details" button. Maps to search results.
- Hero shows a few featured vehicles as small cards along the bottom edge.

### 02 CircuitRent (dark hero, blue accent)
- **Search bar overlapping the hero** with location, pickup date and pickup time fields and one Search button: the right shape for FleetOS's main entry point (FR-AVL-001). FleetOS adds return date and time.
- Category tabs (All, SUV, Sedan, Sport, Electric) above the results grid: maps to categories.
- Price chip on each card ("$780 / day"). FleetOS shows the **total for the chosen dates** instead (PD-10), with the daily rate secondary.
- Avoid: invented social-proof numbers ("125K+ active users", "4.9 from 15.5M people"). FleetOS has no real users, so it shows no such figures.

### 03 Dark EV site
- Good candidate for a **dark theme** of the same system.
- Spec row on each vehicle card (three figures with small labels underneath). For FleetOS: seats, transmission, fuel or luggage.
- Outlined secondary buttons on dark; thin dividers; restrained use of colour.
- Same caution on the "10+ years, 5000+ customers" stats row: decorative numbers are not used.

### 04 Emons (logistics, red)
- Better suited to fleet and operations than to a consumer marketplace.
- Idea worth keeping: a strip of "service" tiles with small vehicle illustrations, which could become category icons.
- Strong single brand colour used sparingly on white.

### 05 Wrennall Brothers (haulage, red and black)
- Dated style (torn-paper edges, grunge textures, all-caps condensed type) that would work against a premium SaaS feel. Treated as a reference for what to avoid, except perhaps a condensed display face for large numbers in dashboards.

## Decision (2026-11-28)

The owner chose **H Navy Studio**, the light direction adapted from reference 01 (after first picking G Showroom, adapted from reference 03), after seeing eight directions on the design canvas (see [design directions](../directions/README.md)). The options below are kept for history.

## Options that were proposed

| Option | Description | Used for |
|---|---|---|
| A (recommended) | 01's light navy system: light grey-blue background, white rounded panels, navy primary, one accent for status. 02's overlapping search bar and category tabs. 03's spec row on cards. | Customer app, with the same tokens powering the dashboards in a denser layout |
| B | 03's dark system for the customer app, light dashboards | Bolder, more "automotive showroom", harder to keep accessible |
| C | A, plus a dark theme derived from 03 | Most work; dark theme could be a Sprint 8 stretch goal |

The chosen option becomes the design tokens in Sprint 2 and the shared component library from Sprint 3.

### Sign-in references (2026-11-29, owner request: "sign-in page something like this, with Google SSO")
- **Ebolt sky card** (primary reference): a single centred card on a soft sky gradient with faint concentric arcs; an icon tile above a short title and one-line subtitle; inputs with leading icons and a show/hide eye on the password; "Forgot password?" right-aligned; a dark full-width primary button; a dotted "or" divider and social buttons. For FleetOS: the sky becomes the H Navy Studio pale blue-grey (#E9EEF4 to white), the primary button is navy, and the only social button is Google.
- **UISOCIAL split**: an image panel beside the form, "Login with Google" as a full-width outline button above the primary action. For FleetOS on wide screens, a car cutout can sit in a side panel; the form keeps one column.
- **Orange create-account** (not saved): a calm, wide sign-up card with the form on the left and a visual on the right. Its testimonial and statistics are invented marketing copy; FleetOS does not copy that.

### Success-state references (2026-11-30)
- **Seal badge**: a large scalloped badge (light green fill, dark green check) instead of a small square tile, so success reads at a glance. FleetOS uses it for result screens such as "Email verified", in its own success green (#1F6B3A on light green).
- **Glow**: a soft radial green light behind the badge and a calm, centred title with one or two short lines and a single action.
