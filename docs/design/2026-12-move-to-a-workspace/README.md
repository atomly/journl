# Move to a workspace or folder

In December 2026 moving a page or folder became one step. Dragging can continue
into another workspace, and one "Move to…" panel replaced two dialogs. The
design was approved on December 24, 2026.

[ADR 0020](../../decisions/0020-personal-workspaces.md#moving) explains what a
move does. These captures show the app with example content. Match the theme and
the viewport when you compare them.

| Screen | Light | Dark |
| --- | --- | --- |
| Dragging into another workspace, 1440 × 900 | ![Dragging in light mode](screenshots/drag-light.png) | ![Dragging in dark mode](screenshots/drag-dark.png) |
| "Move to…" panel | ![The panel in light mode](screenshots/panel-light.png) | ![The panel in dark mode](screenshots/panel-dark.png) |
| "Move to…" on a phone, 390 × 844 | ![The panel on a phone in light mode](screenshots/phone-light.png) | ![The panel on a phone in dark mode](screenshots/phone-dark.png) |

## What to keep

Dragging:

- One thin line shows where the item lands. It is indented to the level it lands
  on. No row moves, grows or lights up.
- A place that would change nothing shows no line.
- A folder opens after a short hold and closes again after the drop.
- A ring fills around a workspace icon while something is held over it. Then the
  sidebar shows that workspace. The page on screen stays.
- A cancelled drag changes nothing, wherever it has been.

The panel:

- It opens beside the row. On a phone it is a sheet at the bottom, and the
  keyboard stays closed until someone taps the search.
- There is one list and one search. The current workspace is first and expanded.
  The others expand with their arrow.
- One press moves. There is no second step and no confirmation.
- "Here now" marks the current place. A journal entry sees only workspaces, and
  "Already has an entry" where that day is taken.
- Search results show the path of a folder under the name of its workspace.
- The message has Undo, and Open when the item went to another workspace.

A version with a row of workspace icons above the list was also designed. It
could return as a personal preference.
