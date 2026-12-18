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

## What must survive a request

The February change moved orchestration into the app. The December move to
frequent [document commits](0014-document-sessions.md) added a different
requirement. A pause in typing should trigger work on the latest document,
even when the process that accepted the edit has already exited.

```mermaid
sequenceDiagram
    participant App as Document writer
    participant DB as PostgreSQL
    participant Job as Embedding workflow
    participant AI as Embedding provider
    App->>DB: Commit blocks and pending work together
    DB-->>App: Saved revision
    App->>Job: Dispatch after commit
    Job->>DB: Wait for quiet and report progress
    Job->>AI: Embed saved content
    AI-->>Job: Vectors and usage
    Job->>DB: Check the document version again
    alt Still current
        Job->>DB: Replace vectors and clear request
    else Edited during generation
        Job->>DB: Keep request pending
    end
```

The outbox holds a request to refresh one document. A burst of edits can share
one run. A claim records that dispatch is in progress. A failed start releases
the claim, and scheduled recovery can find a run that stopped reporting.

### Where the pattern stops

Model usage accumulates separate costs. Stripe processing starts a workflow
for each event. Combining either stream into “latest value per user” the way
embeddings combine edits would lose information. Each entry point validates
its own input and decides which failures should retry.

## Consequences

A save can finish before the search vectors reflect it. Recording work before
dispatch closes the gap where the app could exit after saving but before
starting a job. The outbox adds recovery work and applies specifically to jobs
that implement it. Local Workflow state must survive deletion of generated build
output.

Starting work only after the response, with no durable request, would leave a
saved note permanently unindexed if dispatch failed. Calling the provider
inside the transaction would hold locks during network I/O. The chosen split
keeps the provider outside the lock and introduces a period of stale results.

Check both sides of the boundary. Roll back the save and confirm there is no
new request. Then let the save commit, interrupt dispatch and verify recovery.
Also edit while a provider response is pending. An old response must never
clear the newer request.

## Evidence

- [Embedding workflow](../../apps/web/src/workflows/document-embedding.ts) checks for intervening edits.
- [Stripe processing](../../apps/web/src/workflows/stripe-events.ts) illustrates a different unit of work.
- [#169](https://github.com/atomly/journl/pull/169) moved model usage to Workflow.
- [#171](https://github.com/atomly/journl/pull/171) moved tRPC into the app and replaced the webhook paths.
- [#235](https://github.com/atomly/journl/pull/235) added a workflow per Stripe event.
- [#534](https://github.com/atomly/journl/pull/534) added durable embedding requests.
- See the [workflows](../../apps/web/src/workflows) and [embedding dispatch and recovery](../../apps/web/src/workflows/document-embedding-outbox.ts).
