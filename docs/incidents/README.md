# Post Incident Reviews

A Post Incident Review (PIR) says what went wrong, why it could happen, and what
prevents it now. It has no blame. It names roles and changes, not people.

Write one when:

- main was red
- the same kind of problem comes back
- someone lost text or data
- the maintainer has to point out something that a check or a review should have
  found

| Review | Date | Status |
| --- | --- | --- |
| [0001 · Tests and CI got slow, unsteady and hard to read](0001-tests-and-ci.md) | 2026-12-31 | Open |
| [0002 · Components made by hand although shadcn had them](0002-components-made-by-hand.md) | 2026-12-31 | Open |
| [0003 · We wrote a workaround for faults that ProseMirror had already repaired](0003-a-repair-that-already-existed.md) | 2026-12-31 | Open |

## How to write one

1. Everybody who took part writes their own account first, without reading the
   others: what they did, what they knew and assumed then, and what would have
   stopped them.
2. Copy the [template](template.md). Use the next number and a short kebab-case
   name, and add a row to the table above.
3. For each cause, ask why until you reach a check, a rule or a habit that was
   missing. Stop there. "Somebody made a mistake" is never the end.
4. Look up each number and time. Don't write them from memory.
5. Give each action one of the kinds below, and open one pull request for each
   review. The discussion there decides which actions we take.
6. Put new guidelines into `AGENTS.md` or `CONTRIBUTING.md` after the review is
   merged, in as few words as possible.

A review is `Open` until each action is done or dropped, and `Closed` after that.

## Kinds of actions

| Kind | Means | Use it |
| --- | --- | --- |
| **Remove** | We no longer maintain the part that caused it | First, if we can |
| **Check** | It fails by itself, such as a lint rule or a job in CI | Next |
| **Guideline** | Somebody has to read it and remember it | Only if a check can't find it |
