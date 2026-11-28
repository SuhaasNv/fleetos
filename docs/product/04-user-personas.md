# User Personas

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Stakeholders](03-stakeholders.md) · [Journeys](05-user-journeys.md) · [Functional requirements](../requirements/functional-requirements.md) |

Personas are fictional and based on assumptions, not interviews. They exist so that requirements and design choices can be checked against a concrete person ("would Lin be able to do this at a busy counter?"). Requirement IDs refer to [functional requirements](../requirements/functional-requirements.md).

---

## P1. Maya Chen, leisure traveller (primary customer)

| | |
|---|---|
| Role | `CUSTOMER` |
| Age, situation | 29, designer, rents a car four or five times a year for weekend trips |
| Device | Mostly phone, sometimes laptop |
| Tech comfort | High |

**Goals**
- Find a car that fits two people and luggage for a Friday-to-Sunday trip.
- Know the full price before entering card details.
- Cancel without a phone call if plans change.

**Frustrations**
- "Request to book" sites that confirm hours later.
- Taxes and fees appearing on the last screen.
- Not knowing whether a refund is coming.

**What FleetOS must do for Maya**
- Search by location and dates with filters (FR-AVL-001 to FR-AVL-006).
- Show a price breakdown before payment (FR-PRC-001, FR-PRC-003).
- Self-service cancellation that shows the refund amount before confirming (FR-BKG-010, FR-BKG-011).
- Works well on a phone (NFR-USE-002).

> "If I can see it's free and what it costs, I'll book it right now."

---

## P2. Arjun Mehta, business traveller (secondary customer)

| | |
|---|---|
| Role | `CUSTOMER` |
| Age, situation | 41, sales manager, rents two or three times a month, often booked the day before |
| Device | Laptop for booking, phone at pickup |
| Tech comfort | Medium |

**Goals**
- Rebook a familiar car category at the usual location in under two minutes.
- Get a receipt by email for expense claims.
- Be confident the car will be there when the flight lands.

**Frustrations**
- Overbooked desks that hand out a different car or none.
- Re-entering details every time.

**What FleetOS must do for Arjun**
- Booking history and quick rebook from it (FR-BKG-014; rebook is a *Could*).
- Confirmation and receipt emails (FR-NTF-001, FR-NTF-002).
- A confirmed booking is a guarantee: no overbooking (FR-BKG-004, NFR-CON-001).

> "A confirmation has to mean the car is mine."

---

## P3. Daniel Okafor, owner of a rental company (primary operator)

| | |
|---|---|
| Role | `OPERATOR_ADMIN` |
| Business | "Okafor Drive", 60 vehicles across 3 locations |
| Device | Laptop in the office, tablet on the lot |
| Tech comfort | Medium |

**Goals**
- Keep the fleet listed accurately with good photos and correct rates.
- Never have a car booked while it is in the workshop.
- See which cars earn money and which sit idle.

**Frustrations**
- Spreadsheets that staff forget to update.
- Finding out about a double booking when two customers arrive.
- No idea of utilisation per car.

**What FleetOS must do for Daniel**
- Vehicle, category, location and rate management (FR-FLT-001 to FR-FLT-012).
- Maintenance windows that block bookings and warn about conflicts (FR-FLT-013 to FR-FLT-016).
- Utilisation and booking analytics (FR-OPS-005, FR-OPS-006).
- Staff accounts limited to the counter role (FR-IAM-014).

> "I don't need fancy. I need the calendar to be true."

---

## P4. Lin Tan, counter agent (operator staff)

| | |
|---|---|
| Role | `OPERATOR_STAFF` |
| Situation | Works the pickup desk at the airport location, 20 to 40 handovers a day |
| Device | Shared desktop or tablet at the counter |
| Tech comfort | Medium, little patience for slow screens |

**Goals**
- Find the customer's booking in seconds.
- Mark pickup and return with as few clicks as possible.
- Know what is coming in the next few hours.

**Frustrations**
- Searching three systems while a queue builds up.
- Being able to change prices by accident.

**What FleetOS must do for Lin**
- Today's pickups and returns for their location (FR-OPS-001).
- Lookup by booking reference or customer name (FR-OPS-002).
- One-step pickup, return and no-show actions (FR-BKG-016 to FR-BKG-018).
- No access to rates or fleet configuration (role `OPERATOR_STAFF`).

> "The customer is standing right there. Give me the booking."

---

## P5. Priya Raman, platform operations administrator

| | |
|---|---|
| Role | `PLATFORM_ADMIN` |
| Situation | Runs day-to-day operations for the marketplace: onboarding, refunds, disputes, incidents |
| Device | Laptop, two screens |
| Tech comfort | High; reads dashboards and logs |

**Goals**
- Onboard a new operator safely.
- Resolve "I paid but my booking isn't confirmed" tickets quickly.
- Approve or reject refund requests with full context.
- Spot problems (payment failures, stuck events) before customers report them.

**Frustrations**
- Jumping between tools to piece together what happened.
- No record of who changed a booking or issued a refund.

**What FleetOS must do for Priya**
- Operator and user management (FR-ADM-001 to FR-ADM-005).
- A single booking timeline across booking, payment and notifications (FR-ADM-007).
- Refund request queue (FR-PAY-011, FR-PAY-012).
- Audit log search (FR-ADM-010) and health and reconciliation views (FR-ADM-011, FR-ADM-012).

> "Show me the whole story of this booking on one page."

---

## Anti-personas (not designed for)

| Anti-persona | Why not |
|---|---|
| Corporate fleet manager leasing cars for months or years | Long-term leasing has different contracts, billing and pricing. Out of scope. |
| Private car owner renting out their own car (peer to peer) | Needs owner onboarding, insurance, and payouts to individuals. Out of scope. |
| Customer wanting "any compact car" (category booking) | FleetOS books a specific vehicle. See [Scope](06-product-scope.md). |
