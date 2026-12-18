# 0008 · Let consumers assemble BetterEditor

Superseded by [0018](0018-better-editor-definitions.md) · 2026-11-05 · Retrospective

## Context

Journl needs different toolbars, menus and navigation on different surfaces.
Recreating the editor when the layout or callbacks change risks losing the
selection, undo history or undelivered edits.

## Decision

Keep the Tiptap and ProseMirror engine, React controls and serialization in
one BetterEditor package. Expose individual modules. Consumers
choose extensions and assemble controls directly. They own routing, styling,
persistence and menu choices. Keep the document and reference dependencies
explicit.

## Ownership and lifetime

```mermaid
flowchart TB
    App[Journl editor composition] --> UI[React controls and node views]
    App --> Binding[Mounting hook]
    App --> Persistence[App session and transport]
    UI --> Shared[Shared UI primitives]
    Binding --> Engine[ProseMirror editor and Tiptap extensions]
    Engine --> Adapter[Serialization adapter]
    Adapter --> Contract[Document contract]
    Persistence --> Collab[BetterEditor collaboration session]
    Collab --> Yjs[Shared Yjs document]
    Engine -->|Optional binding| Yjs
```

The package grew a collaboration session later. The engine still has no need
to know whether its host is showing a page, a journal date or an embedded
reference. The consumer supplies the transport, chooses a menu and handles
a request to open a reference. The same control can track a selection without
knowing anything about a Journl URL.

| Change while mounted | Expected outcome |
| --- | --- |
| A toolbar switches to a compact layout | Keep the same engine, selection, history and pending edits |
| A parent replaces a callback or toggles read-only | Resolve the latest callback and permissions when an action runs |
| A new extension changes the schema | Report a configuration error and retain the draft until the host explicitly resets |
| A different initial document is needed | Resolve outstanding edits first, then deliberately reset content and history |

### A menu can outlive its target

An author opens a block menu. While it is open, the app switches to read-only
or a remote edit removes the block. A command captured when the menu opened
may now be invalid. Resolve the target against current state and check
editability and destruction before dispatch. Canceling a drag likewise must
leave the stored order and selection intact.

## Consequences

Consumers write the assembly code and decide when to reset the editor. Layout
changes can leave the same instance mounted. A consumer that omits a feature
must handle stored content that needs it without dropping that content. Optional
presentation alone gives no guarantee about bundle size.

A preset with injected replacements would make the library responsible for
knowing which product slots exist and when they change. Explicit composition
moves that assembly cost to the host. In return, a route can add a reference
action without introducing a library dependency on the application.

The error boundary also matters. A synchronous commit callback that throws
leaves the last delivered baseline in place for a later retry. A network
failure after the callback returns belongs to persistence. Remounting for
either problem can discard the state required to recover.

## Evidence

- [Hook lifecycle tests](../../packages/better-editor/src/ui/use-better-editor.spec.tsx) distinguish reconfiguration from reset.
- [Optional feature tests](../../packages/better-editor/src/engine/features.spec.ts) exercise editor configurations.
- [#410](https://github.com/atomly/journl/pull/410) packaged the React editor.
- [#431](https://github.com/atomly/journl/pull/431) established the composition boundary.
- [#532](https://github.com/atomly/journl/pull/532) added a shared editing extension.
- See the [composition examples](../../packages/better-editor/README.md) and [Journl editor](../../apps/web/src/components/editor).
