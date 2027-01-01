# 0002 · Components made by hand although shadcn had them

Date: 2026-12-31 · Status: Open

## Summary

We decided in November to take our UI from shadcn. Agents kept building their own parts
anyway, and reviews let them through. The maintainer had to point it out on December 30 and again
on December 31. Our rule said where shared parts live. It didn't say that nobody may build
their own, and nothing checked it. A clear rule is in place now, and the lint checks for it
are being prepared.

## Impact

- **Code that we had to maintain.** The sidebar had 1,256 lines, and shadcn's has 730. Swiping a
  page to delete it had 448, and about 175 are enough. Form helpers and an overlay with 220 lines
  weren't used at all.
- **Faults that shadcn doesn't have.** Moving the focus to the sidebar's edge pushed its content up
  by 6 pixels. The drawer for a block's actions showed a gap below it on an iPhone.
- **Trust.** The maintainer asked for an audit, and one day later the next part made by hand was up for
  review.

## Timeline

| When (UTC) | What happened |
| --- | --- |
| November 4 | `AGENTS.md` says: keep reusable UI primitives in `@acme/ui` |
| December 24 | An issue lists parts of the app that don't use the shared components (#734). Six days later, what is left of it moves to #843 |
| December 30, 19:42 | #839 adds a drawer of our own for a block's actions. The review accepts that shadcn has no counterpart. Nobody looked at the registry, and it had one |
| December 30 | The maintainer asks for an audit. It looks for bare controls, and finds the drawer and older parts (#843) |
| December 31, 09:04 | #886 repairs a fault in "Move to…" and replaces shadcn's list with one made by hand. The review sends it back, but keeps it as a fallback |
| About 09:20 | The maintainer: this has to stop. The fallback goes, and `AGENTS.md` gets a clear rule (#887) |
| 11:41 | #886 merges with shadcn's list. The repair is smaller than the one made by hand |
| About 12:10 | A comparison with all 65 components of the registry. Our UI package is fine: 43 of its 45 components are shadcn's. The parts made by hand are in the app and the editor |

## Root causes

### 1. The rule said where, and not "never"

"Keep reusable UI primitives in `@acme/ui`" can be read as a rule about folders. A list for one
screen doesn't look reusable, so it seemed allowed.

**Missing:** a rule that forbids it, with the signs to look for and a point where to stop and ask.

### 2. The code around it was the example

Agents copy what is there. The sidebar, the "@" menu and the toolbar were made by hand, so the next
part was too. Nothing marked them as leftovers.

**Missing:** a list of what is ours on purpose. Everything else is a leftover.

### 3. A fault in a shared part looked like a reason to replace it

In #886, both the app and the list decided which row was marked. Two owners of one fact were the
fault. Taking out the library removed one of them, and so did the smaller repair: let the library
decide alone.

**Missing:** the question "what blocks the shared part?" before writing another one.

### 4. Good results counted as permission

The list made by hand passed its tests in both browsers, and its pictures were the same pixel for
pixel. That showed that it works, not that we should own it.

**Missing:** a limit in reviews that no result can outweigh.

### 5. Claims about shadcn weren't checked

"There is no counterpart" was accepted twice, once in #839 and once for parts in #843. The registry
changes: its drawer was new. Looking takes a minute.

**Missing:** the look into the registry as a fixed step, for the author and for the reviewer.

### 6. The shadcn skill was there, and our agents couldn't find it

shadcn's own skill is in the repository since November 4. It says to search the registry before writing a
part. Our skills are in `.agents/skills`, and Claude Code looks in `.claude/skills`, which we don't have. All
our agents are Claude, so none of them was ever offered it.

**Missing:** skills in the place where each agent looks.

## How we noticed

The maintainer noticed it, both times. A lint rule for bare controls and direct imports would have found most
of the parts, and a comparison with the registry would have found the rest.

## How it was fixed

- `AGENTS.md` starts with the rule, the signs, and what to do when nothing fits.
- #886 uses shadcn's list, and the check for a resting mouse is in the shared component.
- The sidebar, swiping to delete and the small controls are being replaced. The editor's menus follow
  with its redesign.

## What went well, what went wrong, where we were lucky

- **Well:** the review of #886 took two minutes to find it. Comparing pictures pixel by pixel caught a
  missing line in the search (#907).
- **Wrong:** the first audit was too narrow. It searched for bare controls and called several large parts
  "not in shadcn" without a comparison.
- **Lucky:** the maintainer read #886 before it was merged.

## Actions

| Action | Prevents | Kind | Status |
| --- | --- | --- | --- |
| The rule in `AGENTS.md` (#887) | 1, 3, 4 | Guideline | Done, 2026-12-31 |
| Lint fails on bare controls, and on imports of `@base-ui/react`, `cmdk` and `@floating-ui/react` outside `packages/ui` | 1, 2 | Check | In progress (#843) |
| Replace the parts made by hand, so nobody can copy them | 2 | Remove | In progress (#843) |
| `packages/ui/README.md` lists what is ours on purpose, each with its reason | 2, 5 | Guideline | In progress |
| `.claude/skills` has the same skills as `.agents/skills`, so Claude finds them | 6 | Check | Done, 2027-01-01 (#939) |
| A page in the `contributing` skill: when to use a part of `@acme/ui`, when to install one from shadcn, and when to stop and ask for a new one | 1, 3, 5 | Guideline | Done, 2027-01-01 (#935) |
| The pull request template asks: is there a new control or popup, and what does the registry have? | 5 | Guideline | Done, 2027-01-01 |
| The rule in `AGENTS.md` without the number of an issue that will close | 1 | Guideline | Done, 2027-01-01 |

## Where the accounts differ

They don't differ on the causes. One worker found no parts made by hand in its own pull requests, and
adds that its search would miss a control made of plain `div` elements. The lint rules have the same gap:
no built-in rule catches `role="listbox"` on a `div`. The review has to look for that.

## Evidence

The accounts of the four workers and the coordinator, the pull requests named above, and the comparison
in [#843](https://github.com/atomly/journl/issues/843).
