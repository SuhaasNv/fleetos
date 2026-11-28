# Threat Model (STRIDE), First Version

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2). Updated every sprint (ADJ-5); reviewed in Sprint 12 |
| Last updated | 2026-11-28 |
| Related | [System context](../architecture/01-system-context.md) · [Containers](../architecture/02-containers.md) · [NFR-SEC](../requirements/non-functional-requirements.md#6-security-nfr-sec) · [ADR-0012](../adr/0012-authentication-tokens.md) · [ADR-0016](../adr/0016-secrets-sealed-secrets.md) |

## How to read this

**STRIDE** is a checklist of six ways systems get attacked: **S**poofing (pretending to be someone), **T**ampering (changing data or messages), **R**epudiation (denying having done something), **I**nformation disclosure (seeing what you shouldn't), **D**enial of service (making it unavailable or expensive), **E**levation of privilege (gaining rights you don't have). For each place where trust changes, we ask all six questions, write down the threat, the control that stops it and what risk remains.

Likelihood × impact uses the risk register's 1 to 5 scale. Controls reference requirement IDs so each one has a test.

## 1. Assets

| Asset | Why it matters |
|---|---|
| Customer accounts and sessions | Takeover means bookings, refunds and personal data in someone else's hands |
| Admin and operator accounts | Takeover means platform-wide or operator-wide damage |
| Booking and calendar integrity | Double bookings break promise OBJ-1 |
| Money state (charges, refunds) | Duplicate charges or fraudulent refunds break promise OBJ-2 |
| Personal data | Names, emails, phones, booking history |
| Signing keys and secrets | JWT key, webhook secret, database passwords, Claude API key |
| Availability and spend | Outages and runaway costs (AI, cloud) |

## 2. Trust boundaries

```mermaid
flowchart LR
    U[Browsers<br/>untrusted] -->|TB1 HTTPS| GW[Gateway]
    PSP[Payment provider] -->|TB2 signed webhooks| GW
    GW -->|TB3 cluster network| S[Services]
    S -->|TB4| DB[(Databases)]
    S -->|TB5| BR{{Broker}}
    AS[Assistant] -->|TB6 prompts and tool results| LLM[Claude API]
    CI[GitHub Actions] -->|TB7 images, promotion PRs| K8s[Cluster via Argo CD]
```

## 3. Threats by boundary

### TB1: Browsers to gateway

| STRIDE | Threat | Controls | L × I | Residual |
|---|---|---|---|---|
| S | Password guessing, credential stuffing | Argon2id with bounded pool (NFR-SEC-001); throttling per account and IP (FR-IAM-011); breached-password check (FR-IAM-010); MFA for admins (FR-IAM-017) | 3 × 4 | Low: customers without MFA remain exposed to reused passwords; operator-admin MFA is a Should |
| S | Stolen refresh token replayed | Rotation with reuse detection revoking the family (FR-IAM-004); HttpOnly SameSite=Strict cookie (NFR-SEC-003) | 2 × 4 | Low |
| S | Stolen access token used | 15-minute lifetime; admin and operator revocation list (FR-IAM-013) | 2 × 3 | Customer tokens usable up to 15 minutes after revocation (accepted) |
| T | Mass assignment (sending `status`, `totalMinor` or `role` in a request body) | Zod schemas whitelist fields per endpoint (ADR-0010); prices always computed server-side (RULE-14) | 3 × 5 | Low; tested per endpoint |
| T | Price tampering on checkout | Charge amount taken from the stored quote, never from the client (FR-PAY-001) | 2 × 5 | Very low |
| I | **Broken object-level authorisation**: reading another customer's booking by changing an ID | Ownership check in every service's application layer; 404 for others' resources; negative test per endpoint (NFR-SEC-005) | 4 × 5 | Medium until tests cover every endpoint; top item for code review |
| I | Cross-operator data access | `opr` claim checked against every operator-owned record (FR-OPS-009) | 3 × 5 | Same as above |
| I | Enumeration of accounts | Identical responses for unknown emails on register and reset (WF-01, FR-IAM-007) | 3 × 2 | Low |
| I | XSS stealing tokens or data | React escaping; strict CSP and security headers (NFR-SEC-013); access token in memory only | 2 × 4 | Low |
| D | Request floods, expensive search queries | Gateway rate limits (NFR-SEC-004); paginated, indexed search; Envoy connection limits (ADR-0017) | 3 × 3 | Medium: no dedicated DDoS protection beyond the load balancer |
| D | Inventory hoarding (holding many cars unpaid) | Pending limit per customer and per IP or device (RULE-12) | 3 × 3 | Low |
| E | Customer calling admin routes | Admin routes accept only `fleetos-admin` audience; permission per operation (FR-ADM-016, FR-IAM-012) | 2 × 5 | Low |
| E | Staff performing operator-admin actions | Role and permission checks; staff limited to locations (FR-OPS-009) | 2 × 4 | Low |
| R | Admin denies issuing a refund or role change | Audit log with actor, reason, before and after, append-only (NFR-SEC-011, FR-ADM-018) | 2 × 3 | Low |

### TB2: Payment provider to FleetOS

| STRIDE | Threat | Controls | L × I | Residual |
|---|---|---|---|---|
| S | Forged webhook claiming a payment succeeded | HMAC signature over timestamp and raw body; secret per environment (FR-PAY-004) | 2 × 5 | Low |
| T | Replayed old webhook | Timestamp tolerance 5 minutes; provider event ID stored once (NFR-SEC-014) | 2 × 4 | Very low |
| D | Duplicate or out-of-order webhooks causing double effects | Idempotent processing; state checks never move a payment backwards (FR-PAY-005) | 4 × 4 | Low (expected behaviour, tested in F-02) |
| T | Double charge from concurrent attempts | One attempt in progress per payment, enforced by a unique index (RULE-13); duplicate refunds by reconciliation | 2 × 5 | Low |
| I | Card data exposure | FleetOS never receives card numbers (NFR-SEC-010) | 1 × 5 | Very low |

### TB3 to TB5: Inside the cluster (services, databases, broker)

| STRIDE | Threat | Controls | L × I | Residual |
|---|---|---|---|---|
| S | A compromised pod calling other services as if it were the gateway | Services verify JWTs themselves (ADR-0012); default-deny network policies allow only listed calls; `/internal` routes reachable only from Fleet to Booking | 2 × 4 | Medium: no mutual TLS between services yet (Sprint 10 ADR) |
| T | Forged events on the broker | Broker reachable only inside the namespace; producers authenticated (SASL) from Sprint 10; consumers validate schemas | 2 × 4 | Medium in dev; low after SASL |
| T | SQL injection | Parameterised queries only, raw SQL only in reviewed repositories (ADR-0010) | 2 × 5 | Low |
| I | One service reading another's data | Separate database users and grants per service (ADR-0004) | 2 × 4 | Low |
| I | Personal data in logs or events | Masking in logs (NFR-SEC-015); IDs only in events (NFR-PRIV-003) | 3 × 3 | Low |
| D | Poison event blocking a consumer | Retries then DLQ (NFR-REL-003) | 3 × 3 | Low |
| R | Changes to production with no record | Changes only through Git and Argo CD; break-glass actions logged (ADR-0015) | 2 × 3 | Low |

### TB6: Assistant to the AI model

| STRIDE | Threat | Controls | L × I | Residual |
|---|---|---|---|---|
| E | Prompt injection in a review or refund reason makes the assistant fetch other users' data | Tools use the signed-in user's own token; no service account (ADR-0018) | 3 × 5 | Low: the attack can only reach what the victim can already see |
| T | Manipulated summary steering an admin's refund decision | Original text shown verbatim beside the summary; admin decides (FR-AI-017, AI-A2) | 3 × 3 | Medium; the admin remains the control |
| I | Exfiltration through links or images in AI output | Output rendered as text; links built only from tool-returned IDs (FR-AI-017) | 2 × 4 | Low |
| D | Cost abuse | Per-user limits, token limits, $25 monthly cap with automatic switch-off (NFR-AI-005) | 3 × 2 | Low |
| E | Assistant performing an action unasked | Prepare tools only return confirmation cards; the user's tap runs the normal API (AI-P4) | 2 × 4 | Low |

### TB7: Supply chain and deployment

| STRIDE | Threat | Controls | L × I | Residual |
|---|---|---|---|---|
| T | Malicious dependency or compromised GitHub Action | Lockfile; Dependabot or Renovate; actions pinned by commit SHA; dependency scanning (NFR-SEC-012) | 3 × 4 | Medium (industry-wide risk) |
| T | Tampered image deployed | Images signed and attested; deployed by digest (delivery strategy section 7) | 2 × 4 | Low |
| I | Secrets leaked through Git or CI logs | Sealed Secrets; secret scanning in CI and pre-commit; CI never holds cluster credentials (ADR-0015, ADR-0016) | 2 × 5 | Low |
| E | CI token used to change infrastructure | Terraform token scoped to needed resources; apply only after the owner approves | 2 × 4 | Low |

## 4. Top risks to watch

1. **Broken object-level authorisation** (TB1): the most common API flaw; every endpoint needs an "other customer" and "other operator" test before it is done.
2. **No mutual TLS inside the cluster** (TB3): decide in the Sprint 10 ADR between Cilium encryption, a service mesh, or accepting network policies alone.
3. **Customer accounts without MFA** (TB1): consider optional passkeys or TOTP for customers after Release 1.
4. **Supply chain** (TB7): keep automated updates and scanning on from the first commit.

## 5. Out of scope for this version

Physical security, the payment provider's own security, DigitalOcean platform internals, social engineering of the owner. Revisit before production (Sprint 12).
