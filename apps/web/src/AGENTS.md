# Journl editor integration

Read the [BetterEditor skill](../../../packages/better-editor/skills/better-editor/SKILL.md)
or run `mise exec -- pnpm --workspace-root exec intent load @acme/better-editor#better-editor`.

- Compose the document with the contract package. Keep URL resolution, navigation, permissions, persistence, menus and styling in the app.
- Keep unsaved edits in the live document when a view closes. Preserve history, selection, accessibility, read-only behavior and gesture cancellation.
- Resolve delayed actions against the current selection or stable target. Check that a copy cannot receive a pending update intended for the original.
