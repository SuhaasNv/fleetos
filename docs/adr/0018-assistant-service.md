# 0018. A separate Assistant service, using the Claude API with the user's own permissions

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | FR-AI-001 to 017, NFR-AI-001 to 009, AI-P1 to AI-P8, Q16, Q18, F-11, R-23 |

## Context

Each app gets an AI assistant that shortens tasks without ever acting unasked or gaining rights the user doesn't have ([AI assistant](../requirements/ai-assistant.md)). Spend is capped at $25 a month. The assistant must fail without affecting anything else.

## Problem

Where does the assistant live, how does it act, and how is it kept safe from prompt injection and cost abuse?

## Decision

- **A sixth service**, `assistant-service`, owning conversations, messages, tool calls and feedback in `assistant_db` (30-day retention).
- **Model access** through the official Anthropic TypeScript SDK (`@anthropic-ai/sdk`), tool use via the SDK's tool runner, streamed responses to the browser over server-sent events, prompt caching for the system prompt and tool definitions. Model: Claude Opus 5.5 at low effort for chat, re-evaluated against the evaluation set before launch (Q18).
- **Tools call FleetOS public APIs through the gateway with the user's own access token.** The assistant has no service account and no database access to other services.
- **Read tools** run directly; **prepare tools** only return a confirmation card, and the browser performs the action through the normal API when the user taps confirm (AI-P4).
- **Safety**: tool results return masked personal data; user-written text is shown verbatim beside any summary; the model's output is rendered as text, with links built only by the app from returned IDs (FR-AI-017); at most 8 tool calls per message; refusals and outages produce a polite hand-over to a person.
- **Cost control**: per-user daily message limit, per-conversation token limit, monthly cap with an alert at 80% and automatic switch-off at 100%; an admin feature flag can turn it off per app.

## Alternatives considered

| Option | Why not |
|---|---|
| Assistant inside the gateway | Puts business logic and a costly external dependency in the request path of every call |
| Assistant inside Booking | Couples AI cost and failure to the most critical service |
| A service account with broad API rights | Any prompt injection could then reach other users' data; acting as the user removes that class of attack |
| A hosted agent platform | Less code, but the tools here are FleetOS's own APIs and the app must render cards and confirmations itself |

## Consequences

- The assistant can never see or do more than the signed-in user could in the normal interface.
- Its outages, cost and data retention are isolated (F-11).
- Evaluations (NFR-AI-002 to 004) are a release gate for the assistant.

## Trade-offs

One more service and database to run; tool calls go back through the gateway, the documented exception to the two-hop rule (NFR-REL-006).
