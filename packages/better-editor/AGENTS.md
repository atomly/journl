# BetterEditor

Read the [integration skill](skills/better-editor/SKILL.md) for the public API
and [ADR 0024](../../docs/decisions/0024-editor-and-parts.md) for who owns what.

- Keep BetterEditor independent of Journl behavior, routes, persistence policy, and styling. What any editor would need belongs here, also when Journl is the only app that has it.
- Describe a block in its own file under `nodes/`: what it stores, its menu entries, icon and hint. Menus and hints read the definition. Do not add another list of blocks. Some engine code still compares block names; do not add more.
- A part reads the editor from `EditorRoot` and has useful content of its own. New parts take no `editor`, selector or render prop, and need no extension next to them. Children replace the content.
- Give each new part a story, and a test with a definition that isn't Journl's.
- Keep one BetterEditor package. Keep Journl document and reference packages out of BetterEditor, including tests. The document contract can import framework-free BetterEditor leaves. Do not add a second stored-content schema or speculative AI/server abstractions.
- Preserve draft/history, stored identities, selection, accessibility, read-only enforcement, and gesture cancellation. Resolve retained actions against current editor state.
- Prefer narrow subscriptions, targeted transactions, bounded geometry work, and optional presentation/highlighting. Measure performance and bundle claims.
- Test through the public leaves with an independent document definition. Keep storage and application acceptance tests in the consuming workspace.
- Document public helpers and failure modes with JSDoc. Include an example when a constraint would be hard to infer from the signature.
- Keep type imports at the top of the module. Separate the last import from the first declaration with a blank line, including in examples.
