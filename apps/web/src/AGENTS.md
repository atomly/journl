# Journl editor integration

Read the [BetterEditor skill](../../../packages/better-editor/skills/better-editor/SKILL.md)
or run `mise exec -- pnpm --workspace-root exec intent load @acme/better-editor#better-editor`.

- Compose the document with the contract package. Keep URL resolution, navigation, permissions, persistence, menus and styling in the app.
- Keep unsaved edits in the live document when a view closes. Preserve history, selection, accessibility, read-only behavior and gesture cancellation.
- Resolve delayed actions against the current selection or stable target. Check that a copy cannot receive a pending update intended for the original.

## Rules about records

The rules for workspaces, folders, pages, journal entries, documents and the
tree are in [`model/`](model), one file per kind of record. A tRPC procedure
checks its input and who is asking, opens the transaction, calls the model, and
starts background work after the commit. Before you write a query in a
procedure, look for the function in the model. See
[ADR 0023](../../../docs/decisions/0023-entity-model.md).
