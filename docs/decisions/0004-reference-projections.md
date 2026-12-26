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

## Follow a link through an edit

Imagine two blocks linking to the same page. Removing one mention should
remove that occurrence while preserving the other. The reference rows identify
where each mention occurs and which target it resolves to. A fetched title or
thumbnail can expire without changing either identity.

```mermaid
flowchart TD
    Edit[Block edit] --> Save[One PostgreSQL transaction]
    Save --> Rows[Blocks and reference occurrences]
    Rows --> Back[Backlinks]
    Save --> Request[Owner revision and refresh request]
    Request --> Snapshot[Read snapshot inputs]
    Snapshot --> Compute[Compute clusters and match identities]
    Compute --> Valid{Still current?}
    Valid -->|Yes| Publish[Publish snapshot and consume matching request]
    Valid -->|No| Skip[Discard stale result]
    Rows --> UI[Reference display]
    Preview[Optional provider metadata] -.-> UI
```

### Why the worker checks twice

A worker claims a time-limited lease for one owner. It reads a consistent
set of inputs, then computes clusters outside the publication transaction.
When it returns it locks the owner’s Explore state and checks both the lease
token and source revision.

- If a second worker took over after expiry, the first token no longer grants
  permission to publish, even if the notes stayed the same.
- If the owner edited a note while the worker computed clusters, the old
  revision cannot satisfy the newer request. The pending work must survive.
- If inputs are current, publication can switch the active snapshot and clear
  the matching request together. A changed algorithm version can also require
  a refresh even when the user made no new edit.

### Names come with the note

Someone opens a page that mentions "Small balcony garden". When each chip asked
for its own preview, every chip first said "Referenced note", then grew or
shrank, and the lines around it wrapped again.

The saved reference rows already say which notes a note refers to. So a query
that returns a note also returns what those notes are called.
[`readKnownReferences`](../../apps/web/src/references/known-references.ts) reads
the names for a page, a set of journal days or an embedded note in one query.

| Case | What shows |
| --- | --- |
| A saved reference | Its name, icon and kind, from the first frame. No request. |
| The excerpt | It loads when a card shows or a chip is opened. A card keeps room for two lines. |
| A title that changes later | The open notes that show it ask for the new name, see below |
| A note that the reader cannot open | The query does not read its name. The chip says "Referenced note". |
| A link that was just pasted, or a website | The name is not known yet. The chip keeps one width before and after it arrives. |

The browser keeps names in the same cache as previews. A cached name can be newer
than the note around it, for example after going back. The one whose title
changed last wins.

A rename signals every note that shows the name, in one statement in its own
transaction. Each stream then says which notes an open note mentions and when
each changed last, without their titles. The browser asks for a name again only
if its copy is older, through the query that checks access. That is one request,
however many chips and cards show the name. A new stream starts with the same
event, so a tab that was offline or hidden catches up. See
[`mentions.ts`](../../apps/web/src/documents/mentions.ts).

A note that is shown inside another one is not followed by the stream. The names
in it are up to date when it loads, and change later only when it loads again.

We considered saving the title inside the reference. It would need no query, but
every rename would then have to rewrite the notes that mention the page.

## Consequences

Backlinks can use committed rows without fetching external sites. Explore can
lag behind an edit. Publication must account for newer writes and changes to the
clustering algorithm. Writers and snapshot publication coordinate through the
same owner lock.

Rebuilding the graph during every keystroke would put work across an entire
notebook on the save path. Deferring all reference updates would instead make
a deleted link linger in backlinks. Splitting these reads gives them different
freshness guarantees. When investigating stale results, first identify which
one the user saw.

A preview failure is a third case. A provider timeout should leave the stored
target navigable, without scheduling a rewrite of the author’s note.

## Evidence

- [Snapshot publication](../../apps/web/src/explore/snapshots.ts) contains the lease and revision checks.
- [Reference providers](../../packages/references/README.md) explains preview isolation.
- [#303](https://github.com/atomly/journl/pull/303) introduced durable reference identities.
- [#314](https://github.com/atomly/journl/pull/314) versioned Explore snapshots.
- [#316](https://github.com/atomly/journl/pull/316) added background refresh.
- [#322](https://github.com/atomly/journl/pull/322) made reference updates part of block saves.
- [#400](https://github.com/atomly/journl/pull/400) separated preview providers.
- See the [block transaction](../../apps/web/src/trpc/shared/block-transaction.ts), [refresh logic](../../apps/web/src/explore/refresh.ts) and [concurrency tests](../../apps/web/src/explore/snapshots.concurrency.integration.spec.ts).
