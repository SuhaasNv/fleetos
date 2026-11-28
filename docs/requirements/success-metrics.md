# Success Metrics

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Vision](../product/01-product-vision.md) · [NFRs](non-functional-requirements.md) · [PRD](product-requirements.md) |

FleetOS has no real users, so its metrics fall into two groups that must never be confused:

- **Measured engineering metrics**: real numbers from tests, CI and telemetry.
- **Simulated business KPIs**: computed the same way a real business would, but over seeded and load-test data. They prove the metric is instrumented and correct, not that the business works.

## 1. Correctness metrics (measured, must hold at all times)

| Metric | Definition | Target | Source |
|---|---|---|---|
| Double bookings | Pairs of overlapping blocking bookings for one vehicle | 0 | Nightly integrity query; F-01 test |
| Duplicate charges | Bookings with more than one succeeded charge | 0 | Reconciliation report; F-02 test |
| Unsettled payments | Succeeded payments that are not settled (see glossary), older than 15 minutes | 0 | Reconciliation report |
| Lost events | Outbox rows never published after 10 minutes | 0 | Outbox lag metric |
| Over-refunds | Payments where refunds exceed the charge | 0 | Database check |

## 2. Engineering metrics (measured)

| Metric | Target | Source |
|---|---|---|
| API latency p95 | < 300 ms (standard), < 500 ms (booking creation) | k6 reports, Prometheus |
| Confirmation latency p95 | < 5 s | Traces |
| Availability of critical journeys | Target 99.9%; report the actual measured window (staging, and production while it runs) | Gateway SLO |
| Error rate | < 0.5% of requests return 5xx | Gateway metrics |
| Recovery after a dependency failure | Automatic, without manual steps, for F-03 to F-08 | Resilience test reports |
| RTO and RPO in DR drill | ≤ 30 min, ≤ 5 min | DR drill report |
| CI duration per service | < 10 minutes | GitHub Actions |
| Deployment frequency, lead time, change failure rate, time to restore (DORA) | Recorded from Sprint 10 | GitHub Actions and incident log |

## 3. Business KPIs (simulated)

| KPI | Definition |
|---|---|
| Search-to-booking conversion | Confirmed bookings ÷ sessions with at least one search |
| Hold conversion | Holds that become `CONFIRMED` ÷ holds created |
| Hold expiry rate | `EXPIRED` ÷ holds created |
| Payment success rate | Bookings with a succeeded payment ÷ bookings with at least one payment attempt |
| First-attempt payment success | Succeeded first attempts ÷ first attempts |
| Cancellation rate | `CANCELLED` (excluding no-shows) ÷ `CONFIRMED` ever, per period |
| No-show rate | `CANCELLED` with reason `NO_SHOW` ÷ `CONFIRMED` ever |
| Refund turnaround | Median time from cancellation to `RefundProcessed` |
| Notification delivery | Emails accepted by the provider within 2 minutes ÷ emails triggered |
| Gross revenue | Sum of succeeded charges in the period |
| Net revenue | Gross revenue minus refunds in the period |
| Average rental length | Mean charged days of completed bookings |
| **Fleet utilisation** | Booked vehicle-hours ÷ bookable vehicle-hours in the period. *Booked* = hours inside rental periods of `CONFIRMED`, `ACTIVE` and `COMPLETED` bookings. *Bookable* = hours the vehicle was `ACTIVE`, listed and not in a maintenance window. Retired vehicles count only up to retirement. |

The definitions are written down because "utilisation" or "conversion" without one can be computed in several ways that give very different numbers.

## 4. Product experience metrics (scripted usability runs)

| Metric | Target |
|---|---|
| Time from first search to confirmed booking, phone | 90% of runs under 5 minutes |
| Time to list a new vehicle with photos | Under 3 minutes |
| Admin time to explain a booking's history | Under 2 minutes |
| Lighthouse accessibility score on customer pages | 95 or more, plus a manual keyboard pass |

## 5. Delivery metrics (measured each sprint)

| Metric | Target |
|---|---|
| Sprint goal met | Yes, or the reason is recorded |
| Stories meeting the Definition of Done | 100% of stories marked done |
| Documentation drift found at sprint review | 0 open items carried for more than one sprint |
| Planned vs delivered story points | Recorded to calibrate planning (not a performance target) |

## 6. Portfolio metrics

| Metric | Target |
|---|---|
| Architecture walkthrough | Exists, takes 30 minutes, matches the code |
| ADRs | One for every decision listed in the brief, each with alternatives |
| Evidence | Every number in the README links to a test report |
| Incident reports | At least three, blameless, from real chaos experiments |
