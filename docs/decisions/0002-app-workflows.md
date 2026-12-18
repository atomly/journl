# 0002 · Run background jobs from the web app

Accepted · 2026-02-20 · Retrospective

## Context

Usage accounting and document embeddings depended on Supabase webhooks and a
tunnel for local development. A separate API package split procedures from the
web routes that called them.

## Decision

Keep tRPC procedures and Workflow entry points in the web app. Start jobs from
application code. Each job defines its own steps, retry limits and handling for
invalid input.

For document embeddings, record pending work in an outbox table in the save
transaction. Start the workflow after the transaction. A scheduled recovery job
can pick up requests that never started or stopped reporting progress.

## Consequences

A save can finish before the search vectors reflect it. Recording work before
dispatch closes the gap where the app could exit after saving but before
starting a job. The outbox adds recovery work and applies specifically to jobs
that implement it. Local Workflow state must survive deletion of generated build
output.

## Evidence

- [#169](https://github.com/atomly/journl/pull/169) moved model usage to Workflow.
- [#171](https://github.com/atomly/journl/pull/171) moved tRPC into the app and replaced the webhook paths.
- [#235](https://github.com/atomly/journl/pull/235) added a workflow per Stripe event.
- [#534](https://github.com/atomly/journl/pull/534) added durable embedding requests.
- See the [workflows](../../apps/web/src/workflows) and [embedding dispatch and recovery](../../apps/web/src/workflows/document-embedding-outbox.ts).
