# 0008. Redpanda for events, with versioned JSON Schema contracts

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | Brief section 8, NFR-REL-001, NFR-REL-003, delivery strategy 3.3, ADJ-9, F-03 |

## Context

Services share facts through events (service boundaries, section 4). The brief asks for Kafka-compatible streaming via Redpanda, versioned event contracts with a fixed envelope, idempotent consumers and dead-letter queues. The broker arrives in Sprint 5 (ADJ-9).

## Problem

Which broker, and what shape must every event have, so that producers and consumers can evolve independently and failures are visible?

## Decision

**Broker**: Redpanda, single node in dev and staging, one per environment; a single node in production too, with durability coming from the outbox (ADR-0006): any event lost by the broker can be republished from the producer's database.

**Topics**: one topic per producing context and aggregate, named `<context>.<aggregate>.v<major>`, for example `booking.booking.v1`, `payment.payment.v1`, `fleet.vehicle.v1`. Partition key: the aggregate ID, so one booking's events stay in order. Each consumer group has a dead-letter topic `<topic>.dlq.<consumer>`.

**Envelope** (every event):

```json
{
  "eventId": "uuid",
  "eventType": "PaymentSucceeded",
  "eventVersion": 1,
  "aggregateType": "payment",
  "aggregateId": "uuid",
  "occurredAt": "2027-02-24T10:15:30.123Z",
  "correlationId": "uuid",
  "causationId": "uuid of the event or request that caused this one",
  "producer": "payment-service",
  "payload": { }
}
```

**Contracts**: each event type and version has a JSON Schema in `packages/event-contracts`, owned by the producer. CI checks compatibility: within a version only optional fields may be added; a breaking change needs `eventVersion + 1`, published alongside the old one until every consumer moves. Payloads carry IDs and amounts, never names, emails or phone numbers (NFR-PRIV-003).

## Alternatives considered

| Option | Why not |
|---|---|
| Apache Kafka | Same protocol, but needs more memory and moving parts on a laptop; Redpanda is a single binary with ARM64 images |
| RabbitMQ or NATS | Good queues, but the brief asks for Kafka-compatible streaming, and replayable ordered logs suit projections (vehicle copy, timeline) |
| Avro or Protobuf with a schema registry | Smaller messages and stronger tooling; JSON Schema is readable in logs and the admin DLQ viewer, and volumes are small. Redpanda's built-in registry can be added later |
| Cloud-managed Kafka | DigitalOcean offers managed Kafka, but at a price well above the whole cluster budget |

## Consequences

- Any service can replay a topic to rebuild a projection.
- Consumer lag and DLQ size are first-class metrics (FR-ADM-011, FR-ADM-044).
- A single broker node is a single point of failure for event delivery (not for data); outages delay confirmations but lose nothing (F-03).

## Trade-offs

JSON is larger and slower than binary formats; acceptable at FleetOS volumes and worth it for readability while learning.
