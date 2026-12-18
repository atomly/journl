# 0004 · Derive backlinks and Explore from saved references

Accepted · 2026-10-09 · Retrospective

## Context

A link can appear several times in a note. Its target must survive a failed
preview lookup. Backlinks need to reflect a removal as soon as the edit commits,
while computing clusters can involve all of an owner’s notes.

## Decision

Save reference occurrences and normalized targets with the block changes. Treat
provider metadata as a transient preview. In the same transaction as a relevant
change, advance the owner’s source revision and record a refresh request.
Publish Explore results as versioned snapshots.

## Consequences

Backlinks can use committed rows without fetching external sites. Explore can
lag behind an edit. Publication must account for newer writes and changes to the
clustering algorithm. Writers and snapshot publication coordinate through the
same owner lock.

## Evidence

- [#303](https://github.com/atomly/journl/pull/303) introduced durable reference identities.
- [#314](https://github.com/atomly/journl/pull/314) versioned Explore snapshots.
- [#316](https://github.com/atomly/journl/pull/316) added background refresh.
- [#322](https://github.com/atomly/journl/pull/322) made reference updates part of block saves.
- [#400](https://github.com/atomly/journl/pull/400) separated preview providers.
- See the [block transaction](../../apps/web/src/trpc/shared/block-transaction.ts), [refresh logic](../../apps/web/src/explore/refresh.ts) and [concurrency tests](../../apps/web/src/explore/snapshots.concurrency.integration.spec.ts).
