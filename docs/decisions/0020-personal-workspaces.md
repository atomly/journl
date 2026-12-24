# 0020 · Give each document one home workspace and each workspace one ordered page tree

Accepted · 2026-12-24

## Context

Sam keeps a reading diary and also takes notes at work. In one shared
notebook, a search for "launch" returns both. Today's journal entry mixes a
meeting with a dream. Sam wants to keep the two apart and still ask one
question across both.

Before this change the account identified everything: the page tree, the
journal day and the editor's open documents. A selector on top of that would
only filter the screen. It could still save a pending Personal edit in Work,
show the wrong day's entry from a cache, or join two root lists.

The design must also keep existing links, history and unsaved edits intact.
It must leave room for [shared pages](https://github.com/atomly/journl/issues/574),
[shared workspaces](https://github.com/atomly/journl/issues/660) and
[connections for other agents](https://github.com/atomly/journl/issues/571).

## Decision

A workspace is the home of writing. Each workspace has its own journal, pages,
folders and Explore. The account keeps its settings, subscription, usage and
Ask Journl conversations.

![The sidebar with Personal open, its own Journal, Explore and Pages, and a row of workspace icons at the bottom](../design/2026-12-workspaces/screenshots/desktop-light.png)

The [design reference](../design/2026-12-workspaces/README.md) shows the other
screens in light and dark.

| Question | Choice | Alternative and its cost |
| --- | --- | --- |
| Is there one journal, or one per workspace? | One per workspace | One journal for the whole account would mix work and personal days. An agent with access to Work would also need a rule for which parts of each day it may read. |
| Is a workspace a team? | No. A workspace has members, and at launch exactly one owner | A Better Auth organization is active for a session. Two tabs can show two workspaces, so a session cannot say where a request belongs. |
| What selects the workspace? | The URL, `/w/[workspaceId]/…` | A saved preference would change under a second tab. |
| Can search and chat cross workspaces? | Yes, when the person asks for it | Strict isolation would stop Sam from connecting their own notes. |

## Ownership

```mermaid
flowchart LR
  A["Account"] -->|orders| W1["Personal"]
  A -->|orders| W2["Work"]
  A --> C["Ask Journl conversations"]
  W1 --> J1["Journal"] --> D1["Document"]
  W1 --> T1["Page tree"] --> D2["Document"]
  W1 --> E1["Explore"]
  W2 --> J2["Journal"]
  W2 --> T2["Page tree"]
  W2 --> E2["Explore"]
```

- **A document has one `workspace_id`.** Its page or journal entry, and its
  place in the tree, must name the same workspace. The document ID does not
  change when it moves, so blocks, history and links stay with it.
- **A day is unique in one workspace.** December 19 can exist in Personal and
  in Work. Two tabs that open the same empty day in one workspace reserve the
  same document.
- **A page tree has one order per workspace.** Pages and folders share it.
  Changes to one tree run one at a time. A parent and its siblings must be in
  the same workspace.
- **Names and order identify nothing.** Two workspaces can have the same name.

An ID in a URL or a request grants no access. Each operation finds the
signed-in person, checks membership and checks that the target belongs to a
permitted workspace. This includes searches, live updates, background jobs and
assistant tools. A failed lookup does not reveal that something exists.
[Database access](0012-database-access.md) explains the layers.

The original Personal workspace reuses the account's ID. Old dated links and
saved Explore maps keep working without a lookup table. If someone deletes that
workspace, an old dated link fails. It never opens a different entry from the
same day.

## Moving

Pages, folders and journal entries can move to another workspace. The move is
one transaction. It locks both workspaces in a fixed order, checks both, and
changes every affected record. A failure leaves both as they were.

- A **page or folder** goes to the top of the chosen workspace or folder, or to
  the exact place where it was dropped. A folder takes everything in it along,
  in the same order.
- A **journal entry** goes to the same date, and only if that day is empty
  there. Journl never merges two entries or replaces one. The panel shows which
  workspaces already have an entry.

Suppose that Sam moves a page while a second tab still has an unsaved edit to
it. The edit belongs to the document, so it is saved in the document's new
home. Document saves and [live updates](0010-document-events.md) therefore
check access to the document instead of the workspace in the tab's URL. If the
move happens during the save, the tab retries.

There are two ways to move something:

| | "Move to…" | Dragging |
| --- | --- | --- |
| How | One panel lists every workspace with its folders. A search looks through all of them. One press moves. | Hold a page over a workspace icon. The sidebar shows that workspace, and Sam carries on to a place in its tree. Letting go on an icon means the top. |
| Where Sam is after it | In the same place. The message offers to open the other workspace. | In the other workspace, because that is the tree they were just working in. |

![A page is dragged from Reading to a place between two folders in Work](../design/2026-12-move-to-a-workspace/screenshots/drag-light.png)

If the page on screen is the thing that moved, Journl follows it either way.
Links to a page or folder from before the move open its new home. The message
"Moved to Work" always has an Undo. The server returns the place an item had
before the move, so Undo is exact even when that folder isn't loaded.

Only the sidebar shows the other workspace during a drag. The address and the
page on screen don't change until the move is saved. Escape, or letting go
anywhere else, therefore has nothing to undo. A failed move ends the same way,
with a message.

## Switching

The bottom of the sidebar holds up to four workspace icons. A fifth adds page
dots. Four icons fit the narrowest sidebar with touch targets of a usable size,
and the row stays quiet for most people. Someone can swipe, scroll, press a dot
or slide along the dots to look around. Only a press on an icon switches.

| Need | How it works |
| --- | --- |
| Switch while the sidebar is closed | The workspace name in the header becomes a menu. |
| Switch from the keyboard | `Ctrl+1` to `Ctrl+9` on a Mac, `Alt+1` to `Alt+9` elsewhere. Browsers reserve `⌘` and `Ctrl` with a number for their own tabs. |
| Reorder | Drag an icon, or press `Alt` with an arrow key on it. Hold it at an edge to reach the next group. |
| Rename, create or delete | Open the menu on the workspace's name. It also switches by name, for people who don't recognize an icon. No separate management screen. |

A switch keeps the kind of screen. December 19 opens December 19, and Pages
opens Pages. An open page has no equivalent, so Journl opens the Pages screen.
Back returns to the page. On a phone the sidebar stays open after a switch,
because people often want to look at the new tree next.

Deletion is permanent. The dialog counts the pages, folders and entries, and
asks for the workspace's name. The last workspace cannot be deleted. The server
checks both rules again under a lock, so two requests at the same time cannot
remove the last two.

## Reading across workspaces

| Feature | Reads | Writes |
| --- | --- | --- |
| Explore, backlinks and page lists | The open workspace. A link can lead to another one. | — |
| Search | The open workspace. **All workspaces** is a choice in the dialog and resets when it closes. | — |
| Linking to a note with `@` | The open workspace. **Search all workspaces** is the last row of the list and resets when it closes. A link to another workspace names it in its preview. | — |
| Ask Journl | Every workspace by default. The composer shows the selection and can narrow it. | Only the open workspace, and only while it is selected |

![Ask Journl with a menu that selects the workspaces it reads](../design/2026-12-workspaces/screenshots/assistant-light.png)

Sam can ask for a summary of a Personal note while in Work, and Journl can save
the result in Work. The wide default helps people connect their notes. It can
also bring something personal into a conversation about work, so the selection
is always visible. A narrower selection also limits what the assistant recalls
from earlier conversations. Text that someone already quoted in a chat stays
there.

An edit is tied to the workspace and document where it started. A switch while
Journl writes cannot send the edit somewhere else.

Other agents will not get the wide default. A future MCP connection can be
limited to one workspace. That limit covers whole days and pages because each
workspace has its own journal.

## Two tabs and late answers

Each cached answer in the browser is stored under its workspace. A slow search
from Personal cannot fill a list in Work. Account data, such as the list of
workspaces, is stored once. A move changes two workspaces, so it marks all
cached answers as old. Other tabs get a signal without any content in it. Each
tab then checks its own access and loads its own data.

[Document sessions](0014-document-sessions.md) do not depend on the open
workspace. A pending save continues after a switch.

## Consequences

- Every new feature that stores or finds writing must say which workspace it
  uses. A query without one is a bug, even if it checks the account.
- A person with one workspace sees few new controls. Journl hides the move
  actions and the assistant's source selection until there is a second one.
- Explore keeps a column named `user_id` that now holds a workspace ID. A
  rename needs the [migration process](https://github.com/atomly/journl/issues/636).

To test a change here, use two accounts, two workspaces and two tabs. Try an ID
from another account, a move during a save, the same day in both workspaces,
and an answer that arrives after a switch.

Revisit this decision when workspaces have more than one member. Reading every
workspace by default is reasonable for one owner. It needs a new decision when
someone else's writing is included. A page shared by itself also needs a
shortcut in the recipient's tree. The shortcut must not move or delete the
original.

## Evidence

- [Workspaces](https://github.com/atomly/journl/issues/567), with the work on
  [data](https://github.com/atomly/journl/issues/568),
  [switching](https://github.com/atomly/journl/issues/569) and
  [search and AI](https://github.com/atomly/journl/issues/570).
- [Workspace and membership](../../packages/db/src/core/workspace.schema.ts)
  and [moves](../../apps/web/src/workspaces/move.ts).
- [Workspace from the URL](../../apps/web/src/workspaces/paths.ts),
  [document access](../../apps/web/src/documents/access.ts) and
  [assistant scope](../../apps/web/src/ai/workspace-scope.ts).
- [Database tests](../../apps/web/src/workspaces/workspaces.integration.spec.ts)
  and [browser tests](../../apps/web/src/workspaces/workspaces.browser.spec.ts).
