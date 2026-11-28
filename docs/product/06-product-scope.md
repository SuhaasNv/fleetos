# Product Scope

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [PRD](../requirements/product-requirements.md) · [Functional requirements](../requirements/functional-requirements.md) · [Roadmap](../project/roadmap.md) |

## 1. Scope decisions that shape everything else

These choices change the domain model, so they are fixed now. Each has its rationale and the alternative that was rejected. They are product decisions; architectural decisions go into ADRs in Sprint 2.

| ID | Decision | Why | Alternative rejected | Consequence |
|---|---|---|---|---|
| PD-01 | Customers book a **specific vehicle**, not a category | The brief asks for vehicle details, vehicle reviews and a "100 users booking the same vehicle" test; specific-vehicle booking makes concurrency the visible, testable problem | Category booking ("Toyota Corolla or similar"), as large rental chains do. It needs fleet allocation and overbooking models; much harder to explain and test | Inventory unit is one vehicle; double-booking prevention is a per-vehicle time-range constraint |
| PD-02 | **Multi-operator marketplace**: several rental companies on one platform | The brief has fleet operator management and an admin who manages operators | Single-company system. Simpler, but loses tenant isolation, a key security topic | Every operator-owned record carries `operatorId`; resource-level authorisation everywhere |
| PD-03 | The platform **collects payment**; payouts to operators are out of scope | Keeps the payment domain to charges and refunds | Split payments and operator payouts (marketplace payments) | Operator settlement is a documented future enhancement |
| PD-04 | **Round trip only**: pickup and return at the same location | One-way rentals need repositioning logic and fees | One-way rentals | A vehicle's location changes only when an operator moves it |
| PD-05 | **Rental priced per 24-hour period** from a vehicle's daily rate | The brief specifies a daily base rate | Hourly pricing, dynamic pricing | Charged days = duration rounded up to whole 24-hour periods |
| PD-06 | Operators are **onboarded by a platform admin**, not self-registered | A real marketplace checks a business before it can take bookings | Self-service operator sign-up | Admin creates the operator and invites its first admin |
| PD-07 | Driver eligibility is a **declaration** at booking (age 21+, valid licence); the counter checks documents | Document verification (KYC) is a product of its own | Licence upload and verification | No licence images stored, smaller personal data footprint |
| PD-08 | A booking holds the car for **15 minutes** while the customer pays | Long enough to pay, short enough not to block inventory | No hold (pay first, reserve after) loses the car mid-payment; long holds block inventory | Hold expiry is a core workflow, with a background job and saga timeout |

## 2. In scope

Release 1 (MVP) is everything the customer, operator and admin journeys need, delivered across Sprints 3 to 9. Platform work (Kubernetes, observability, hardening) follows in Sprints 10 to 12.

### Customer application
- Registration, email verification, sign-in, sign-out, password reset, profile.
- Search by location, dates and category; filter by transmission, fuel, seats and price; sort by price and rating.
- Vehicle details with photos, specifications, location, rating and reviews.
- Real-time availability check and price quote with breakdown.
- Booking with a 15-minute hold, payment through the simulated provider, confirmation page and email.
- My bookings: upcoming, past, cancelled; booking details; cancellation with refund preview; refund review requests.
- Reviews for completed rentals.

### Fleet dashboard (operators)
- Vehicles: create, edit, publish, retire; photos; specifications; daily rate.
- Categories (platform-wide list, managed by admins; operators pick from it).
- Locations: address, coordinates, opening hours, timezone.
- Operational status (active, in maintenance, retired) and maintenance windows.
- Bookings for the operator: list, filter, detail; today's pickups and returns; pickup, return, no-show; operator cancellation.
- Staff accounts (`OPERATOR_STAFF`) and their locations.
- Analytics: utilisation, bookings, revenue, cancellations per period, location and vehicle.

### Admin dashboard
- Users: search, view, suspend, reactivate, assign roles.
- Operators: create, invite admin, suspend.
- Categories: manage.
- Bookings: search across operators, booking timeline.
- Payments and refunds: transaction list, refund review queue, manual refund.
- Reconciliation report and outcomes.
- Audit log search.
- Platform metrics and service health.
- Review moderation (hide a review).

### Platform capabilities
- Five services and an API gateway, each with its own database (see the brief, section 3).
- Event-driven notifications and payment-to-booking flow with outbox, saga, idempotency, retries, dead-letter queues and reconciliation.
- Local development on Docker Compose with profiles; dev, staging and production on DigitalOcean Kubernetes with Helm, Terraform and Argo CD.
- CI/CD on GitHub Actions; observability with OpenTelemetry, Prometheus, Grafana, Loki and Tempo; SRE practice with SLOs and runbooks.

## 3. Future enhancements (designed for, not built in Release 1)

| Enhancement | What the design keeps open |
|---|---|
| Promotional discount codes | The quote has a discount line set to zero; pricing is one module in the booking service |
| Real payment provider (test mode) | Payment provider adapter interface |
| SMS and push notifications | Notification channel adapter interface |
| "Near me" radius search | Location coordinates stored from day one (PostGIS considered in Sprint 2) |
| Full-text search with OpenSearch | Search reads from a projection that can move to OpenSearch if Postgres search is too slow |
| Rebook from history | Booking history already holds vehicle and location |
| Operator payouts and settlement | Payments record the operator they belong to |

## 4. Out of scope

| Item | Reason |
|---|---|
| One-way rentals | PD-04 |
| Category ("or similar") booking | PD-01 |
| Peer-to-peer rentals | Different supply side, insurance and payouts |
| Long-term leasing and subscriptions | Different contracts and billing |
| Licence upload and identity verification | PD-07 |
| Security deposits and card pre-authorisation holds | Adds a second payment lifecycle; revisit with a real provider |
| Damage claims, fuel charges, late-return fees | Need inspection workflows and telematics |
| Insurance products and extras (child seats, GPS) | Add-on catalogue not needed to prove the core |
| Dynamic or seasonal pricing | PD-05; rates are set by operators |
| Multiple currencies and languages | One currency and English for Release 1 |
| Native mobile apps | Responsive web covers phones |
| Telematics, keyless entry | Hardware integration |
| Live payments | Portfolio project; never takes real money |
| Customer support chat | Email and admin tools cover Release 1 |

## 5. Change control

A change to this scope is recorded in the PRD's decision table with the date, reason and affected requirements, and the roadmap is updated in the same change.
