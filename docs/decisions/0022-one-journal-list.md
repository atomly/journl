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

Holding the day is the job of the list, not of the journal around it. TanStack
Virtual, the library behind the list, keeps its own record of the scroll
position. The browser reports a scroll only in the next frame. When the journal
moved the page itself, the library went back to the old position in between,
and each day showed up to 54 px too high for one frame. So `long-list.tsx` sets
the position and reports it to the library in the same step.

### Keeping the text in place

Someone scrolls up from an old entry. Ten newer entries load above it, and each
one grows when its editor opens. None of that may move the line they read.

[TanStack Virtual](https://tanstack.com/virtual/latest) does this for us.
[`long-list.tsx`](../../apps/web/src/app/(app)/journal/_components/long-list.tsx)
is the only file that knows about it. Only the days near the visible part are on
the page. When a day above the reader loads or changes height, the library moves
the scroll position by the same amount in the same frame. While an iPhone
still glides, it shifts the days instead and corrects the scroll position
afterwards.

Two of its options need care:

- `anchorTo: "end"` holds the row being read when others are added above it. It
  is made for chats, so a list at its end also stays there while rows grow. A
  short journal always is at its end. `scrollEndThreshold: -1` turns that off.
- The height of the line above the first day is its `paddingStart`. The library
  holds the first day when that height changes. At the very top we show the line
  instead.

#### Flings on iPhones

Someone flicks hard towards newer days, and ten entries load while the page still
glides. From iOS 27, momentum keeps its own position and drops any position that
a script sets. The library knows this and waits for the fling to end. But it
takes 150 ms without a scroll event for the end, and the page can be too busy to
report one, often because the entries just loaded. The library then set the
position too early, iOS dropped it, and the text jumped by the height of
everything that had loaded. The maintainers
[list this as a known gap](https://github.com/TanStack/virtual/issues/1307), and
[virtua has it too](https://github.com/inokawa/virtua/issues/1067).

So `long-list.tsx` does three things:

- Days that load above wait until the page stops. The fling could not have
  reached them anyway.
- Until the page stops, `watch-fling.ts` tells the library every 50 ms that it
  still moves. The browser's `scrollend` event ends that, or a second without
  any movement.
- A day above that changes height again also counts while scrolling up. The
  library leaves that out by default.

If the library waits for `scrollend` itself one day, `watch-fling.ts` can go.

We tried three other ways:

| Option | What happened |
| --- | --- |
| Virtuoso | It corrected only while scrolling up, one frame too late. The text jumped by 175 to 438 px and back. |
| A plain list with the browser's own scroll anchoring | Nothing jumped, but Safari has it only [from version 27](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes). Older versions needed 75 lines of our own. |
| virtua | Nothing jumped, and it was as easy to use. It has one main maintainer and far fewer users. |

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
