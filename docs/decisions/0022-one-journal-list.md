# 0022 · Load the journal around a date and move between days in the browser

Accepted · 2026-12-24

## Context

The journal had two views with their own queries, and a separate route for one
date. Going to a date left the list, and coming back lost the place.
[#380](https://github.com/atomly/journl/issues/380) replaces them with one list
that a calendar can enter at any day. Someone opens November 3, reads into
December, picks another day and goes Back. They expect the line they left, not
the top of a page.

## Decision

`journal.getFeed` returns entries around a date and pages in both directions.
Days without an entry are left out, so a year of silence costs nothing to load.
[`journal-rows.ts`](../../apps/web/src/app/(app)/journal/_components/journal-rows.ts)
folds them into one line in the browser. The two old queries and their
preference are gone.

A date still has its own address. Within the journal, going to a day calls
`history.pushState` instead of asking the server for a page. The list and its
editors are already here. A navigation would throw them away to show the same
thing. Next.js follows `pushState` in its own router, so links and `usePathname`
keep working.

```mermaid
flowchart LR
    Address["/journal/2026-11-03"] --> Visit[Visit: day, place, picked or not]
    Pick[Calendar · Today · folded days] -->|pushState| Visit
    Back[Back · Forward · reload] -->|saved place| Visit
    Visit --> Feed[getFeed around the day] --> List[One list]
    List -->|day being read| Header[Header and calendar]
    List -->|after scrolling| Saved[(history entry)]
```

Each history entry stores the day being read and how far it was scrolled. A
scroll offset of the whole page would be wrong once other days load above it.

### Arriving at a day

Rows change height while editors open, and more rows load above. The list holds
the opened day in place until it has stayed there for half a second, or until
the reader scrolls, taps or types. A place inside a long entry can only be
reached once its text is there, so the list keeps correcting until then.

Days that pass by on the way are not saved as the place being read.

### Keeping the text in place

Someone scrolls up from an old entry. Ten newer entries load above it, and each
one grows when its editor opens. None of that may move the line they read.

Browsers can do this themselves. [Scroll anchoring](https://drafts.csswg.org/css-scroll-anchoring/)
picks something visible and adjusts the scroll position when the page changes
above it, also while a phone still glides. Chrome has it, and Safari from
[version 27](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes).
It only works for rows in the normal flow of the page.

The first version used Virtuoso, which places rows itself and turns anchoring
off. It corrected changes only while scrolling up, one frame too late. In our
measurements the text jumped by 175 to 438 px and back while entries loaded. So
[`anchored-list.tsx`](../../apps/web/src/app/(app)/journal/_components/anchored-list.tsx)
replaces it:

- Every loaded row stays on the page. Only rows near the visible part mount an
  editor. The others are an empty box with the height they had, or an estimate.
- For Safari before 27 we do the same by hand. Setting the scroll position there
  can stop a page that still glides, so the list shifts by a margin until the
  page has stopped.
- Browsers can't hold a place at the very top of the page. When newer days load
  there, the list holds the first day the way it holds an opened one.

The cost is one empty element for each loaded day. Days load ten at a time, so
that stays small.

### Which day is today

The server doesn’t know the reader’s time zone. It returns entries up to the
latest date that is today for anyone, and the browser leaves out the rest. At
midnight the new day joins the list, and the old one stays because someone may
be writing on it.

## Consequences

- An empty day gets a document to type in, but no entry until its first save.
  It leaves the list once the reader goes elsewhere.
- Several editors are open at once. On phones each one builds its toolbar only
  when someone starts writing on that day.
- A page test must name the day it means. The first editor on `/journal/<date>`
  can belong to a later day.
- Text that is only in the browser keeps its day in the list, also when the save
  fails. The save queue already protects the text itself.
