# 0003 · Check AI quota before generation and account for usage afterward

Accepted · 2026-02-21 · Retrospective

## Context

Chat and document writing both consume a user’s allowance. The server can check
the current balance before generation, but it only knows the actual model usage
after the provider reports it.

## Decision

Use a shared server guard with the authenticated user’s ID before starting
generation. Keep period and quota logic in the database package. Pass measured
usage to a workflow that resolves the period and model pricing for the event
date and adds the cost to the period total.

## Two paths through the same policy

```mermaid
flowchart TD
    Req[Authenticated request] --> Check{Period exists?}
    Check -->|Yes| Used[Read plan and accumulated cost]
    Check -->|No| Plan[Resolve subscription or free plan]
    Used --> Gate{Within quota?}
    Plan --> Gate
    Gate -->|No| Stop[Return quota result]
    Gate -->|Yes| Run[Run model]
    Run -->|Measured usage| Job[Accounting workflow]
    Job --> Sum[Price usage and update period total]
```

The guard is read-only. A first-time user can ask whether they have allowance
without creating a billing period. The guard and the accounting workflow follow
the same order: the active subscription's period, then any recorded period,
then the free plan. An unknown plan is a configuration error. Treating it as an exhausted quota would give the user
the wrong remedy.

A period covers the time from its start up to, but not including, its end. Paid
periods use Stripe's dates. Free periods last 30 days and end early when a paid
one starts. [`usage-period.ts`](../../packages/db/src/usage/usage-period.ts)
holds these rules, including what happens between a renewal and its webhook.

The accounting path can create a period. It groups quantities by unit and
selects the latest applicable price for that model, provider and unit at the
event date. The [gateway decision](0021-ai-gateway.md) explains how model names
match stored prices. A missing unit price produces a warning and that unit contributes
no cost. The workflow adds the calculated amount to the existing aggregate
in PostgreSQL, so concurrent increments need no client-side read and rewrite.

## Consequences

Both routes can report quota errors consistently. A check does not reserve
future spending. Concurrent requests can pass before the workflow records
earlier usage. Callers must distinguish a quota refusal from a generation
failure.

Suppose two requests both see the last available allowance. Neither request
reserves it, so both can start. An atomic increment protects the recorded
total from lost updates, but cannot prevent that overlap. A requirement for a
strict spending ceiling would need a new decision about reservations,
cancellation and settlement.

Test refusal before provider invocation and verify that the account shown a
quota error matches the authenticated session. Search has a separate fallback.
[#497](https://github.com/atomly/journl/pull/497) kept ordinary text matches
available when semantic results were unavailable.

## Evidence

- [Quota queries](../../packages/db/src/usage/usage-service.ts) show how the read path handles a missing period.
- [#141](https://github.com/atomly/journl/pull/141) introduced usage aggregates.
- [#169](https://github.com/atomly/journl/pull/169) moved accounting to Workflow.
- [#172](https://github.com/atomly/journl/pull/172) centralized quota checks.
- See the [guard](../../apps/web/src/usage/guards.ts), [accounting workflow](../../apps/web/src/workflows/model-usage.ts) and [writer route tests](../../apps/web/src/app/api/ai/document-writer/route.spec.ts).
- [Period tests](../../apps/web/src/usage/usage-periods.integration.spec.ts) cover renewals, cancellations, and late or duplicate webhooks.
