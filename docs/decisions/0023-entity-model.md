# 0023 · Keep the rules for each kind of record in one model

**Status:** Accepted

**Adopted:** 2026-12-25

## Context

Creating a page takes five steps: lock the tree, add a document, add the page,
add its node, and connect it to the rows around it. Explore must also hear about
it. Journl did this in four places: the New page button, an older procedure,
Duplicate, and turning a journal entry into a page. Each had its own copy of the
steps, inside a tRPC procedure.

Copies drift. Someone who changes how pages join the tree has to find all of
them, and nothing says how many there are. Functions that were shared went to a
`tree-helpers.ts` file next to the procedures. That name says where the code is
used, not what it is about, so it kept growing.

## Decision

Rules about records live in `apps/web/src/model/`, one file per kind of record:

| File | What it knows |
| --- | --- |
| `workspace.ts` | Who may use a workspace, their order, which ones a search reads |
| `tree/` | The order of pages and folders, and moving them |
| `folder.ts`, `page.ts`, `journal-entry.ts` | Creating, changing, copying and deleting |
| `document.ts`, `blocks.ts` | The writing itself, and everything stored with it |

These are plain functions that take a transaction. There are no classes for the
records, no repositories and no events. Drizzle already gives typed rows, so a
second set of objects would only add a translation between them.

A tRPC procedure has four jobs: check the input, check who is asking, open the
transaction, and start background work after the commit. A read that serves one
screen and holds no rule may stay in its procedure.

## Design

Take turning a journal entry into a page. The procedure checks the date and the
title, opens a transaction and calls `convertEntryToPage`. That function checks
that the entry hasn't changed, then calls `createPage` with the entry's document.
`createPage` is the same function that the New page button uses, so the page
joins the tree in the same way. Once the transaction commits, the procedure asks
Explore to refresh. If any step fails, nothing is saved and nothing is refreshed.

**Transactions.** A function that writes to several tables takes a transaction,
not a connection. TypeScript then refuses a call that could save only half.

**Locks.** Take them in this order: the tree, Explore, documents. Functions take
the locks they need, and taking one twice is harmless. A move between workspaces
locks both, in the order of their IDs.

**Order of the tree.** Each row points to the one above and below. All changes go
the same way: read the rows of a folder in order, change that list, and save the
rows that differ. This also closes a gap left by a row that was deleted directly
in the database.

**Errors.** The model throws `TRPCError`. It names the few cases a caller cares
about, such as not found or conflict. Our own error class would need a
translation at every call and gain nothing while tRPC is the only way in.

## Consequences

A rule has one home, and tests can call it without a request. A new way to create
a page is one call.

The model depends on tRPC's error class. If something that isn't tRPC needs to
tell these errors apart, give the model its own.

Document sessions, references and Explore keep their own folders. They are larger
and already grouped by subject.

Nothing stops someone from writing a query in a procedure. Reviews have to catch
that. If they often don't, a lint rule on imports of the tables would.

## Evidence

- The [model](../../apps/web/src/model) and the
  [procedures](../../apps/web/src/trpc/procedures) that call it.
- [Tests of the tree](../../apps/web/src/model/tree/tree.integration.spec.ts)
  against PostgreSQL, including moves at the same time and a failure halfway.
- [Tests of workspaces](../../apps/web/src/workspaces/workspaces.integration.spec.ts),
  which follow a page, a folder and an entry between them.
