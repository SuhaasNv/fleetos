# Components (C4 Level 3)

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Related | [Containers](02-containers.md) · [ADR-0003](../adr/0003-nestjs-for-services.md) (layers) · [Data model](04-data-model.md) · [Sequences](06-sequences.md) |

Level 3 zooms into one container and shows its main parts. Every service follows the same four layers (ADR-0003): **api** (controllers, DTOs), **application** (use cases, ports), **domain** (rules, no framework code) and **infrastructure** (database, broker, HTTP clients). Booking and Payment get full diagrams because they carry the hardest logic; the others are summarised in tables.

## 1. Booking service

```mermaid
flowchart TB
    subgraph api[api layer]
        SC[Search controller]
        BC[Booking controller]
        FC[Fleet booking controller<br/>counter actions, analytics]
        AC[Admin controller<br/>search, timeline]
        IC[Internal controller<br/>maintenance blocks]
    end
    subgraph app[application layer]
        SQ[SearchVehicles query]
        RQ[QuoteRental query]
        RV[ReserveVehicle command]
        CN[CancelBooking command]
        CA[Counter commands<br/>pickup, return, no-show]
        PH[Payment result handler<br/>saga steps, RULE-08]
        MB[Maintenance block command]
        EX[Hold expiry job]
        PR[Projections<br/>vehicle copy, timeline, stats, ratings]
    end
    subgraph dom[domain layer]
        BA[Booking aggregate<br/>state machine]
        PC[Pricing<br/>charged days, tax]
        CP[Cancellation policy]
        AV[Availability rules]
    end
    subgraph infra[infrastructure layer]
        BR[Booking repository<br/>hold transaction SQL]
        VR[Vehicle copy repository]
        OB[Outbox relay]
        CO[Event consumers + inbox]
        CH[Search cache<br/>Redis]
    end
    SC --> SQ --> CH
    SQ --> VR
    BC --> RQ & RV & CN
    FC --> CA
    AC --> PR
    IC --> MB
    RV & CN & CA & MB & EX & PH --> BA
    BA --> PC & CP & AV
    RV & CN & CA & MB & EX & PH --> BR
    BR --> OB
    CO --> PH & PR
```

| Component | Responsibility | Requirements |
|---|---|---|
| Booking aggregate | Owns the state machine; rejects any transition not in the lifecycle table | FR-BKG-015, business workflows |
| Pricing | Charged days on the local calendar, subtotal, tax, total in minor units; pure functions with property-based tests | RULE-17 to RULE-20 |
| Cancellation policy | Refund for a booking from its stored policy snapshot and the current time | RULE-22 to RULE-25 |
| Availability rules | Which vehicle-copy states are bookable | RULE-07 |
| ReserveVehicle | Idempotency, limits, the hold transaction (ADR-0005) | FR-BKG-001 to 005 |
| Payment result handler | Saga steps for payment events, late-payment decision | FR-BKG-006 to 008, RULE-08 |
| Hold expiry job | Marks expired holds every 30 seconds; safe with several replicas (`SKIP LOCKED`) | FR-BKG-005 |
| Projections | Vehicle copy from Fleet events, booking timeline, daily stats, ratings | ADR-0019 |

## 2. Payment service

```mermaid
flowchart TB
    subgraph api[api layer]
        PCt[Payment controller]
        WH[Webhook controller<br/>raw body]
        RRC[Refund review controller]
        PAC[Admin payment controller]
    end
    subgraph app[application layer]
        SP[StartPayment command]
        HW[HandleWebhook command]
        RF[IssueRefund command]
        DR[DecideRefundReview command]
        PO[Status poller]
        RC[Reconciliation job]
        BH[Booking event handler<br/>payables, refunds due]
    end
    subgraph dom[domain layer]
        PA[Payment aggregate<br/>attempts, captured, refunded]
        RA[Refund rules<br/>one per source, never above captured]
    end
    subgraph infra[infrastructure layer]
        PRV[Provider port]
        SIM[Simulator adapter]
        REAL[Provider adapter, later]
        SIG[Signature verifier]
        PRP[Payment repository]
        OBX[Outbox relay]
        CNS[Event consumers + inbox]
    end
    PCt --> SP
    WH --> SIG --> HW
    RRC --> RF
    PAC --> DR --> RF
    CNS --> BH --> RF
    SP & HW & RF & PO & RC --> PA
    RF --> RA
    SP & RF & PO --> PRV
    PRV --> SIM
    PRV -.-> REAL
    SP & HW & RF & DR & RC --> PRP
    PRP --> OBX
```

The **provider port** is the anti-corruption layer: the simulator implements it now with test tokens for success, decline, timeout, delayed, duplicate and out-of-order webhooks (FR-PAY-003); a real provider's adapter implements the same port later without touching the domain.

## 3. Other services

| Service | Main components |
|---|---|
| **API gateway** | Route table per route group; JWT verifier with JWKS cache and audience check; revocation check (Redis); rate limiter (Redis with in-memory fallback); request validation and size limits; correlation ID middleware; problem-details error mapper; circuit breakers per upstream; raw-body passthrough for webhooks |
| **Identity** | Auth controller (register, login, MFA, refresh, logout, reset); User aggregate; Session aggregate with refresh-token family; Argon2id hasher on a bounded worker pool; TOTP verifier; token issuer and JWKS publisher; invitation flow; audit store consumer; outbox |
| **Fleet** | Vehicle, location, operator and category controllers; Vehicle aggregate (listing rules, status); photo pipeline (validate, strip metadata, resize, upload to Spaces); maintenance command calling Booking's internal API with a timeout and retry; outbox |
| **Notification** | Event consumers with inbox; template renderer (HTML and text); contact lookup client (Identity); email port with Mailpit and provider adapters; retry scheduler and DLQ handling; delivery log |
| **Assistant** | Conversation controller with server-sent events; Claude client (official SDK, tool runner, prompt caching); tool registry (read tools, prepare tools returning confirmation cards) calling the gateway with the user's token; masking filter; spend ledger and limits; evaluation harness (Sprint 11) |
