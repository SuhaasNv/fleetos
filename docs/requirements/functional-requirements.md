# Functional Requirements

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [BRD](business-requirements.md) · [PRD](product-requirements.md) · [Business rules](business-rules.md) · [NFRs](non-functional-requirements.md) · [Acceptance criteria](acceptance-criteria.md) |

## How to read this document

- Each requirement is one testable statement of what the system does. Quality targets (speed, security strength, availability) are in the [NFRs](non-functional-requirements.md).
- **Priority** uses MoSCoW for Release 1: **M**ust, **S**hould, **C**ould, **W**on't (this release).
- **Sprint** is the planned sprint (see [roadmap](../project/roadmap.md)).
- **Context** is the first guess at the owning service; Sprint 2 confirms it.
- Rules (RULE-nn) are in [business rules](business-rules.md).

Requirement IDs never change once published. A dropped requirement is marked *Withdrawn*, not deleted, so references stay valid.

---

## 1. Identity and access (FR-IAM), context: Identity

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-IAM-001 | A guest can register with email, password, full name and acceptance of the terms. The account gets the `CUSTOMER` role. | Guest | M | 3 |
| FR-IAM-002 | The system sends an email verification link (RULE-37). Unverified users can sign in and browse but cannot book (RULE-15). A user can request a new link at most 3 times per hour. | Customer | M | 3 |
| FR-IAM-003 | A user signs in with email and password and receives a short-lived access token and a refresh token (NFR-SEC-002, NFR-SEC-003). | All users | M | 3 |
| FR-IAM-004 | Refresh tokens rotate on every use. Reuse of an already-rotated refresh token revokes every session in that token family and sends a security alert (FR-NTF-009). | All users | M | 3 |
| FR-IAM-005 | Sign-out revokes the current session's refresh token. | All users | M | 3 |
| FR-IAM-006 | A user can see their active sessions (device, approximate location, last used) and revoke any or all of them. | All users | S | 3 |
| FR-IAM-007 | Password reset: the request always returns the same response whether or not the email exists; the link follows RULE-38. | All users | M | 3 |
| FR-IAM-008 | A signed-in user can change their password by giving the current one. Other sessions are revoked. | All users | M | 3 |
| FR-IAM-009 | A user can view and edit their name and phone number. Changing email requires verifying the new address before it takes effect. | All users | M (email change S) | 3 |
| FR-IAM-010 | Passwords must be at least 15 characters (at least 8 for accounts protected by MFA) and at most 128, and must not appear in a list of common or breached passwords. No forced character classes and no forced periodic changes (NIST SP 800-63B-4). | System | M | 3 |
| FR-IAM-011 | Failed sign-ins are throttled per account and per IP address with increasing delays; after 10 failures in 15 minutes for an account, sign-in for that account from that IP is blocked for 15 minutes and the user is emailed. Throttling avoids a hard account lock that an attacker could use to lock out a real user. | System | M | 3 |
| FR-IAM-012 | Role-based access control with roles `CUSTOMER`, `OPERATOR_ADMIN`, `OPERATOR_STAFF`, `PLATFORM_ADMIN`. Each API operation requires named permissions, and roles map to permissions. Operator roles are bound to one operator. | System | M | 3 |
| FR-IAM-013 | Suspended users cannot sign in or refresh; their refresh tokens are revoked at once. For admin and operator APIs the gateway also checks each request's session ID against a revocation list in Redis, so access ends within seconds; customer access tokens stop working when they expire (at most 15 minutes). If Redis is unavailable, admin and operator APIs refuse requests (fail closed) while customer APIs continue. | System | M | 3 |
| FR-IAM-014 | An operator admin can invite staff by email (RULE-39), assign them to locations, and deactivate them. | Operator admin | M | 4 |
| FR-IAM-015 | A customer can delete their account; personal data is anonymised per RULE-40. Not allowed with an upcoming `CONFIRMED` or `ACTIVE` booking. | Customer | S | 8 |
| FR-IAM-016 | Passwords are hashed with Argon2id (NFR-SEC-001). | System | M | 3 |
| FR-IAM-020 | MFA for operator admins, who see customer data and can cancel bookings with refunds. | Operator admin | S | 4 |

FR-IAM-017 to 019 (mandatory MFA for admins, step-up re-authentication, admin session limits) are defined in the [admin dashboard requirements](admin-dashboard.md#3-security-requirements-specific-to-admin).

## 2. Fleet management (FR-FLT), context: Fleet

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-FLT-001 | An operator admin creates a vehicle with registration number (RULE-30), make, model, year, category, transmission, fuel type, seats, doors, luggage capacity, daily rate, location and description. | Operator admin | M | 4 |
| FR-FLT-002 | An operator admin edits a vehicle. A rate change applies to new quotes only (RULE-14). | Operator admin | M | 4 |
| FR-FLT-003 | An operator admin lists their vehicles with filters (location, category, status, listed) and search by plate or model. | Operator admin | M | 4 |
| FR-FLT-004 | Vehicles are created unlisted and can be listed when complete (RULE-31), and unlisted again. | Operator admin | M | 4 |
| FR-FLT-005 | An operator admin retires a vehicle (RULE-32). | Operator admin | M | 4 |
| FR-FLT-006 | An operator admin uploads up to 10 photos per vehicle (JPEG, PNG or WebP, at most 5 MB each), chooses the cover photo, reorders and deletes them. The system creates resized versions for listings and removes location and camera metadata (EXIF, GPS). | Operator admin | M | 4 |
| FR-FLT-007 | A platform admin manages categories (name, description, display order). A category in use cannot be deleted. | Platform admin | M | 4 |
| FR-FLT-008 | An operator admin manages locations: name, address, coordinates, IANA timezone, opening hours, contact phone; and can deactivate a location (no new bookings). | Operator admin | M | 4 |
| FR-FLT-009 | Pickup and return times are validated against the location's opening hours (RULE-05). | System | S | 5 |
| FR-FLT-010 | An operator admin edits the operator profile (display name, contact email and phone, logo). | Operator admin | M | 4 |
| FR-FLT-011 | An operator admin sets the turnaround buffer (RULE-09). | Operator admin | M | 4 |
| FR-FLT-012 | An operator admin moves a vehicle to another of their locations (RULE-34). | Operator admin | S | 4 |
| FR-FLT-013 | An operator admin sets operational status `ACTIVE`, `IN_MAINTENANCE` (open-ended) or `RETIRED`. | Operator admin | M | 4 |
| FR-FLT-014 | An operator admin schedules a maintenance window (start, end, type, note). It blocks availability (RULE-07). Fleet stores the details; from Sprint 6 the time range is created as a calendar block in Booking by a synchronous call and the window is saved only if Booking accepts it (RULE-33). | Operator admin | M | 4, 6 |
| FR-FLT-015 | Scheduling maintenance or setting `IN_MAINTENANCE` that overlaps blocking bookings is rejected with the list of conflicting bookings (RULE-33). | System | M | 6 |
| FR-FLT-016 | An operator admin sees maintenance history per vehicle and can complete or cancel a window. | Operator admin | M | 4 |
| FR-FLT-017 | Changes to vehicles, locations, operators and maintenance are published as events so other contexts can keep their own copy of what they need. | System | M | 5 |

## 3. Search and availability (FR-AVL), context: Booking

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-AVL-001 | Anyone can search by city or location plus pickup and return date-time; results contain only vehicles available for the whole period (RULE-07). | Guest, Customer | M | 5 |
| FR-AVL-002 | The availability check when the hold is created is authoritative. Search results may be slightly stale (NFR-CON-003); if the vehicle has gone, the customer is told and shown alternatives. | System | M | 6 |
| FR-AVL-003 | Search filters: category, transmission, fuel type, minimum seats, price range. | Guest, Customer | M | 5 |
| FR-AVL-004 | Search sort: total price (ascending, descending), rating, newest. | Guest, Customer | M | 5 |
| FR-AVL-005 | Search results are paginated (default 20, maximum 50 per page). | System | M | 5 |
| FR-AVL-006 | The vehicle details page shows photos, specifications, location and opening hours, rating and reviews, and availability with a quote for the chosen dates. | Guest, Customer | M | 5 |
| FR-AVL-007 | Rental dates are validated (RULE-02 to RULE-06) with a clear message for each failure. | System | M | 5 |
| FR-AVL-008 | A vehicle details page shows an availability calendar for the next 60 days. | Guest, Customer | C | 8 |
| FR-AVL-009 | "Near me" search by radius from the user's position. | Guest, Customer | C | Later |

## 4. Pricing (FR-PRC), context: Booking

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-PRC-001 | The system calculates a quote: charged days, daily rate, subtotal, discount, tax, total (RULE-17 to RULE-20). | System | M | 5 |
| FR-PRC-002 | The quote is stored with the booking when the hold is created and never recalculated (RULE-14). | System | M | 6 |
| FR-PRC-003 | The price breakdown is shown in search results (total), on the details page and at checkout. | Customer | M | 5 |
| FR-PRC-004 | Tax rate and currency come from configuration (RULE-19). | System | M | 5 |
| FR-PRC-005 | Promotional discount codes. | Customer | W | Later |

## 5. Booking lifecycle (FR-BKG), context: Booking

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-BKG-001 | A verified customer creates a booking for a vehicle and rental period with the declarations of RULE-16. The booking starts in `PENDING_PAYMENT` with a hold expiring after RULE-11 and the quote stored. | Customer | M | 6 |
| FR-BKG-002 | Booking creation requires an idempotency key. Repeating a request with the same key and body returns the original booking; the same key with a different body is rejected. | System | M | 6 |
| FR-BKG-003 | A customer cannot exceed RULE-12 concurrent `PENDING_PAYMENT` bookings. | System | M | 6 |
| FR-BKG-004 | Two blocking bookings for the same vehicle never overlap, including the turnaround buffer, however many requests arrive at once. The database enforces this, not only application code. The losing request gets a clear "no longer available" response. | System | M | 6 |
| FR-BKG-005 | An unpaid hold expires at its expiry time and the booking becomes `EXPIRED`, normally within 60 seconds. An expired hold never blocks another booking: the hold transaction expires overlapping stale holds before inserting (RULE-10). | System | M | 6 |
| FR-BKG-006 | When a payment succeeds for a `PENDING_PAYMENT` booking whose hold has not expired, the booking becomes `CONFIRMED`; if the hold has expired, RULE-08 applies. While waiting, the customer sees "payment received, confirming". | System, Customer | M | 7 |
| FR-BKG-007 | A failed payment attempt leaves the booking `PENDING_PAYMENT` so the customer can retry; after RULE-13 failures it becomes `PAYMENT_FAILED` and the hold is released. | System | M | 7 |
| FR-BKG-008 | A payment success that arrives after the booking expired or failed is handled by RULE-08. | System | M | 7 |
| FR-BKG-009 | A customer can abandon a `PENDING_PAYMENT` booking (RULE-21). | Customer | M | 6 |
| FR-BKG-010 | A customer can cancel a `CONFIRMED` booking before pickup; the refund follows RULE-22. | Customer | M | 7 |
| FR-BKG-011 | Before confirming a cancellation, the customer sees the refund amount and the policy tier that applies. | Customer | M | 7 |
| FR-BKG-012 | An operator admin can cancel a `CONFIRMED` booking with a reason; full refund (RULE-24). | Operator admin | M | 7 |
| FR-BKG-013 | A customer can view a booking: reference, vehicle, location, local times, price breakdown, status, payment and refund status. | Customer | M | 6 |
| FR-BKG-014 | A customer sees their bookings grouped as upcoming, past and cancelled. | Customer | M | 6 |
| FR-BKG-015 | Every state change is recorded with time, actor, previous state, new state and reason. | System | M | 6 |
| FR-BKG-016 | Staff record pickup (RULE-28) with actual time and odometer; the booking becomes `ACTIVE`. | Operator staff | M | 9 |
| FR-BKG-017 | Staff record return with actual time and odometer; the booking becomes `COMPLETED`; late returns are flagged (RULE-29). | Operator staff | M | 9 |
| FR-BKG-018 | Staff mark a no-show after the grace period; the system does it automatically after 24 hours (RULE-25). | Operator staff, System | M | 9 |
| FR-BKG-019 | Booking state changes are published as events (BookingCreated, BookingConfirmed, BookingCancelled, ReservationExpired, BookingPaymentFailed, BookingStarted, BookingCompleted). | System | M | 7 |
| FR-BKG-020 | Each booking has a human-readable reference that cannot be guessed from other references. | System | M | 6 |
| FR-BKG-021 | A customer can start a new booking from a past one with the same vehicle and location. | Customer | C | 8 |
| FR-BKG-022 | If an operator cannot provide the booked vehicle (breakdown, accident), they offer a replacement of the same or a higher category at no extra cost, which the customer accepts or declines; declining cancels with a full refund. The customer is told as soon as the operator records the problem. | Operator admin, Customer | S | 9 |
| FR-BKG-023 | Staff record the vehicle's condition (photos and notes of existing damage, fuel level) at pickup and return; the customer can see them on the booking. | Operator staff | S | 9 |
| FR-BKG-024 | On the day of pickup the customer can tap "I've arrived"; staff see the arrival in the today view. | Customer, Operator staff | C | 9 |
| FR-BKG-025 | Overrun alert: the system raises RULE-44 alerts in the operator today view and notifies the affected next customer. | System, Operator staff | S | 9 |
| FR-BKG-026 | A customer can ask to extend an `ACTIVE` or `CONFIRMED` booking if the vehicle is free; the extra days are quoted and paid as a second charge. | Customer | C | Later |
| FR-BKG-027 | A customer can change the dates of a `CONFIRMED` booking if the vehicle is free, with a new quote and a refund or extra charge for the difference. | Customer | C | Later |

## 6. Payments and refunds (FR-PAY), context: Payment

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-PAY-001 | The system starts a payment for a `PENDING_PAYMENT` booking for exactly the quote total (RULE-14). | Customer | M | 7 |
| FR-PAY-002 | Payment initiation requires an idempotency key. Repeated or concurrent requests with the same key never create a second charge. | System | M | 7 |
| FR-PAY-003 | A simulated provider supports these outcomes, chosen by test token: success, decline, timeout, delayed webhook, duplicate webhook, out-of-order webhooks. | System | M | 7 |
| FR-PAY-004 | Webhooks are accepted only with a valid signature and a timestamp within 5 minutes; each provider event is processed once, by provider event ID. The gateway passes the raw request body through unchanged so the signature can be checked. | System | M | 7 |
| FR-PAY-005 | Payment status moves through `CREATED`, `PROCESSING`, `SUCCEEDED` or `FAILED`, then `PARTIALLY_REFUNDED` or `REFUNDED`. Invalid transitions are rejected; out-of-order provider updates never move a payment backwards. | System | M | 7 |
| FR-PAY-006 | Payment results are published as events (PaymentInitiated, PaymentSucceeded, PaymentFailed, RefundProcessed, RefundFailed) and are never lost if the broker is down. | System | M | 7 |
| FR-PAY-007 | If the provider does not answer, the payment stays `PROCESSING` and the system asks the provider for the status with backoff until it is known. | System | M | 7 |
| FR-PAY-008 | When a cancellation carries a refund amount above zero, the system refunds it, shows status on the booking, and retries failures; a refund still failing after retries goes to the admin queue. Refunds follow the refund lifecycle (business workflows) and RULE-43. | System | M | 7 |
| FR-PAY-009 | FleetOS never receives or stores card numbers or CVV. It stores only the provider's payment reference, card brand and last four digits. | System | M | 7 |
| FR-PAY-010 | A customer sees payments and refunds for each booking and can download a receipt. | Customer | S | 8 |
| FR-PAY-011 | A customer can request a refund review with a reason (RULE-27). | Customer | M | 8 |
| FR-PAY-012 | A platform admin approves a review with an amount up to the refundable remainder, or rejects it with a reason; the customer is told. | Platform admin | M | 9 |
| FR-PAY-013 | A reconciliation job runs every 5 minutes: (1) payments `PROCESSING` too long are checked with the provider and updated; (2) successful payments that are not settled are resolved, by RULE-08 for expired or failed bookings or by issuing the refund a cancellation recorded; (3) a booking with more than one successful charge has every charge after the first refunded automatically; (4) a confirmed booking without a successful payment raises an alert. Every action is idempotent (RULE-43) and a daily report is stored. | System | M | 7 |
| FR-PAY-014 | A platform admin can issue a manual full or partial refund with a reason. | Platform admin | M | 9 |
| FR-PAY-015 | Refunds never exceed the captured amount (RULE-26). | System | M | 7 |
| FR-PAY-016 | The refund email and the booking page state the refund amount, the date it was issued and the usual time banks take to show it. | Customer | M | 7 |

## 7. Notifications (FR-NTF), context: Notification

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-NTF-001 | Booking confirmation email: reference, vehicle, location and hours, local pickup and return times, total paid. | Customer | M | 7 |
| FR-NTF-002 | Payment receipt email. | Customer | M | 7 |
| FR-NTF-003 | Cancellation email stating who cancelled and the refund amount. | Customer | M | 7 |
| FR-NTF-004 | Refund processed email. | Customer | M | 7 |
| FR-NTF-005 | Email verification email. | User | M | 3 |
| FR-NTF-006 | Password reset email. | User | M | 3 |
| FR-NTF-007 | Hold expired and payment failed emails. | Customer | S | 7 |
| FR-NTF-008 | Staff and operator admin invitation emails. | Operator staff | M | 4 |
| FR-NTF-009 | Security emails: password changed, refresh-token reuse detected, sign-in blocked. | User | M | 3 |
| FR-NTF-010 | Pickup reminder 24 hours before pickup. | Customer | S | 7 |
| FR-NTF-011 | Each notification is sent at most once per triggering event, retried with backoff on failure and moved to a dead-letter queue after the final attempt. Notification failures never change booking or payment state. | System | M | 7 |
| FR-NTF-012 | An admin can see each notification's status (sent, failed, retrying) for a booking or user. | Platform admin | S | 9 |
| FR-NTF-013 | Emails have HTML and plain-text versions and are generated from templates. | System | M | 3 |

Sprint 3 needs verification and reset emails before the event-driven notification pipeline exists (Sprint 7). Sprint 3 therefore uses a direct call to the notification service; Sprint 7 moves these emails onto events. This is recorded as a planned change, not a shortcut to forget.

## 8. Reviews (FR-REV), context: decided in Sprint 2

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-REV-001 | A customer reviews a completed booking (RULE-35). | Customer | M | 8 |
| FR-REV-002 | A customer can edit their review within the 30-day window. | Customer | S | 8 |
| FR-REV-003 | Vehicle rating and count shown in search and details (RULE-36). | Guest, Customer | M | 8 |
| FR-REV-004 | A platform admin hides a review with a reason. | Platform admin | M | 9 |
| FR-REV-005 | An operator admin replies publicly to a review. | Operator admin | C | Later |

## 9. Operator dashboard (FR-OPS), context: Booking read models and Fleet

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-OPS-001 | Today view for a location: pickups and returns for the local day, sorted by time, with overdue returns highlighted. | Operator staff | M | 9 |
| FR-OPS-002 | Search the operator's bookings by reference, customer name or registration number. | Operator staff | M | 9 |
| FR-OPS-003 | Operator booking detail: customer name and phone, vehicle with plate and cover photo, times, status, paid and refunded amounts. No card details. | Operator staff | M | 9 |
| FR-OPS-004 | Booking list with filters for status, location and date range. | Operator admin | M | 9 |
| FR-OPS-005 | Utilisation by vehicle, location and period (definition in [success metrics](success-metrics.md)). | Operator admin | M | 9 |
| FR-OPS-006 | Analytics: bookings, gross revenue, refunds, net revenue, cancellation rate, average rental length, top vehicles, per period. | Operator admin | M | 9 |
| FR-OPS-007 | Vehicle calendar showing bookings and maintenance windows. | Operator admin | S | 9 |
| FR-OPS-008 | CSV export of bookings. | Operator admin | C | Later |
| FR-OPS-009 | Operator users only ever see and change records of their own operator. Staff see only their assigned locations. | System | M | 4 |

## 10. Administration (FR-ADM), context: across services

| ID | Requirement | Actor | Pri | Sprint |
|---|---|---|---|---|
| FR-ADM-001 | Search and view users. | Platform admin | M | 9 |
| FR-ADM-002 | Suspend and reactivate users with a reason (FR-IAM-013). | Platform admin | M | 9 |
| FR-ADM-003 | Assign and remove roles (RULE-41). | Platform admin | M | 9 |
| FR-ADM-004 | Create an operator and invite its first operator admin (PD-06). | Platform admin | M | 4 |
| FR-ADM-005 | Suspend an operator: its vehicles leave search, existing bookings continue, its admins are told. | Platform admin | M | 9 |
| FR-ADM-006 | Search bookings across all operators. | Platform admin | M | 9 |
| FR-ADM-007 | Booking timeline: booking state changes, payment attempts, webhooks, refunds, notifications and events in time order, with the correlation ID. | Platform admin | M | 9 |
| FR-ADM-008 | List and view payments and refunds with filters. | Platform admin | M | 9 |
| FR-ADM-009 | Refund queue: open review requests and refunds that failed after retries. | Platform admin | M | 9 |
| FR-ADM-010 | Search the audit log by actor, action, resource and time. | Platform admin | M | 9 |
| FR-ADM-011 | Service health page: status of each service and its dependencies, consumer lag, dead-letter queue sizes. | Platform admin | M | 9 |
| FR-ADM-012 | Reconciliation reports and the action taken for each mismatch. | Platform admin | M | 9 |
| FR-ADM-013 | Platform metrics: bookings, revenue, active operators and vehicles, payment success rate, per period. | Platform admin | M | 9 |
| FR-ADM-014 | Inspect and replay messages in a dead-letter queue. | Platform admin | S | 11 |
| FR-ADM-015 | Every admin and operator write action is recorded in the audit log (NFR-SEC-011). | System | M | 3 onward |

FR-ADM-016 onward (admin security, permission groups, global search, user and operator detail, payments and refunds detail, platform operations, configuration view, notes) are defined in the [admin dashboard requirements](admin-dashboard.md).

## 11. API conventions (FR-API), context: Gateway and all services

| ID | Requirement | Pri | Sprint |
|---|---|---|---|
| FR-API-001 | Public APIs are versioned in the path (`/v1/...`). Breaking changes need a new version. | M | 3 |
| FR-API-002 | Errors use one format (RFC 9457 problem details) with a stable error code, a human message and the correlation ID. | M | 3 |
| FR-API-003 | Every response carries the correlation ID header; a client-supplied one is accepted only if well-formed. | M | 3 |
| FR-API-004 | List endpoints are paginated and have a maximum page size. | M | 3 |
| FR-API-005 | Every service publishes an OpenAPI description that matches its implementation (checked in CI). | M | 3 |
| FR-API-006 | Write operations that create money movement or bookings accept an `Idempotency-Key` header. | M | 6 |

## 12. AI assistant (FR-AI), context: Assistant (proposed)

FR-AI-001 to 014 and NFR-AI-001 to 009, with the use-case list for customers, operators and admins, are defined in [AI assistant](ai-assistant.md).
