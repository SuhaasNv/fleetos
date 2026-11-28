# Admin Dashboard Requirements

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Functional requirements](functional-requirements.md#10-administration-fr-adm-context-across-services) · [Personas: Priya](../product/04-user-personas.md#p5-priya-raman-platform-operations-administrator) · [Business workflows](business-workflows.md) · [AI assistant](ai-assistant.md) |

The admin dashboard is where the platform team runs the marketplace: onboarding operators, helping customers, handling money, keeping the system healthy and investigating anything that went wrong. It holds the most powerful actions in FleetOS, so it gets the strictest security and the clearest audit trail.

This document is the full specification. FR-ADM-001 to 015 in the [functional requirements](functional-requirements.md) are the core; FR-ADM-016 onward are defined here and continue the same numbering.

## 1. Who uses it

| Admin group | Typical person | Job |
|---|---|---|
| **Support** | Customer support agent | Answer "where is my booking / refund", resend emails, add notes, escalate |
| **Finance** | Finance or payments analyst | Refund reviews, manual refunds, reconciliation, revenue reports |
| **Operations** | Marketplace or platform operations | Operators, categories, fleet policy, service health, dead-letter queues, scheduled jobs |
| **Super admin** | Platform owner | Everything above, plus admin accounts and roles |

In Release 1 one person (persona Priya, or the owner) may hold all four groups. The groups still exist so that permissions are designed correctly from the start and a real team could be given only what each job needs (least privilege).

## 2. Access model

All admins have the `PLATFORM_ADMIN` role plus one or more **admin permission groups**. Each admin API operation requires a named permission; groups map to permissions.

| Module | Support | Finance | Operations | Super admin |
|---|---|---|---|---|
| Overview and metrics | Read | Read | Read | Read |
| Global search | Read | Read | Read | Read |
| Users | Read; resend verification; revoke sessions; unlock sign-in | Read | Read | Full, including suspend and roles |
| Operators | Read | Read | Full (create, invite, suspend) | Full |
| Fleet oversight and categories | Read | Read | Full | Full |
| Bookings | Read; resend emails; notes | Read; notes | Read; operator-policy cancellation | Full |
| Payments and refunds | Read status (no provider details) | Full (refund reviews, manual refunds, reconciliation) | Read | Full |
| Reviews moderation | Hide and restore | Read | Hide and restore | Full |
| Notifications log | Read; resend | Read | Read | Full |
| Platform operations (health, jobs, DLQ, flags) | Read health | Read health | Full | Full |
| Configuration (effective settings) | Read | Read | Read | Read (changes go through code review) |
| Audit log | Own actions | Finance actions | Read all | Read all and export |
| Reports and exports | Support reports | Finance reports | Operations reports | All |
| Admin accounts and groups | | | | Full |

## 3. Security requirements specific to admin

| ID | Requirement | Pri | Sprint |
|---|---|---|---|
| FR-IAM-017 | Multi-factor authentication is **mandatory** for every `PLATFORM_ADMIN` (TOTP authenticator app; passkeys as a *Could*). Recovery codes are issued once and stored hashed. | M | 3 |
| FR-IAM-018 | Step-up re-authentication (MFA again within the last 5 minutes) before sensitive actions: manual refunds, refund approvals, role or group changes, operator suspension, user suspension, data exports, feature flag changes in production. | M | 9 |
| FR-IAM-019 | Admin sessions end after 15 minutes idle and 8 hours absolute; refresh tokens for admins last at most 8 hours. | M | 3 |
| FR-ADM-016 | The admin app is served from its own origin (`admin.<domain>`) with a strict Content Security Policy; admin APIs live under `/v1/admin/...`, accept only tokens issued for the admin audience, and are never reachable from the customer or fleet apps. | M | 9 |
| FR-ADM-017 | Personal data is masked by default in lists (for example `m***@example.com`, last 4 digits of phone). Revealing full details requires a stated reason and is recorded in the audit log ("who looked at whose data, and why"). | M | 9 |
| FR-ADM-018 | Every admin write action requires a reason (free text, minimum 10 characters, or a reason code) that is stored with the audit entry. | M | 9 |
| FR-ADM-019 | Destructive or money-moving actions show an **impact preview** before confirmation (for example "Suspending Okafor Drive hides 60 vehicles from search; 14 upcoming bookings continue") and need a typed confirmation for the highest-risk ones (operator suspension, role removal). | M | 9 |
| FR-ADM-020 | Manual refunds above a configurable amount need approval by a second admin (four-eyes principle). With only one admin, the threshold is set high and the rule is documented as a known limitation. | S | 9 |
| FR-ADM-021 | No bulk destructive actions in Release 1 (no "suspend all", no bulk refunds). | M | 9 |
| FR-ADM-022 | A break-glass super admin account exists, is not used day to day, has its credentials stored offline, and alerts the owner whenever it signs in. | S | Later |
| FR-ADM-023 | Admin endpoints have their own rate limits; repeated authorisation failures on admin endpoints raise a security alert. | M | 9 |

## 4. Modules

### 4.1 Overview

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-024 | Home screen with today's key figures (bookings created and confirmed, revenue, refunds, payment success rate, active holds, hold expiry rate), each compared with the same day last week, and links into the detail. | S |
| FR-ADM-025 | "Needs attention" list: open refund reviews, failed refunds, unresolved reconciliation items, dead-letter messages, operators awaiting setup, flagged reviews, services not healthy. Each item links to where it is resolved. | S |

### 4.2 Global search

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-026 | One search box that finds bookings (reference), users (email, name, phone), operators (name), vehicles (registration number), payments (FleetOS or provider reference) and correlation IDs, with results grouped by type. Keyboard shortcut `/` focuses it. | S |

### 4.3 Users

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-001 to 003 | Search, view, suspend, reactivate, roles (core). | M |
| FR-ADM-027 | User detail shows profile, verification status, roles and admin groups, active sessions, bookings, payments, refund reviews, notifications sent, internal notes, and the user's audit history. | S |
| FR-ADM-028 | Support actions: resend verification email, revoke one or all sessions, lift a sign-in throttle block. | S |
| FR-ADM-029 | Handle a data subject request: export a user's personal data as a file, or anonymise the account (RULE-40), both with step-up authentication and audit. | S |

### 4.4 Operators

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-004, 005 | Create, invite, suspend (core). | M |
| FR-ADM-030 | Operator lifecycle status: `INVITED` → `ACTIVE` → `SUSPENDED` (→ `ACTIVE` again); onboarding checklist shows whether the operator has a location, a listed vehicle and an active admin. | M |
| FR-ADM-031 | Operator detail shows contacts, admins and staff, locations, fleet summary, bookings, revenue, cancellation and no-show rates, reviews and notes. | S |

### 4.5 Fleet oversight and categories

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-032 | Search vehicles across all operators; view any vehicle read-only. | S |
| FR-ADM-033 | Unlist a vehicle that breaks platform rules (misleading photos, wrong category) with a reason; the operator is notified and can fix and relist it. | S |
| FR-FLT-007 | Manage categories (core, in fleet requirements). | M |

### 4.6 Bookings

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-006, 007 | Cross-operator search and booking timeline (core). | M |
| FR-ADM-034 | Booking search filters: status, operator, location, date range, payment status, "has open issue". Saved filters per admin (Could). | S |
| FR-ADM-035 | Admin actions on a booking: resend confirmation or receipt; add an internal note; cancel under platform policy (full refund, reason required). Admins cannot change prices or dates on an existing booking. | S |
| FR-ADM-036 | The timeline highlights anomalies: payment succeeded but booking not confirmed, refund failed, notification failed, hold expired during payment. | S |

### 4.7 Payments, refunds and reconciliation

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-008, 009, 012 | Payments list, refund queue, reconciliation reports (core). | M |
| FR-ADM-037 | Payment detail shows attempts, provider references, webhook deliveries received (with signature check result and duplicate flag), refunds and the linked booking. Never card numbers. | S |
| FR-ADM-038 | Refund review screen shows the customer's reason, booking timeline, policy outcome, previous refunds and the refundable remainder; the decision (approve amount, reject) needs a reason and step-up authentication. | S |
| FR-ADM-039 | Retry a failed refund, after which normal retry rules apply. | S |
| FR-ADM-040 | Revenue report per operator and period: gross, refunds, net, booking count; exportable to CSV. | S |

### 4.8 Reviews moderation

| ID | Requirement | Pri |
|---|---|---|
| FR-REV-004 | Hide a review with a reason (core). | M |
| FR-ADM-041 | Moderation queue of reviews reported by operators or flagged automatically (abusive language, personal data in text); restore a hidden review. | S |

### 4.9 Notifications

| ID | Requirement | Pri |
|---|---|---|
| FR-NTF-012 | Notification status per booking or user (core). | S |
| FR-ADM-042 | Resend a notification; preview what any email template looks like with sample data. | S |

### 4.10 Platform operations

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-011 | Service health page (core). | M |
| FR-ADM-014 | Inspect and replay dead-letter messages (core). | S |
| FR-ADM-043 | Scheduled jobs page: hold expiry, reconciliation, auto no-show; last run, duration, outcome, next run, items processed; run now (Operations, audited). | S |
| FR-ADM-044 | Outbox backlog per service (oldest unpublished event age) and consumer lag per topic, with thresholds shown. | S |
| FR-ADM-045 | Feature flags: view the state of every flag per environment; change a flag in production with step-up authentication, reason and audit; see who changed what. | S |
| FR-ADM-046 | Links from each health item to its runbook and Grafana dashboard. | S |

### 4.11 Configuration

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-047 | Read-only view of the effective business settings (hold minutes, cancellation tiers, tax rate, grace periods, limits) and the release that set them. In Release 1 these change through code review, not through the dashboard, so every change is versioned and reviewed. | S |

### 4.12 Audit log

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-010 | Search the audit log (core). | M |
| FR-ADM-048 | Audit entries show actor, admin group used, action, resource, reason, before and after values, IP, user agent and correlation ID; entries link to the resource. Export with step-up authentication. | S |
| FR-ADM-049 | Admins can see their own recent actions on their profile page. | S |

### 4.13 Notes and support cases

| ID | Requirement | Pri |
|---|---|---|
| FR-ADM-050 | Internal notes on users, bookings and operators: author, time, text; visible only to admins; never shown to customers or operators. | S |
| FR-ADM-051 | Lightweight support case: link a customer issue to a booking, track status (open, waiting, resolved), and keep the communication log with it. | C |

## 5. Experience requirements

| ID | Requirement |
|---|---|
| NFR-ADM-UX-001 | Desktop first at 1280 px and wider; fully usable at 768 px; not designed for phones. |
| NFR-ADM-UX-002 | Dense, sortable, filterable tables with server-side pagination and sticky headers (column chooser: Could). |
| NFR-ADM-UX-003 | Every screen has a shareable URL that includes its filters, so admins can send each other exact views. |
| NFR-ADM-UX-004 | Times shown in the location's local time with UTC on hover; a toggle switches the whole app to UTC for incident work. |
| NFR-ADM-UX-005 | Consistent status badges (one colour and label per state, shared with the other apps), never colour alone. |
| NFR-ADM-UX-006 | Keyboard shortcuts for search, navigation and the most frequent actions; listed on a help overlay (`?`). |
| NFR-ADM-UX-007 | Loading, empty and error states everywhere; errors show the correlation ID so they can be traced. |
| NFR-ADM-UX-008 | Admin search and list API responses take under 1 second at p95, measured at the gateway on the reference data set. |
| NFR-ADM-UX-009 | WCAG 2.2 AA. |

## 6. Data and architecture notes (for Sprint 2)

- Admin screens read across services. To avoid slow chains of synchronous calls (NFR-REL-006), cross-service views such as the booking timeline and global search come from a **read model** built from domain events, not from joining service APIs at request time. Where it lives (an admin read service or projections inside existing services) is an ADR in Sprint 2.
- Writes always go to the owning service's API (for example a refund goes to the Payment service), never to a shared database.
- Each service writes its own audit entries; the admin audit view reads a combined audit stream.

## 7. Delivery

| Sprint | Admin scope |
|---|---|
| 3 | Admin MFA and session limits (FR-IAM-017, 019), audit entries for authentication |
| 4 | Operator onboarding (FR-ADM-004, 030), categories |
| 7 | Reconciliation data available; refund retry |
| 9 | The admin dashboard: everything marked M above. Items marked S are built if time allows; otherwise they move to the post-roadmap backlog |
| 11 | Dead-letter replay, jobs and outbox views with real telemetry |
| 12 | Security review of the admin surface |
