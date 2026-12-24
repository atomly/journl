# 0016 · Keep navigation and Ask Journl independent of the open note

Accepted · 2026-12-01 · Retrospective

## Context

Consider someone writing a journal entry, looking up a page and asking the
assistant about it. On a laptop they can keep navigation and the conversation
beside the page. On a phone each panel may occupy most of the screen. If the
layout treats opening a panel as leaving the page, the writer risks losing
their place in the note or what they were about to ask.

Journl already had parallel routes for the header, navigation and assistant.
In the [earlier layout](https://github.com/atomly/journl/blob/ae1a75b9fac5a6f1fa93d88786bb3d652ca851e1/apps/web/src/app/%28app%29/layout.tsx)
the chat provider wrapped navigation and content, the launcher was fixed to
the viewport and subscriptions could open in an intercepted modal. The
redesign had to change how these parts shared space while preserving working
editor commands, tree actions, authentication and payment flows.

The design review also had a coordination problem. A screenshot of a populated
Library cannot describe an empty folder, a failed rename, a keyboard move or
the same menu on a phone. [PR #449](https://github.com/atomly/journl/pull/449)
paired the approved artwork with state mappings, interaction notes and a record
of what reviewers could actually exercise. The full archive stayed outside Git
because of its size and the historical captures it contained.

## Decision

Use a common signed-in layout with a route-specific header, a scrollable work
area and independently controlled navigation and assistant panels. Give
Library a browsable index alongside the tree. Keep account and billing in
that layout. Sign-in and invitations have standalone routes.

The [Base UI migration](0007-shared-ui.md) preceded this decision. It gave the
redesign shared controls with consistent interaction semantics. The redesign
added the visual system and decided how those controls work together across
routes. The October migration and November design approval had different
scopes and separate reviews.

## How the workspace fits together

```mermaid
flowchart TB
    Entry[Public site] --> Auth[Sign-in or invitation page]
    Auth --> Shell[Authenticated workspace]
    Shell --> Nav[Navigation and Library tree]
    Shell --> Header[Header for the active route]
    Shell --> Stage[Content and assistant]
    Stage --> Route[Scrollable route content]
    Stage --> Chat[Assistant panel or phone drawer]
    Route --> Notes[Journal, pages and Library]
    Route --> Explore[Explore]
    Route --> Account[Account and subscription]
```

The diagram shows layout ownership after sign-in. Opening the assistant changes the space
available to content. It does not select another route. The header remains
outside the scrolling content and the launcher is positioned inside the
content stage. This makes the last line of a note and the controls below it
part of the same layout problem as the floating launcher.

| Constraint | Design response | What can go wrong |
| --- | --- | --- |
| Two side panels compete with the note | Bound panel widths, allow a compact navigation rail and switch to overlays or sheets as space shrinks | A restored desktop width can crowd out the editor on a smaller screen |
| A touch keyboard reduces usable height | Size the phone assistant against the visual viewport and respect safe areas | The composer or last action can sit behind the keyboard |
| Library and the sidebar act on the same pages | Use the authenticated tree data, show folder membership and refresh affected views after a change | A move can leave an outdated breadcrumb or an action attached to a row that disappeared |
| Translucent panels meet text and focus rings | Use shared theme tokens and paper, solid or glass surfaces with opaque and forced-color fallbacks | A legible design on one background can lose contrast on another |

### A page move across two views

A writer filters All pages, opens a page’s [Move to folder action](../../apps/web/src/app/(app)/pages/_components/pages-view-row.tsx)
and chooses another folder. Changing the filter while the move is pending
can remove the source row. The action needs to retain the
target and report a failure even after that row unmounts. After the request finishes, the tree and the
Library should agree on membership. Reopening the page should show the
new parent in the route header. Comparing the two menus visually would miss
all of these checks.

## What changed between approval and release

- [#470](https://github.com/atomly/journl/pull/470) implemented independent
  panels. [#489](https://github.com/atomly/journl/pull/489) adjusted route
  widths and reserved room for editor handles. The editor still owns document
  selection and history through [ADR 0008](0008-editor-composition.md).
- [#473](https://github.com/atomly/journl/pull/473) made the Library a route
  with filtering, pagination and actions. [#491](https://github.com/atomly/journl/pull/491)
  separated it in navigation and gave headers route-specific actions.
- The approved scenes included intercepted dialogs. [#482](https://github.com/atomly/journl/pull/482)
  put account and billing inside the workspace and removed the subscription
  modal. [#490](https://github.com/atomly/journl/pull/490) removed intercepted
  auth routes. Direct links and browser Back now need testing as page navigation.
- The release extended beyond the shell. It included marketing previews,
  interactive ink and public policy pages. [#497](https://github.com/atomly/journl/pull/497)
  kept text matches available when semantic search was unavailable or over
  quota. [#527](https://github.com/atomly/journl/pull/527) later carried the
  approved Gather mark into browser, install and social icons.

## Consequences

Building separate desktop and phone screens would let each use its preferred
layout. It would also give each screen a separate place to manage drafts,
panel preferences and focus restoration. A shared shell concentrates those
responsibilities. When resizing leaves too little space for writing, a panel
can overlay the content. Canceling the resize should restore the previous
widths. Closing a phone sheet should restore focus to its launcher.

A sizing or focus change can affect every signed-in surface. Start on a wide
screen with both panels open. Narrow the viewport, change routes, then return
to the original note. Check keyboard
focus, the last editable line, assistant draft and reading position. A
component story can isolate a control. Only a running app exercises the
interaction between routes, preferences and document sessions.

[Workspaces](0020-personal-workspaces.md) later renamed the Library to Pages and
changed the sidebar and header.

Keep the [workspace design reference](../design/2026-12-notebook-with-independent-panels/README.md) for
visual comparisons. It records approved states, including proposals and gaps.
It cannot establish which features shipped. When a later choice changes
behavior, record the difference without rewriting the archived evidence. For
example, [shared saves](0014-document-sessions.md) changed title handling
after this release.

## Evidence

- [Release #499](https://github.com/atomly/journl/pull/499) combined the redesign on main.
- Compare the [signed-in layout](../../apps/web/src/app/(app)/layout.tsx) with the [surface rules](../../packages/ui/src/materials.css) to see which layer owns each constraint.
- [Workspace journeys](../../apps/web/src/app/(app)/_components/workspace-navigation-and-panels.browser.spec.ts) and [Library journeys](../../apps/web/src/app/(app)/pages/pages.browser.spec.ts) exercise route and panel behavior. [#485](https://github.com/atomly/journl/pull/485) explains the move toward observable actions in those tests.
