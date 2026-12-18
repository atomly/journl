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

## Consequences

Both routes can report quota errors consistently. A check does not reserve
future spending. Concurrent requests can pass before the workflow records
earlier usage. Callers must distinguish a quota refusal from a generation
failure.

## Evidence

- [#141](https://github.com/atomly/journl/pull/141) introduced usage aggregates.
- [#169](https://github.com/atomly/journl/pull/169) moved accounting to Workflow.
- [#172](https://github.com/atomly/journl/pull/172) centralized quota checks.
- See the [guard](../../apps/web/src/usage/guards.ts), [accounting workflow](../../apps/web/src/workflows/model-usage.ts) and [writer route tests](../../apps/web/src/app/api/ai/document-writer/route.spec.ts).
