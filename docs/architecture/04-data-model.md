# Data Model (ERDs per Service)

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Related | [Service boundaries](03-service-boundaries.md) · [ADR-0004](../adr/0004-postgresql-database-per-service.md) · [ADR-0005](../adr/0005-booking-concurrency-exclusion-constraint.md) · [ADR-0006](../adr/0006-transactional-outbox-and-idempotent-consumers.md) · [Business rules](../requirements/business-rules.md) |

## Conventions (all services)

- **IDs**: UUID v7 (time-ordered, good index locality). Human-facing booking references are separate, random and non-sequential (FR-BKG-020).
- **Time**: `timestamptz`, stored in UTC (RULE-06). Location timezones are IANA names.
- **Money**: `bigint` minor units (cents) plus a `char(3)` currency; never floating point (RULE-20).
- **Soft states, not deletes**: records with history are never hard-deleted (RULE-32); personal data is anonymised in place (RULE-40).
- **Optimistic locking**: aggregates that admins and operators edit carry a `version` integer; an update with a stale version is rejected (lost-update protection).
- **Every publishing service** has `outbox`; **every consuming service** has `inbox` (ADR-0006). They are listed once here and omitted from the diagrams:

```mermaid
erDiagram
    OUTBOX {
        uuid id PK "eventId"
        text event_type
        int event_version
        text aggregate_type
        uuid aggregate_id "partition key"
        jsonb payload "IDs and amounts, no personal data"
        uuid correlation_id
        uuid causation_id
        timestamptz created_at
        timestamptz published_at "null until relayed"
    }
    INBOX {
        uuid event_id PK
        text consumer
        timestamptz processed_at
    }
```

---

## 1. Identity (`identity_db`)

```mermaid
erDiagram
    USER ||--o{ ROLE_ASSIGNMENT : has
    USER ||--o{ ADMIN_GROUP_MEMBER : "belongs to"
    USER ||--o{ STAFF_LOCATION : "works at"
    USER ||--o{ MFA_CREDENTIAL : has
    USER ||--o{ RECOVERY_CODE : has
    USER ||--o{ SESSION : opens
    SESSION ||--o{ REFRESH_TOKEN : rotates
    USER ||--o{ ONE_TIME_TOKEN : receives
    INVITATION }o--|| USER : "invited by"

    USER {
        uuid id PK
        citext email UK
        timestamptz email_verified_at
        text password_hash "Argon2id PHC string"
        text full_name
        text phone
        text status "ACTIVE SUSPENDED DELETED"
        int version
        timestamptz created_at
        timestamptz anonymised_at
    }
    ROLE_ASSIGNMENT {
        uuid user_id FK
        text role "CUSTOMER OPERATOR_ADMIN OPERATOR_STAFF PLATFORM_ADMIN"
        uuid operator_id "operator roles only"
    }
    ADMIN_GROUP_MEMBER {
        uuid user_id FK
        text admin_group "SUPPORT FINANCE OPERATIONS SUPER_ADMIN"
    }
    STAFF_LOCATION {
        uuid user_id FK
        uuid location_id "reference to Fleet, no FK across databases"
    }
    MFA_CREDENTIAL {
        uuid id PK
        uuid user_id FK
        text type "TOTP"
        bytea secret_encrypted
        timestamptz confirmed_at
    }
    RECOVERY_CODE {
        uuid id PK
        uuid user_id FK
        text code_hash
        timestamptz used_at
    }
    SESSION {
        uuid id PK "sid claim"
        uuid user_id FK
        uuid family_id
        text audience "fleetos-web fleetos-fleet fleetos-admin"
        timestamptz last_used_at
        timestamptz idle_expires_at
        timestamptz absolute_expires_at
        timestamptz revoked_at
        text revoke_reason
        text user_agent
        text ip_prefix
    }
    REFRESH_TOKEN {
        uuid id PK
        uuid session_id FK
        text token_hash UK "SHA-256"
        timestamptz issued_at
        timestamptz rotated_at
        uuid replaced_by
        timestamptz grace_until "10 s reuse grace"
    }
    ONE_TIME_TOKEN {
        text token_hash PK
        uuid user_id FK
        text purpose "VERIFY_EMAIL RESET_PASSWORD"
        timestamptz expires_at
        timestamptz used_at
    }
    INVITATION {
        uuid id PK
        citext email
        uuid operator_id
        text role
        text token_hash UK
        uuid invited_by FK
        timestamptz expires_at
        timestamptz accepted_at
    }
    AUDIT_RECORD {
        uuid id PK
        timestamptz occurred_at
        text service
        uuid actor_id "pseudonymous"
        text actor_type
        text admin_group
        text action
        text resource_type
        uuid resource_id
        text reason
        jsonb changes "field names and non-personal values"
        text ip_prefix
        uuid correlation_id
        text retention_class "FINANCIAL_7Y DEFAULT_1Y"
    }
```

Key constraints: `user.email` unique (case-insensitive); one confirmed TOTP credential per user; `refresh_token.token_hash` unique; `audit_record` insert-only for the application role (no UPDATE or DELETE grant, NFR-SEC-011).

## 2. Fleet (`fleet_db`)

```mermaid
erDiagram
    OPERATOR ||--o{ LOCATION : runs
    OPERATOR ||--o{ VEHICLE : owns
    LOCATION ||--o{ VEHICLE : "based at"
    CATEGORY ||--o{ VEHICLE : groups
    VEHICLE ||--o{ VEHICLE_PHOTO : has
    VEHICLE ||--o{ MAINTENANCE_WINDOW : "scheduled for"

    OPERATOR {
        uuid id PK
        text name
        text status "INVITED ACTIVE SUSPENDED"
        text contact_email
        text contact_phone
        int turnaround_buffer_minutes "default 120, 0 to 1440"
        int version
    }
    LOCATION {
        uuid id PK
        uuid operator_id FK
        text name
        text address
        numeric latitude
        numeric longitude
        text timezone "IANA"
        jsonb opening_hours
        text contact_phone
        boolean active
        int version
    }
    CATEGORY {
        uuid id PK
        text name UK
        text description
        int display_order
    }
    VEHICLE {
        uuid id PK
        uuid operator_id FK
        uuid location_id FK
        uuid category_id FK
        text registration_number UK
        text make
        text model
        int year
        text transmission
        text fuel_type
        int seats
        int doors
        int luggage
        bigint daily_rate_minor
        char currency
        text description
        text operational_status "ACTIVE IN_MAINTENANCE RETIRED"
        boolean listed
        timestamptz retired_at
        int version
    }
    VEHICLE_PHOTO {
        uuid id PK
        uuid vehicle_id FK
        text storage_key "Spaces object, metadata stripped"
        int position
        boolean is_cover
    }
    MAINTENANCE_WINDOW {
        uuid id PK
        uuid vehicle_id FK
        timestamptz starts_at
        timestamptz ends_at
        text type
        text note
        text status "SCHEDULED COMPLETED CANCELLED"
        uuid booking_block_id "calendar block in Booking"
    }
```

Key constraints: `registration_number` unique across the platform (RULE-30); a vehicle can be `listed` only with required fields and a cover photo (RULE-31, checked in the application, backed by a check constraint on required columns); `daily_rate_minor > 0`; `ends_at > starts_at`.

## 3. Booking (`booking_db`)

```mermaid
erDiagram
    VEHICLE_COPY ||--o{ BOOKING : "is booked as"
    VEHICLE_COPY ||--o{ CALENDAR_BLOCK : "blocked by"
    BOOKING ||--o| CALENDAR_BLOCK : holds
    BOOKING ||--o{ BOOKING_STATE_CHANGE : records
    BOOKING ||--o{ CONDITION_RECORD : "inspected in"
    BOOKING ||--o| REVIEW : "reviewed in"
    BOOKING ||--o{ BOOKING_TIMELINE : "explained by"
    VEHICLE_COPY ||--o{ DAILY_VEHICLE_STATS : measures

    VEHICLE_COPY {
        uuid vehicle_id PK
        uuid operator_id
        uuid location_id
        text location_timezone
        text category
        text name
        jsonb specs
        bigint daily_rate_minor
        text operational_status
        boolean listed
        boolean operator_active
        boolean location_active
        int turnaround_minutes
        text cover_photo_url
        numeric rating_avg
        int rating_count
        bigint source_version "last Fleet event applied"
    }
    BOOKING {
        uuid id PK
        text reference UK "FL-7K3Q9P"
        uuid customer_id
        uuid vehicle_id FK
        uuid operator_id
        uuid location_id
        text status "PENDING_PAYMENT CONFIRMED ACTIVE COMPLETED CANCELLED EXPIRED PAYMENT_FAILED"
        timestamptz pickup_at
        timestamptz return_at
        timestamptz hold_expires_at
        int charged_days
        bigint daily_rate_minor
        bigint subtotal_minor
        bigint discount_minor
        bigint tax_minor
        bigint total_minor
        char currency
        int tax_rate_bp "basis points, 900 = 9%"
        text policy_version
        jsonb policy "tiers snapshot, RULE-22"
        jsonb declarations "age 21+, licence"
        text idempotency_key
        bigint refund_due_minor
        text cancel_reason
        text cancelled_by
        timestamptz picked_up_at
        int pickup_odometer
        timestamptz returned_at
        int return_odometer
        boolean late_return
        int version
        timestamptz created_at
    }
    CALENDAR_BLOCK {
        uuid id PK
        uuid vehicle_id FK
        text kind "booking maintenance"
        uuid booking_id FK
        uuid maintenance_id
        tstzrange period "[pickup, return + buffer)"
        boolean active
    }
    BOOKING_STATE_CHANGE {
        uuid id PK
        uuid booking_id FK
        text from_status
        text to_status
        text actor_type
        uuid actor_id
        text reason
        timestamptz at
    }
    CONDITION_RECORD {
        uuid id PK
        uuid booking_id FK
        text stage "PICKUP RETURN"
        text notes
        text fuel_level
        jsonb photo_keys
        uuid recorded_by
        timestamptz at
    }
    REVIEW {
        uuid id PK
        uuid booking_id FK "unique"
        uuid customer_id
        uuid vehicle_id
        int rating "1 to 5"
        text body "max 1000"
        boolean visible
        text hidden_reason
        timestamptz created_at
    }
    BOOKING_TIMELINE {
        uuid id PK
        uuid booking_id FK
        timestamptz at
        text kind
        text summary
        uuid source_event_id UK
        uuid correlation_id
    }
    DAILY_VEHICLE_STATS {
        uuid vehicle_id PK
        date day PK
        int booked_minutes
        int bookable_minutes
        bigint revenue_minor
    }
```

Key constraints:
- `calendar_block`: `EXCLUDE USING gist (vehicle_id WITH =, period WITH &&) WHERE (active)` (ADR-0005).
- `booking`: unique `(customer_id, idempotency_key)` (FR-BKG-002); check `return_at > pickup_at`; check `total_minor = subtotal_minor - discount_minor + tax_minor`; partial index on `(vehicle_id, hold_expires_at) WHERE status = 'PENDING_PAYMENT'` for stale-hold expiry.
- `review`: unique `booking_id` (RULE-35); check `rating BETWEEN 1 AND 5`.

## 4. Payment (`payment_db`)

```mermaid
erDiagram
    PAYABLE ||--o| PAYMENT : "paid by"
    PAYMENT ||--o{ PAYMENT_ATTEMPT : tries
    PAYMENT ||--o{ REFUND : "refunded by"
    PAYMENT_ATTEMPT ||--o{ REFUND : "refunds charge"
    PAYABLE ||--o{ REFUND_REVIEW : "reviewed in"
    RECONCILIATION_RUN ||--o{ RECONCILIATION_ITEM : finds

    PAYABLE {
        uuid booking_id PK "from BookingCreated"
        uuid customer_id
        uuid operator_id
        bigint amount_minor
        char currency
        text booking_status "latest seen"
        timestamptz hold_expires_at
    }
    PAYMENT {
        uuid id PK
        uuid booking_id FK "unique"
        text status "CREATED PROCESSING SUCCEEDED FAILED PARTIALLY_REFUNDED REFUNDED"
        bigint captured_minor
        bigint refunded_minor
        char currency
        int version
    }
    PAYMENT_ATTEMPT {
        uuid id PK
        uuid payment_id FK
        int attempt_no
        text idempotency_key UK
        text provider_reference
        text status "PROCESSING SUCCEEDED FAILED"
        text failure_code
        text card_brand
        text card_last4
        timestamptz started_at
        timestamptz completed_at
    }
    REFUND {
        uuid id PK
        uuid payment_id FK
        uuid attempt_id FK "the charge being refunded"
        text source_type "CANCELLATION LATE_PAYMENT REVIEW MANUAL DUPLICATE_CHARGE"
        uuid source_id
        bigint amount_minor
        text status "REQUESTED PROCESSING SUCCEEDED FAILED"
        text provider_reference
        int attempts
        text last_error
        timestamptz requested_at
        timestamptz completed_at
    }
    REFUND_REVIEW {
        uuid id PK
        uuid booking_id FK
        uuid customer_id
        text reason
        text status "OPEN APPROVED REJECTED"
        uuid decided_by
        bigint decided_amount_minor
        text decision_reason
        timestamptz created_at
    }
    WEBHOOK_EVENT {
        text provider_event_id PK
        text type
        boolean signature_valid
        jsonb payload
        int duplicate_count
        timestamptz received_at
        timestamptz processed_at
    }
    RECONCILIATION_RUN {
        uuid id PK
        timestamptz started_at
        timestamptz finished_at
        int checked
        int mismatches
    }
    RECONCILIATION_ITEM {
        uuid id PK
        uuid run_id FK
        uuid booking_id
        text finding
        text action_taken
    }
```

Key constraints:
- **One attempt in progress per payment** (RULE-13): partial unique index `UNIQUE (payment_id) WHERE status = 'PROCESSING'`.
- **One refund per source** (RULE-43): unique `(source_type, source_id)`.
- **Never over-refund** (RULE-26): `CHECK (refunded_minor <= captured_minor)` on `payment`, updated in the same transaction as the refund row under a row lock.
- `webhook_event.provider_event_id` primary key gives duplicate-webhook protection (FR-PAY-004).
- No card numbers or CVV anywhere (FR-PAY-009); only brand and last four.

## 5. Notification (`notification_db`)

```mermaid
erDiagram
    TEMPLATE ||--o{ NOTIFICATION : renders
    NOTIFICATION ||--o{ DELIVERY_ATTEMPT : tries

    TEMPLATE {
        text key PK
        int version PK
        text subject
        text html
        text text_body
    }
    NOTIFICATION {
        uuid id PK
        uuid recipient_user_id
        text channel "EMAIL"
        text template_key
        int template_version
        uuid source_event_id UK "one notification per triggering event"
        uuid booking_id
        text status "QUEUED SENT FAILED DEAD"
        int attempts
        text last_error
        text provider_message_id
        timestamptz created_at
        timestamptz sent_at
    }
    DELIVERY_ATTEMPT {
        uuid id PK
        uuid notification_id FK
        timestamptz at
        text outcome
        text error
    }
```

Contact details are fetched from Identity at send time and not stored (NFR-PRIV-003). `source_event_id` unique enforces "sent at most once per event" (FR-NTF-011).

## 6. Assistant (`assistant_db`)

```mermaid
erDiagram
    CONVERSATION ||--o{ MESSAGE : contains
    MESSAGE ||--o{ TOOL_CALL : makes
    MESSAGE ||--o| FEEDBACK : receives

    CONVERSATION {
        uuid id PK
        uuid user_id
        text app "CUSTOMER FLEET ADMIN"
        timestamptz created_at
        timestamptz expires_at "30 days"
        timestamptz deleted_at
    }
    MESSAGE {
        uuid id PK
        uuid conversation_id FK
        text role "user assistant"
        text content "personal data masked"
        int input_tokens
        int output_tokens
        bigint cost_micro_usd
        timestamptz created_at
    }
    TOOL_CALL {
        uuid id PK
        uuid message_id FK
        text tool
        jsonb params_masked
        text status
        int duration_ms
        uuid correlation_id
    }
    FEEDBACK {
        uuid id PK
        uuid message_id FK
        text rating "UP DOWN"
        text comment
    }
    SPEND_LEDGER {
        text month PK "2027-03"
        bigint spent_micro_usd
        bigint cap_micro_usd "25 USD"
    }
```

Conversations past `expires_at` are deleted by a daily job (FR-AI-008).

## 7. Cross-database references

IDs that point into another service's database (for example `booking.customer_id`, `staff_location.location_id`) are plain UUIDs **without foreign keys**, because no database can see another. Their validity is maintained by events: when a user is anonymised or an operator suspended, the owning service publishes an event and holders update their copies.
