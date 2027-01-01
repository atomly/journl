# BetterEditor

Read the [integration skill](skills/better-editor/SKILL.md) for the public API,
and [ADR 0018](../../docs/decisions/0018-better-editor-definitions.md) for who owns what.

- **No knowledge of Journl.** Its behavior, routes, menus, styling and packages stay out, also in tests. The app composes the editor. The document contract can import the parts of BetterEditor that need no framework.
- **One package** with one export for each part and no barrels. There is one schema for stored content.
- **A block describes itself** in its own file under `nodes/`: what it stores, its menu entries, icon and hint. Menus, hints and the table of contents read that. Don't add another list of blocks, and don't compare the names of blocks in the engine.
- **Keep what people rely on:** unsaved text, undo, the IDs of blocks, the selection, accessibility and read-only mode. An action that comes late looks at the current state again.
- **Stay fast while people type.** Subscribe to as little as possible, change only what changed, and measure before you claim that something is faster or smaller.
- **Test through the public exports,** with a document definition of the tests. Keys, typing, pasting and the cursor go into `*.keys.spec.ts`, which press real keys and never call the editor's functions. What needs the whole app, such as saving, is tested there.
- **Describe public functions and how they fail** with JSDoc. Add an example if the signature doesn't show a limit.
