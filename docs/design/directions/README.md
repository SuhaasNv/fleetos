# Front-end design directions

| | |
|---|---|
| Status | Sprint 1, 2026-11-28. **Chosen: H Navy Studio (light)** (Q12, PD-15; G Showroom was chosen first and replaced the same day) |
| Canvas | Claude artifact "FleetOS design directions" (private to the owner) |
| Related | [Inspiration board](../inspiration/README.md) · [PRD experience principles](../../requirements/product-requirements.md#6-experience-principles) |

Copies of the eight homepage directions on the design canvas, kept here so they survive outside the artifact. Each file is a "Design Component" page (HTML with inline styles; `{{...}}` holes are filled from the script at the bottom). All are fluid pages built for 375, 768 and 1280 px; photos are labelled placeholders and listings are sample data (daily rate × 3 days + 9% GST).

| File | Direction | Type | Idea |
|---|---|---|---|
| `Main.dc.html` | A. Ledger | Geist, Geist Mono | Calm light navy, rounded white panels, hold timer card |
| `Night.dc.html` | B. Night Shift | Archivo (expanded) | Dark, single lime accent, sideways car rail, policy numbers |
| `Ticket.dc.html` | C. Boarding Pass | Fraunces, JetBrains Mono | Search as a rental pass, listings as ticket rows |
| `Spec.dc.html` | D. Spec Sheet | IBM Plex Sans Condensed, Plex Mono | Technical drawing, spec tables, price breakdown table |
| `Map.dc.html` | E. Map First | Bricolage Grotesque, Figtree | Results beside a pickup map |
| `Poster.dc.html` | F. Poster | Anton, Newsreader | The trip total as the headline |
| `Showroom.dc.html` | G. Showroom | Montserrat | Owner's favourite dark reference, adapted to FleetOS |
| `Studio.dc.html` | H. Navy Studio | Manrope | Owner's favourite light reference, adapted to FleetOS |

G and H follow the structure and feel of two Pinterest references the owner chose; they are original executions with FleetOS content, not copies of those designs.

An anti-slop audit (2026-11-28) removed invented opening hours, addresses, operator names and car dimensions, showed exact totals instead of rounded prices, fixed definition-list markup, raised touch targets to 44 px and removed the sticky map on phones. Not yet done: rendering checks at 375, 768 and 1280 px in a browser.

On 2026-11-28 H's header got the final logo ([brand](../brand/README.md)) and its hero and listing cards got real car cutouts ([cars](../photos/cars/README.md)): BMW M4 in the hero, Toyota Camry, Honda HR-V, Hyundai Tucson and Mercedes-Benz S-Class in the cards.
