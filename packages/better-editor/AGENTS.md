# BetterEditor

Read the [integration skill](skills/better-editor/SKILL.md) for the public API
and [ADR 0018](../../docs/decisions/0018-better-editor-definitions.md) for ownership.

- Keep BetterEditor independent of Journl behavior, routes, persistence policy, menu choices, and styling. Consumers compose the experience. Do not add library presets or component-injection providers.
- Keep one BetterEditor package with explicit leaf exports and no barrels. Keep Journl document and reference packages out of BetterEditor, including tests. The document contract can import framework-free BetterEditor leaves. Do not add a second stored-content schema or speculative AI/server abstractions.
- Describe a block in its own file under `nodes/`: what it stores, its menu entries, icon and hint, and whether it is a heading or a toggle. Menus, hints and the table of contents read the definition. Do not add another list of blocks. Some engine code still compares block names; do not add more.
- Preserve draft/history, stored identities, selection, accessibility, read-only enforcement, and gesture cancellation. Resolve retained actions against current editor state.
- Prefer narrow subscriptions, targeted transactions, bounded geometry work, and optional presentation/highlighting. Measure performance and bundle claims.
- Test through the public leaves with an independent document definition. Keep storage and application acceptance tests in the consuming workspace.
- Document public helpers and failure modes with JSDoc. Include an example when a constraint would be hard to infer from the signature.
- Keep type imports at the top of the module. Separate the last import from the first declaration with a blank line, including in examples.
