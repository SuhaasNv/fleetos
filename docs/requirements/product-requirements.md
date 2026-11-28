# Product Requirements Document (PRD)

| | |
|---|---|
| Document | FleetOS Product Requirements |
| Version | 0.1 (draft) |
| Status | Awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [BRD](business-requirements.md) · [Functional requirements](functional-requirements.md) · [NFRs](non-functional-requirements.md) · [Scope](../product/06-product-scope.md) · [Roadmap](../project/roadmap.md) |

## 1. Overview

FleetOS is a rental marketplace with three web experiences (customer, fleet operator, platform admin) on top of five services and an API gateway. This PRD describes the product features, how they are grouped into epics, the user experience principles and the release plan. The business case is in the [BRD](business-requirements.md); detailed testable behaviour is in the [functional requirements](functional-requirements.md).

## 2. Goals and non-goals

**Goals for Release 1**
1. A customer can go from search to confirmed, paid booking in under five minutes on a phone.
2. A confirmed booking is a guarantee: no overbooking, ever.
3. Every payment ends in a confirmed booking or a refund, automatically.
4. An operator can run their fleet and their counter from the dashboard alone.
5. An admin can explain any booking's history from one screen.

**Non-goals for Release 1**
- Growth features (promotions, loyalty, referral).
- Anything listed as out of scope in [product scope](../product/06-product-scope.md#4-out-of-scope).
- Optimising for traffic beyond the capacity targets in NFR-CAP-001.

## 3. Users

Five personas are defined in [user personas](../product/04-user-personas.md): Maya (leisure customer), Arjun (business customer), Daniel (operator admin), Lin (counter staff) and Priya (platform admin). Their journeys are in [user journeys](../product/05-user-journeys.md).

## 4. Product decisions

Scope-shaping decisions PD-01 to PD-08 are in [product scope](../product/06-product-scope.md#1-scope-decisions-that-shape-everything-else). Decisions about the experience:

| ID | Decision | Why | Alternative |
|---|---|---|---|
| PD-09 | The hold starts only after the customer is signed in and verified, when they press "Reserve" | A hold that starts before sign-up would often expire during registration and block the car for others | Hold on first click |
| PD-10 | Search shows total price for the chosen dates, not only the daily rate | Customers compare totals; avoids price surprise (P-C2) | Daily rate only |
| PD-11 | Checkout shows a visible countdown for the hold | Makes the 15-minute limit honest and avoids surprise expiry | Hidden timer |
| PD-12 | After payment, the confirmation page waits for the booking to be confirmed and shows "payment received, confirming" | Payment and confirmation are asynchronous; the page must never show failure for a payment that succeeded | Show "confirmed" as soon as payment is submitted (would sometimes be false) |
| PD-13 | Cancellation shows the refund amount before the customer confirms | Trust (P-C4) | Show refund afterwards |
| PD-14 | Three separate frontends share one design system | The audiences and navigation differ a lot; separate apps keep bundles small and permissions simple. Final structure decided in Sprint 2 | One app with role-based sections |
| PD-15 | Visual direction **H Navy Studio**: light ground (#FFFFFF page, #E9EEF4 panels), deep navy (#0D2147) for text and primary actions, muted blue-grey (#5D7393) for two-tone headlines, Manrope, large rounded panels, segmented navigation, navy buttons with a square arrow cell, an 8-field filter panel and two-column car cards. Chosen by the owner on 2026-11-28 (changed from G Showroom the same day) | Calm, premium and light; the filter-first layout suits a search-heavy marketplace and carries over well to the dense fleet and admin dashboards | G Showroom (dark) and six other directions in `docs/design/directions/` |

## 5. Epics and features

Epics are tracked in Notion (see [ways of working](../project/ways-of-working.md)). Each epic lists its main user stories; full stories with acceptance criteria live in the Notion backlog.

### E1. Accounts and access (Sprint 3)
Goal: secure self-service accounts and role-based access for all user types.
- As a guest, I want to register and verify my email so that I can book cars.
- As a user, I want to sign in and stay signed in safely so that I do not re-enter my password constantly.
- As a user, I want to reset a forgotten password so that I can get back into my account.
- As a user, I want to see and end my active sessions so that I can secure my account if a device is lost.
- Requirements: FR-IAM-001 to 016, FR-NTF-005, 006, 009, NFR-SEC-001 to 004.

### E2. Fleet management (Sprint 4)
Goal: operators keep their fleet data accurate without help.
- As an operator admin, I want to add a vehicle with photos and a rate so that customers can book it.
- As an operator admin, I want to manage my locations and their opening hours so that pickups happen when we are open.
- As an operator admin, I want to schedule maintenance so that cars in the workshop are not booked.
- As an operator admin, I want to invite counter staff with limited access so that they can do handovers without changing prices.
- Requirements: FR-FLT-001 to 017, FR-IAM-014, FR-ADM-004, FR-OPS-009.

### E3. Discovery and pricing (Sprint 5)
Goal: customers find a car that is really available and know the full price.
- As a customer, I want to search by location and dates so that I only see cars I can actually rent.
- As a customer, I want to filter and sort results so that I find the right car quickly.
- As a customer, I want to see a price breakdown so that there are no surprises at checkout.
- Requirements: FR-AVL-001 to 007, FR-PRC-001 to 004.

### E4. Booking engine (Sprint 6)
Goal: correct bookings under any concurrency.
- As a customer, I want to reserve a car for 15 minutes while I pay so that nobody takes it mid-checkout.
- As a customer, I want a clear message if someone else booked the car first so that I can pick another.
- As the business, I want unpaid holds released automatically so that cars do not sit blocked.
- Requirements: FR-BKG-001 to 005, 009, 013 to 015, 020, FR-AVL-002, FR-PRC-002, FR-FLT-015, F-01.

### E5. Payments and refunds (Sprint 7)
Goal: money is always right.
- As a customer, I want to pay once and never be charged twice, even if I click twice or my connection drops.
- As a customer, I want my refund processed automatically when I cancel.
- As the business, I want every paid booking reconciled so that no payment is left without a booking or a refund.
- Requirements: FR-PAY-001 to 009, 013, 015, FR-BKG-006 to 008, 010 to 012, 019, F-02, F-03, F-06, F-08, F-09.

### E6. Notifications (Sprints 3 and 7)
Goal: customers and staff are told about every change that matters, and message failures harm nothing else.
- As a customer, I want a confirmation email with everything I need at pickup.
- As a customer, I want emails when my booking is cancelled or refunded.
- Requirements: FR-NTF-001 to 013, F-07.

### E7. Customer application (Sprint 8)
Goal: a polished, phone-first marketplace experience.
- Home, search results, vehicle details, checkout with countdown, payment, confirmation, my bookings, booking details, cancellation, refund review request, profile, sessions.
- Requirements: FR-AVL-008, FR-BKG-021, FR-PAY-010, 011, FR-IAM-015, NFR-PERF-007, NFR-USE-001 to 004.

### E8. Operator dashboard (Sprint 9)
Goal: run the counter and understand the fleet.
- As counter staff, I want today's pickups and returns for my location so that I can prepare.
- As counter staff, I want to record pickups, returns and no-shows in one step.
- As an operator admin, I want utilisation and revenue figures so that I can size my fleet.
- Requirements: FR-OPS-001 to 007, FR-BKG-016 to 018.

### E9. Admin dashboard (Sprint 9)
Goal: operate the marketplace and resolve issues from one place. Full specification: [admin dashboard requirements](admin-dashboard.md) (permission groups, mandatory MFA, step-up authentication, 13 modules, experience requirements).
- As an admin, I want a booking timeline so that I can explain any booking's history.
- As an admin, I want a refund queue so that review requests and failed refunds are handled.
- As an admin, I want to search the audit log so that I can investigate disputes and incidents.
- Requirements: FR-ADM-001 to 015, FR-PAY-012, 014, FR-NTF-012.

### E10. Reviews (Sprint 8; hiding reviews in Sprint 9)
- As a customer who rented a car, I want to rate it so that others can choose well.
- Requirements: FR-REV-001 to 004.

### E11. Platform foundation and DevOps (Sprints 2 and 10)
Monorepo, Docker Compose profiles, CI and the Terraform skeleton from Sprint 2; a DigitalOcean Kubernetes cluster with Argo CD and the dev namespace from Sprint 3; staging and the release pipeline in Sprint 10; production in Sprint 12. Requirements: NFR-DEP-001 to 003, NFR-PORT-001, 002.

### E12. Observability and SRE (Sprint 11)
Full telemetry stack, SLOs, alerts, load and chaos testing, runbooks, incident reports. Requirements: NFR-OBS-001 to 004, NFR-PERF, NFR-CAP, failure scenarios.

### E13. Production hardening (Sprint 12)
Security review, ZAP scan, DR drill, performance work, walkthrough. Requirements: NFR-SEC, NFR-DR.

### E14. AI assistant (Sprints 8, 9 and 11)
Goal: make each user's task shorter. A grounded assistant in each app that uses FleetOS APIs with the user's own permissions and never acts without a confirmation tap.
- As a customer, I want to describe the car I need in one sentence so that I get the right results without setting filters.
- As a customer, I want to ask "what if I cancel?" and get the exact refund so that I can decide quickly.
- As a customer, I want to reach a person at any moment so that the assistant never traps me.
- As an admin, I want a plain-language summary of a booking's history so that I can answer a ticket in minutes.
- Requirements and the full use-case list: [AI assistant](ai-assistant.md).

## 6. Experience principles

1. **Phone first for customers, desk first for dashboards.** Customer screens are designed at 375 px and scaled up; dashboards at 1280 px and must still work on a tablet at 768 px.
2. **Truth over optimism.** Never show a state the system has not confirmed (PD-12).
3. **One primary action per screen.** Checkout has one button that matters.
4. **Density where it helps.** Dashboards favour tables, filters and keyboard use over large cards.
5. **Accessible by default.** WCAG 2.2 AA, visible focus, real labels, colour never the only signal.
6. **Design system first.** Tokens (colour, type, spacing, radius, elevation) and components (button, input, select, date range picker, table, badge, dialog, toast, empty state, skeleton) are built once and shared by all three apps. The visual direction is H Navy Studio (PD-15). Its tokens are built in Sprint 2; the fleet and admin dashboards use the same tokens in a denser layout. Small text keeps 4.5:1 contrast, so the muted blue-grey is used only for large headline text.

## 7. Screen inventory

| App | Screens |
|---|---|
| Customer | Home with search, results with filters, vehicle details, sign in, register, verify email, forgot and reset password, checkout (hold and countdown), payment, confirmation, my bookings, booking details, cancel dialog, refund review request, review form, profile, sessions |
| Fleet dashboard | Sign in, today view, bookings list, booking details, vehicles list, vehicle editor (details, photos, rate, status), vehicle calendar, maintenance, locations, staff, operator settings, analytics |
| Admin dashboard | Sign in, overview metrics, users, user details, operators, operator details, categories, bookings search, booking timeline, payments, refund queue, reconciliation reports, audit log, notifications log, service health, review moderation |

## 8. Product analytics

To measure the funnel in [success metrics](success-metrics.md), the customer app emits these events (no personal data in event properties): `search_performed`, `vehicle_viewed`, `quote_viewed`, `hold_created`, `payment_submitted`, `booking_confirmed`, `hold_expired`, `booking_cancelled`, `refund_review_requested`. Server-side business metrics come from domain events, not from the browser.

## 9. Release plan

| Release | Contents | Sprint |
|---|---|---|
| Foundation | Docs, architecture, monorepo, Compose, CI | 1 to 2 |
| Alpha 1 | Accounts, fleet management, search | 3 to 5 |
| Alpha 2 | Booking engine, payments, notifications (end-to-end saga, plain UI) | 6 to 7 |
| Release 1 (MVP) | Polished customer app and reviews, counter screens and core admin, AI assistant Tier 1 | 8 to 9 |
| Platform | Staging and production on DigitalOcean Kubernetes, observability, SRE, hardening | 10 to 12 |

The full plan with dates is in the [roadmap](../project/roadmap.md).

## 10. Open questions

Tracked in [PROJECT_STATUS.md](../../PROJECT_STATUS.md#open-questions-for-the-owner).
