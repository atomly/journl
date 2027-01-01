# Journl web app

## The editor in the app

Read the [BetterEditor skill](../../../packages/better-editor/skills/better-editor/SKILL.md) first.

- Keep URL resolution, navigation, permissions, persistence, menus and styling in the app.
- Keep unsaved edits in the live document when a view closes. Keep undo, the selection, accessibility and read-only behavior working.
- An action that comes late acts on the current selection or on a block that it knows by its ID. An edit for the original must never reach a copy.

## Rules about records

The rules for workspaces, folders, pages, journal entries, documents and the
tree are in [`model/`](model), one file per kind of record. A tRPC procedure
checks its input and who is asking, opens the transaction, calls the model, and
starts background work after the commit. Before you write a query in a
procedure, look for the function in the model. See
[ADR 0023](../../../docs/decisions/0023-entity-model.md).
