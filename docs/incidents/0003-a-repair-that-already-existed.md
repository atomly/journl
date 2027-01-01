# 0003 · We wrote a workaround for faults that ProseMirror had already repaired

Date: 2026-12-31 · Status: Open

## Summary

Between December 26 and 31, four pull requests worked around two faults of `prosemirror-view`, the
library that draws our notes. Repairs for both had been out for weeks: in 1.42.9 and in 1.43.0. We used
1.42.6. Nobody tried the newest version, and Renovate, which should have offered it, had not opened a
regular pull request since October. We are now upgrading and deleting most of the workaround. Two cases
that the newest version doesn't cover keep a small part of it. Renovate gets a whole day each week to do
its work, and "try the newest version" becomes the first step.

## Impact

- **Work that mostly wasn't needed.** #776, #854, #875 and #893 added 499 lines with their tests. Three of them
  were part of the repairs of our unsteady tests on December 30 and 31, when everything else waited.
- **Lost keys and clicks for longer than needed.** People could lose a click or type in the wrong place.
  The repair was available before we wrote ours.
- **Nearly a report of an old fault.** We had asked the maintainer to report it to ProseMirror from their
  account.
- **Other packages too.** 99 packages are behind, about 10 of them by a major version.

## Timeline

| When (UTC) | What happened |
| --- | --- |
| September 25 | `prosemirror-view` 1.42.6 is released |
| October 2 | Dependabot replaces Renovate |
| October 29 | Renovate comes back. It may open pull requests on Mondays from 09:00 to 09:59 in New York, all packages in one group |
| October 31 | 1.42.9 repairs the cursor that jumps back after the focus ([#1613](https://code.haverbeke.berlin/prosemirror/prosemirror/issues/1613)) |
| November 19 | 1.43.0 repairs the key that comes right after another one ([#1631](https://code.haverbeke.berlin/prosemirror/prosemirror/issues/1631)) |
| November 2 to December 28 | Nine Mondays pass without a regular pull request from Renovate. Its two security updates arrive, because they don't wait for the schedule |
| December 21 | #666 moves our version into the shared catalog, still as 1.42.6. The newest is 1.44.4 |
| December 26, 04:31 | Before #776, a worker asks `npm` for the newest version. The command fails and its error is hidden. The worker then finds the change list of 1.42.8 and takes that for the newest. It is 1.45.0 |
| December 26, 12:59 | #776 merges, with the first version of the workaround |
| December 30, 21:01 | Before #854, another worker asks `npm` in the same way, and gets the same empty answer |
| December 31, 03:32 to 11:48 | #854, #875 and #893 extend the workaround three times |
| December 31, about 23:00 | While preparing the report for ProseMirror, the coordinator finds both faults in its tracker, closed |
| January 1, 04:15 | The upgrade (#936) deletes the whole workaround. The merge queue stops it: on a phone, Enter splits a line at the wrong place |

## Root causes

### 1. Renovate knew, but was hardly ever allowed to say so

Its list of waiting updates in #80 names the new version. Its schedule was one hour a week. The hosted
Renovate visits an active repository about every four hours, so most weeks it never came in that hour.
[Its documentation](https://docs.renovatebot.com/configuration-options/#schedule) warns about this and
asks for at least three to four hours.

Nobody noticed, because a pull request that doesn't come looks the same as "nothing to update".

**Missing:** a window that is long enough.

### 2. One group for everything

Even with a visit at the right hour, the result would have been one pull request with 99 packages and 10
major versions. Nobody could have reviewed it, and one bad package would have held back the rest.

**Missing:** small groups that belong together, with major versions on their own.

### 3. The question was asked, and its error was thrown away

Two workers did ask for the newest version, three times in all. Our repository allows only `pnpm`, so
`npm view` stops with `EBADDEVENGINES`. Each time the command ended in `2>/dev/null`, so the answer was
empty. Nobody saw the difference between "no answer" and "nothing new". `pnpm view prosemirror-view version`
works.

**Missing:** the right command in our guidelines, and the habit not to hide the errors of a command whose
answer decides something.

### 4. A proof on our version felt complete

We had a small editor with nothing but ProseMirror that showed the first fault in 20 of 20 tries. That
proved "the library does this". It didn't prove "the library still does this". One more run with the
newest version would have ended the work.

The review had the same gap. It asked for the cause and the proof, and never for the version. When the
same file came back a second and a third time, that should have been a sign too.

**Missing:** a fixed step before a workaround, which the review can ask for.

### 5. A workaround doesn't say when it can go

`read-cursor.ts` explains what it does. It doesn't name an issue or the version it was needed for. An
upgrade would have left it in place, and nobody would have known to try without it.

**Missing:** one form of comment that a search finds.

## How we noticed

By chance, while preparing the report for ProseMirror. Its rules ask to look for existing issues first. A
Renovate pull request in November should have found it before we wrote anything.

## How it was fixed

- In a small editor with plain ProseMirror, the first fault appears in 20 of 20 tries on 1.42.6 and in 0 of
  20 on 1.46.0. The second appears in 3 of 30 and in 0 of 30.
- The upgrade to 1.46.0 (#936) first deleted all of `read-cursor.ts`. That was too much. ProseMirror reads
  the browser's cursor on every key now, but not for Enter on a phone, and not before someone else's words
  are added. In both cases, letters can land on the wrong line. So about 40 lines stay, marked with the
  version and the addresses. The rest goes.
- Our tests found three more differences. One undo took back only one letter, which is repaired. The other
  two are rare. A key within 200 ms of the click into a note can be undone, and the next letter then lands
  at the click. ProseMirror does that on purpose. And a drag that starts very fast selects text instead. The
  pull request names both, and we won't write workarounds for them.
- Renovate has new settings (#933). A trial run on a computer made one branch for each group.

## What went well, what went wrong, where we were lucky

- **Well:** security updates always came through. The proof with plain ProseMirror could be run again on
  the new version within minutes.
- **Well:** the merge queue caught the upgrade that deleted too much, before it reached main.
- **Wrong:** we read the installed copy of the library closely, three times, and never the newest one.
- **Wrong:** we tested "the new version is enough" only with the browser of a computer. A closed issue says
  that its author's case is repaired, not that all of ours are.
- **Wrong:** the longer we wait, the larger the step. The new version brings a small fault of its own, and we
  meet it together with three months of other changes.
- **Lucky:** the maintainer asked us to follow ProseMirror's rules. Without that, we would have reported it.

## Actions

| Action | Prevents | Kind | Status |
| --- | --- | --- | --- |
| Upgrade `prosemirror-view`, delete what it makes unnecessary, and mark what stays (#936) | 5 | Remove | Done, 2027-01-01 |
| Run the key tests where a phone can differ with an iPhone's and an Android's settings too (#936) | 4 | Check | Done, 2027-01-01 |
| Renovate works all Monday, in small groups. Major versions wait for a tick in #80 (#933) | 1, 2 | Check | Done, 2026-12-31 |
| Each Renovate pull request reminds the reviewer to search for `Workaround for` and delete what the new version makes unnecessary (#933) | 5 | Guideline | Done, 2026-12-31 |
| `AGENTS.md`: before a workaround for a library, run the failing test on its newest version (`pnpm view <package> version`), and search its tracker and change list | 3, 4 | Guideline | Done, 2027-01-01 |
| `AGENTS.md`: a workaround starts with `Workaround for <package> <version>: <address of the issue>` | 5 | Guideline | Done, 2027-01-01 |
| Install Tiptap's official skill, which covers collaboration too. ProseMirror and Yjs have no official one (checked January 1) | 4 | Guideline | Done, 2027-01-01 (#939) |
| Two pages in the `contributing` skill: what to check before a workaround for a library, and ProseMirror and Yjs in our editor, with links to their own guides, change lists and trackers | 3, 4, 5 | Guideline | Done, 2027-01-01 (#935) |
| The pull request template asks: does this work around a library? Name our version, the newest version, and the issue | 4 | Guideline | Done, 2027-01-01 |
| Go through the workarounds that we already have (below), and delete or mark each one (#947) | 5 | Remove | Done, 2027-01-01 |

No check can recognize a workaround, so three of these are guidelines. The first line of defense is
Renovate: if we stay close to the newest versions, most of these faults never reach us.

### Workarounds to look at

We checked each one on 2027-01-01, and searched the code for others.

| Where | For | What we found | Result |
| --- | --- | --- | --- |
| `apps/web/src/ai/server/chat.ts`, `store: false` | [vercel/ai#7099](https://github.com/vercel/ai/issues/7099), closed in August 2025 | Not only a workaround: writing, checking and research set it too, so OpenAI keeps no copy. Not tried with a real model | Stays, with its reason |
| `packages/db/src/core/block-node.schema.ts` and `tree-edge.schema.ts` | [drizzle-orm#4308](https://github.com/drizzle-team/drizzle-orm/issues/4308), closed in March 2025 | A limit of TypeScript. Our code is one of the two ways in Drizzle's guide | Stays, not a workaround |
| `apps/web/src/trpc/react.tsx` and `apps/web/src/ai/client/document-edit-session.ts` | [WebKit 326046](https://bugs.webkit.org/show_bug.cgi?id=326046), open | WebKit's test page stops in two older Playwright versions, and not in the newest. Safari 26.6 and 27 have the fault | Stays, marked |
| `packages/better-editor/src/engine/commands.ts`, `handleClick` | A click beside ProseMirror's gap cursor | We can't make it happen, not even on 1.42.6 | Goes with the redesign |
| `chat-drawer-frame.tsx` | The keyboard of a phone | Base UI has a part for this. It needs a check on a real iPhone (#843) | Stays until then |
| `packages/auth/src/index.ts`, `currentURL` | [better-auth#2891](https://github.com/better-auth/better-auth/pull/2891), merged in June 2025 | Repaired before we copied the line. It sent people to another address of a preview after they signed in | Deleted |
| Both `.storybook/main.ts`, a second TypeScript | TypeScript 7.0 has no API for Storybook | TypeScript 7.1 has one | Deleted |
| `pnpm-workspace.yaml`, `packageExtensions` and `peerDependencyRules` | Packages that don't declare what they use | 6 of 25 entries named versions that we don't install, and the rules changed nothing | Deleted, `ngraph.leiden` marked |
| Four stories that skip Base UI's focus guards | [base-ui#6340](https://github.com/mui/base-ui/issues/6340), closed | Base UI's authors advise it, but only one of the four needs it | Deleted in three |

## Where the accounts differ

They don't differ on the facts. One worker wrote in a review note that "the cause was in the app" while
describing what the library did. We decided that the words matter: "the cause is in a library" is the
moment when the new first step starts.

[Review 0001](0001-tests-and-ci.md) counts #854, #875 and #893 as faults of the app. For the people who use
it, they were. Their cause was an old version of a library.

## Evidence

The accounts of three workers and the coordinator, the release dates in the npm registry, the pull requests
named above, and [Renovate's list](https://github.com/atomly/journl/issues/80).
